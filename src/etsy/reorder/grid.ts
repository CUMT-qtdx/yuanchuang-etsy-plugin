/** 留白分格只读取缩略预览。输出时在完整原图上以整数坐标移动整块像素。 */
export interface Grid {
  /** 分隔线不含画布两端，坐标归一化为 0 到 1。 */
  x: number[]
  y: number[]
}
export interface GridDetection extends Grid {
  confident: boolean
  warning?: string
}
export interface Raster { width: number; height: number; data: Uint8ClampedArray | Uint8Array }
export interface Tile {
  id: number
  sx: number
  sy: number
  dx: number
  dy: number
  width: number
  height: number
}
export interface StickerSlot {
  id: number
  row: number
  /** 归一化 0..1 的原图对称紧贴裁剪区（含白边/阴影安全边距）。 */
  x: number
  y: number
  width: number
  height: number
  /** 归一化 0..1 的目标格子中心与最大可用宽高（保证换位后行基线严格对齐不上下抖动）。 */
  cx: number
  cy: number
  cellWidth: number
  cellHeight: number
}
export interface RowSheetDetection {
  confident: boolean
  slots: StickerSlot[]
  rowCounts: number[]
  bg: [number, number, number, number]
}
export const MAX_DIVISIONS = 16
export const gridCount = (grid: Grid): number => (grid.x.length + 1) * (grid.y.length + 1)
export const evenCuts = (count: number): number[] => Array.from({ length: count - 1 }, (_, i) => (i + 1) / count)
const average = (values: number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(v, b))

// 从边框和图内的高频颜色同时估计背景。透明像素按预乘分量统计，忽略隐藏的 RGB。
function background({ data, width, height }: Raster): number[] {
  const buckets = new Map<number, number[]>()
  const sample = (x: number, y: number, weight: number): void => {
    const offset = 4 * (y * width + x), a = data[offset + 3], opacity = a / 255
    const r = data[offset] * opacity, g = data[offset + 1] * opacity, b = data[offset + 2] * opacity
    const key = (r >> 4) + ((g >> 4) << 4) + ((b >> 4) << 8) + ((a >> 4) << 12)
    let bucket = buckets.get(key)
    if (!bucket) { bucket = [0, 0, 0, 0, 0]; buckets.set(key, bucket) }
    bucket[0] += weight
    bucket[1] += weight * r; bucket[2] += weight * g; bucket[3] += weight * b; bucket[4] += weight * a
  }
  const dx = Math.max(1, Math.ceil(width / 100)), dy = Math.max(1, Math.ceil(height / 100))
  for (let x = 0; x < width; x += dx) {
    sample(x, 0, 10); sample(x, height - 1, 10)
    for (let y = 0; y < height; y += dy) sample(x, y, 1)
  }
  for (let y = 0; y < height; y += dy) { sample(0, y, 10); sample(width - 1, y, 10) }
  const peak = [...buckets.values()].sort((a, b) => b[0] - a[0])[0]
  return peak.slice(1).map(value => value / peak[0])
}

