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