interface AxisCandidate { cuts: number[]; score: number; strong: boolean }
function findCuts(profile: Float64Array, requested?: number): AxisCandidate {
  const n = profile.length
  const sorted = profile.slice().sort()
  const floor = sorted[Math.floor(n * 0.035)], peak = sorted[Math.floor(n * 0.82)]
  const range = Math.max(0.08, peak - floor)
  let best: AxisCandidate = { cuts: [], score: 0, strong: requested === 1 }
  if (requested === 1 || !requested && (peak < 0.035 || peak - floor < 0.045)) return best
  let start = 0, end = n
  while (start < n && profile[start] < floor + range * 0.085) start++
  while (end > start && profile[end - 1] < floor + range * 0.085) end--
  const norm = (i: number): number => clamp((profile[clamp(i, 0, n - 1)] - floor) / range, 0, 1.4)
  const maxCount = requested ?? Math.min(MAX_DIVISIONS, Math.floor(n / 11))
  for (let count = requested ?? 2; count <= maxCount; count++) {
    // 同时考虑等分画布与带外侧留白的网格。找每条预期分隔线附近最空、最居中的位置。
    const padding = Math.round((end - start) / count * 0.065)
    for (const [left, right] of [[0, n], [Math.max(0, start - padding), Math.min(n, end + padding)]]) {
      const pitch = (right - left) / count
      if (pitch < 4) continue
      const cuts: number[] = [], quality: number[] = [], absolute: number[] = []
      for (let k = 1; k < count; k++) {
        const at = left + k * pitch
        const radius = Math.max(1, Math.floor(pitch * 0.026))
        let lowest = Infinity, chosen = Math.round(at), score = 1, raw = 0
        for (let x = Math.max(1, Math.round(at - pitch * 0.23)); x <= Math.min(n - 1, Math.round(at + pitch * 0.23)); x++) {
          const center = (norm(x - 1) + norm(x)) / 2
          const fringe = (norm(x - 1 - radius) + norm(x + radius)) / 2
          const offset = Math.abs(x - at) / pitch
          const cost = center * 0.64 + fringe * 0.24 + offset * 0.64
          if (cost < lowest) {
            lowest = cost; chosen = x
            score = center * 0.78 + fringe * 0.22
            raw = (profile[x - 1] + profile[x]) / 2
          }
        }
        cuts.push(chosen)
        quality.push(score)
        absolute.push(raw)
      }
      const boundaries = [left, ...cuts, right]
      const masses: number[] = [], widths: number[] = []
      for (let k = 0; k < count; k++) {
        let mass = 0
        for (let i = boundaries[k]; i < boundaries[k + 1]; i++) mass += norm(i)
        masses.push(mass / pitch)
        widths.push(Math.abs((boundaries[k + 1] - boundaries[k]) / pitch - 1))
      }
      const weak = Math.max(...quality), mean = average(quality)
      const uniformity = average(widths)
      const minimum = Math.min(...masses)
      const score = 1 - 0.92 * mean - 0.75 * weak - uniformity * 0.68
        + Math.log2(count) * 0.195 - Math.max(0, 0.09 - minimum) * 3 - Math.max(0, left + n - right) / n * 0.23
      const strong = peak > 0.04 && minimum > 0.055 && mean < 0.155 && weak < 0.295
        && average(absolute) < 0.13 && Math.max(...absolute) < 0.19 && floor < 0.13
      if ((requested || strong) && (score > best.score || !best.cuts.length)) best = { cuts: cuts.map(x => x / n), score, strong }
    }
  }
  return best
}

export function detectGrid(raster: Raster, requested?: { rows: number; columns: number }): GridDetection {
  const { data, width, height } = raster
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) throw new Error('图片像素读取不完整，请重新选图')
  if (requested && [requested.rows, requested.columns].some(v => !Number.isInteger(v) || v < 1 || v > MAX_DIVISIONS)) throw new Error('行列数超出可用范围')
  const [r, g, b, a] = background(raster)
  const px = new Float64Array(width), py = new Float64Array(height)
  let strength = 0
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const alpha = data[i + 3], opacity = alpha / 255
      const distance = Math.max(Math.abs(alpha - a), Math.abs(data[i] * opacity - r), Math.abs(data[i + 1] * opacity - g), Math.abs(data[i + 2] * opacity - b))
      const value = clamp((distance - 15) / 35, 0, 1)
      px[x] += value / height; py[y] += value / width
      strength += value
    }
  }
  const cols = findCuts(px, requested?.columns), rows = findCuts(py, requested?.rows)
  const x = requested && cols.cuts.length !== requested.columns - 1 ? evenCuts(requested.columns) : cols.cuts
  const y = requested && rows.cuts.length !== requested.rows - 1 ? evenCuts(requested.rows) : rows.cuts
  const coverage = strength / (width * height)
  const singleAxis = (x.length === 0) !== (y.length === 0)
  const ratio = x.length ? width / height : height / width
  const clean = (x.length === 0 || cols.strong) && (y.length === 0 || rows.strong)
  const confident = x.length + y.length > 0 && clean && coverage < 0.78 && coverage > 0.012
    && (!singleAxis || ratio >= 1.28 || !!requested)
  return { x, y, confident, ...(!confident ? { warning: x.length + y.length === 0
    ? '没有找到清晰的间隔，请设置行列或使用 AI 重排。'
    : '部分图案靠得较近，请检查分格线是否穿过图案。' } : {}) }
}

/**
 * 识别每行张数不等的整齐平铺贴纸图（如 50 张套图常见的 7-7-7-8-7-7-7 排布）。
 * 只有当行间与行内均存在清晰纯底留白、且无大面积叠放团块时才判为 confident，绝不误切叠放主图。
 */
export function detectStickerRows(raster: Raster): RowSheetDetection {
  const { data, width, height } = raster
  const [r, g, b, a] = background(raster)
  const bg: [number, number, number, number] = [Math.round(r), Math.round(g), Math.round(b), Math.round(a)]
  const empty: RowSheetDetection = { confident: false, slots: [], rowCounts: [], bg }
  if (width < 40 || height < 40) return empty
  const ink = new Uint8Array(width * height)
  const rowCountsPx = new Uint32Array(height)
  let totalInk = 0
  for (let y = 0, p = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++, i += 4) {
      const alpha = data[i + 3], opacity = alpha / 255
      const distance = Math.max(
        Math.abs(alpha - a),
        Math.abs(data[i] * opacity - r),
        Math.abs(data[i + 1] * opacity - g),
        Math.abs(data[i + 2] * opacity - b),
      )
      if (distance > 18) {
        ink[p] = 1
        rowCountsPx[y]++
        totalInk++
      }
    }
  }
  const coverage = totalInk / (width * height)
  if (coverage < 0.04 || coverage > 0.78) return empty

  // 1. 找清晰的横向行带（允许极少噪点像素）
  const rowThreshold = Math.max(1, Math.floor(width * 0.004))
  const minBandHeight = Math.max(8, Math.round(height * 0.032))
  const bands: Array<{ top: number; bottom: number }> = []
  let y = 0
  while (y < height) {
    while (y < height && rowCountsPx[y] <= rowThreshold) y++
    if (y >= height) break
    const top = y
    while (y < height && rowCountsPx[y] > rowThreshold) y++
    const bottom = y
    if (bottom - top >= minBandHeight) bands.push({ top, bottom })
  }
  if (bands.length < 2 || bands.length > MAX_DIVISIONS) return empty

  // 任何一条行带过高说明是叠放团块而不是整齐平铺行
  const maxBandHeight = Math.max(...bands.map(band => band.bottom - band.top))
  if (maxBandHeight > height * 0.44) return empty

  // 2. 在每一行内部扫描列投影，切出每张独立贴纸并合并极小相邻碎片（如多根意面贴纸）
  const slots: StickerSlot[] = []
  const rowCounts: number[] = []
  const minGapPx = Math.max(2, Math.round(width * 0.0055))
  const minPieceWidth = Math.max(6, Math.round(width * 0.02))
  const colThresholdBase = (bandH: number): number => Math.max(1, Math.floor(bandH * 0.014))

  for (let rowIndex = 0; rowIndex < bands.length; rowIndex++) {
    const band = bands[rowIndex]
    const bandH = band.bottom - band.top
    const prevBottom = rowIndex > 0 ? bands[rowIndex - 1].bottom : 0
    const nextTop = rowIndex + 1 < bands.length ? bands[rowIndex + 1].top : height
    const padTop = rowIndex > 0 ? Math.floor((band.top - prevBottom) / 2) : Math.min(band.top, Math.round(bandH * 0.06))
    const padBottom = rowIndex + 1 < bands.length ? Math.floor((nextTop - band.bottom) / 2) : Math.min(height - band.bottom, Math.round(bandH * 0.06))
    const cellTop = Math.max(0, band.top - padTop)
    const cellBottom = Math.min(height, band.bottom + padBottom)

    const colInk = new Uint32Array(width)
    for (let yy = band.top; yy < band.bottom; yy++) {
      const rowOffset = yy * width
      for (let x = 0; x < width; x++) if (ink[rowOffset + x]) colInk[x]++
    }
    const threshold = colThresholdBase(bandH)
    const rawRuns: Array<{ left: number; right: number }> = []
    let x = 0
    while (x < width) {
      while (x < width && colInk[x] <= threshold) x++
      if (x >= width) break
      const left = x
      while (x < width && colInk[x] > threshold) x++
      rawRuns.push({ left, right: x })
    }
    // 合并间隙极窄的碎片（同一贴纸内部细小空隙）
    const merged: Array<{ left: number; right: number }> = []
    for (const run of rawRuns) {
      const prev = merged.at(-1)
      if (prev && run.left - prev.right < minGapPx) prev.right = run.right
      else merged.push({ ...run })
    }
    const filtered = merged.filter(run => run.right - run.left >= minPieceWidth)
    // 如果行内存在很窄的孤立碎片（如伸出的小手或三根意面中的一根），合并到距离更近的一侧邻居
    if (filtered.length >= 3) {
      const widths = filtered.map(run => run.right - run.left).sort((u, v) => u - v)
      const medianW = widths[Math.floor(widths.length / 2)]
      const smallMax = medianW * 0.45
      const maxMergeGap = medianW * 0.35
      let changed = true
      while (changed && filtered.length >= 3) {
        changed = false
        for (let i = 0; i < filtered.length; i++) {
          const cur = filtered[i]
          if (cur.right - cur.left >= smallMax) continue
          const leftDist = i > 0 ? cur.left - filtered[i - 1].right : Infinity
          const rightDist = i + 1 < filtered.length ? filtered[i + 1].left - cur.right : Infinity
          if (Math.min(leftDist, rightDist) > maxMergeGap) continue
          if (leftDist <= rightDist && i > 0) {
            filtered[i - 1].right = cur.right
            filtered.splice(i, 1)
            changed = true
            break
          }
          if (rightDist < leftDist && i + 1 < filtered.length) {
            filtered[i + 1].left = cur.left
            filtered.splice(i, 1)
            changed = true
            break
          }
        }
      }
    }

    if (filtered.length < 2 || filtered.length > MAX_DIVISIONS) return empty
    const maxRunW = Math.max(...filtered.map(run => run.right - run.left))
    if (maxRunW > width * 0.42) return empty

    rowCounts.push(filtered.length)
    const rowMidY = (band.top + band.bottom) / 2
    const outerMargin = Math.min(filtered[0].left, width - filtered.at(-1)!.right, Math.round(width * 0.02))
    const uniformSlotW = (width - outerMargin * 2) / filtered.length
    for (let c = 0; c < filtered.length; c++) {
      const cur = filtered[c]
      const prevRight = c > 0 ? filtered[c - 1].right : 0
      const nextLeft = c + 1 < filtered.length ? filtered[c + 1].left : width
      // 在当前贴纸列范围内扫描真实上下紧贴墨水边界，再做四边对称留白
      let tightTop = band.bottom, tightBottom = band.top
      for (let yy = band.top; yy < band.bottom; yy++) {
        const rowOffset = yy * width
        for (let xx = cur.left; xx < cur.right; xx++) {
          if (ink[rowOffset + xx]) {
            if (yy < tightTop) tightTop = yy
            if (yy + 1 > tightBottom) tightBottom = yy + 1
            break
          }
        }
      }
      if (tightTop >= tightBottom) { tightTop = band.top; tightBottom = band.bottom }

      const availL = c > 0 ? Math.floor((cur.left - prevRight) / 2) : cur.left
      const availR = c + 1 < filtered.length ? Math.floor((nextLeft - cur.right) / 2) : width - cur.right
      const availT = rowIndex > 0 ? Math.floor((tightTop - prevBottom) / 2) : tightTop
      const availB = rowIndex + 1 < bands.length ? Math.floor((nextTop - tightBottom) / 2) : height - tightBottom
      const padX = Math.max(1, Math.min(availL, availR, Math.round((cur.right - cur.left) * 0.05) + 2))
      const padY = Math.max(1, Math.min(availT, availB, Math.round((tightBottom - tightTop) * 0.05) + 2))

      const sx = Math.max(0, cur.left - padX)
      const ex = Math.min(width, cur.right + padX)
      const sy = Math.max(0, tightTop - padY)
      const ey = Math.min(height, tightBottom + padY)
      slots.push({
        id: slots.length,
        row: rowIndex,
        x: sx / width,
        y: sy / height,
        width: (ex - sx) / width,
        height: (ey - sy) / height,
        cx: (outerMargin + (c + 0.5) * uniformSlotW) / width,
        cy: rowMidY / height,
        cellWidth: Math.max(1, uniformSlotW - 4) / width,
        cellHeight: Math.max(1, cellBottom - cellTop - 2) / height,
      })
    }
  }

  if (slots.length < 4 || slots.length > 160) return empty
  const areas = slots.map(slot => slot.width * slot.height).sort((u, v) => u - v)
  const medianArea = areas[Math.floor(areas.length / 2)]
  const maxArea = areas.at(-1)!
  if (!medianArea || maxArea / medianArea > 5.5) return empty
  return { confident: true, slots, rowCounts, bg }
}

/** 保证全员换位（derangement）的贴纸编号洗牌，且尽量区别于上一次排布。 */
export function shuffleSlotOrder(count: number, previous?: number[], random = Math.random): number[] {
  if (!Number.isInteger(count) || count < 2) throw new Error('至少需要两张贴纸才能打乱顺序')
  const make = (): number[] => {
    const a = Array.from({ length: count }, (_, i) => i)
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    const fixed = a.reduce<number[]>((indices, value, i) => { if (i === value) indices.push(i); return indices }, [])
    if (fixed.length === 1) {
      const i = fixed[0], j = (i + 1 + Math.floor(random() * (count - 1))) % count
      ;[a[i], a[j]] = [a[j], a[i]]
    } else {
      for (let i = 0; i < fixed.length; i++) a[fixed[i]] = fixed[(i + 1) % fixed.length]
    }
    return a
  }
  let order = make()
  for (let attempt = 0; previous && attempt < 6 && count > 2; attempt++) {
    if (order.some((id, i) => id !== previous[i])) break
    order = make()
  }
  return order
}

export function validGrid(value: unknown): value is Grid {
  if (!value || typeof value !== 'object') return false
  const grid = value as Grid
  return [grid.x, grid.y].every(cuts => Array.isArray(cuts) && cuts.length < MAX_DIVISIONS
    && cuts.every((v, i) => Number.isFinite(v) && v > (cuts[i - 1] ?? 0) && v < 1))
}

/** 每轮从原图重新排列。能等分时跨行混排，否则按完整横条与条内整格置换，逐像素等量保留。 */
export function planTiles(width: number, height: number, grid: Grid, random = Math.random): Tile[] {
  if (!validGrid(grid) || gridCount(grid) < 2) throw new Error('至少需要两个格子才能换位')
  const xs = [0, ...grid.x.map(x => Math.round(x * width)), width]
  const ys = [0, ...grid.y.map(y => Math.round(y * height)), height]
  const widths = xs.slice(1).map((x, i) => x - xs[i]), heights = ys.slice(1).map((y, i) => y - ys[i])
  if (Math.min(...widths, ...heights) < 1) throw new Error('分格线太密，请减少行列数')
  const shuffle = (length: number, requireMove = true): number[] => {
    const a = Array.from({ length }, (_, index) => index)
    for (let i = length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    if (requireMove && a.length > 1) {
      const fixed = a.reduce<number[]>((indices, value, i) => { if (i === value) indices.push(i); return indices }, [])
      if (fixed.length === 1) {
        const i = fixed[0], j = (i + 1 + Math.floor(random() * (a.length - 1))) % a.length
        ;[a[i], a[j]] = [a[j], a[i]]
      } else for (let i = 0; i < fixed.length; i++) a[fixed[i]] = fixed[(i + 1) % fixed.length]
    }
    return a
  }
  // 各行高度或各列宽度不同，即使编号变化，累计像素偶尔也会回到原坐标。
  // 遇到这种情况改为整体轮换，确保每个条带都有位移。
  const displaced = (sizes: number[], starts: number[]): number[] => {
    const order = shuffle(sizes.length)
    if (order.length < 2) return order
    let offset = 0
    for (const id of order) {
      if (offset === starts[id]) {
        const step = 1 + Math.floor(random() * (order.length - 1))
        return order.map((_, i) => (i + step) % order.length)
      }
      offset += sizes[id]
    }
    return order
  }
  const columns = widths.length, rows = heights.length
  const tile = (row: number, col: number, dx: number, dy: number): Tile => ({
    id: row * columns + col, sx: xs[col], sy: ys[row], dx, dy, width: widths[col], height: heights[row],
  })
  if (new Set(widths).size === 1 && new Set(heights).size === 1) {
    return shuffle(columns * rows).map((id, i) => tile(Math.floor(id / columns), id % columns, xs[i % columns], ys[Math.floor(i / columns)]))
  }
  const result: Tile[] = []
  // 非等分时随机选择纵向或横向置换，避免商品尺寸随格子变化。
  if (random() < 0.5) {
    let dy = 0
    for (const r of displaced(heights, ys)) {
      let dx = 0
      // 条带换位后，内部可以自由洗牌，避免不等分的 2×2 网格每次都只有一个结果。
      for (const c of rows > 1 ? shuffle(columns, false) : displaced(widths, xs)) { result.push(tile(r, c, dx, dy)); dx += widths[c] }
      dy += heights[r]
    }
  } else {
    let dx = 0
    for (const c of displaced(widths, xs)) {
      let dy = 0
      for (const r of columns > 1 ? shuffle(rows, false) : displaced(heights, ys)) { result.push(tile(r, c, dx, dy)); dy += heights[r] }
      dx += widths[c]
    }
  }
  return result
}
