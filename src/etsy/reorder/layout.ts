import type { Raster } from './grid.ts'

export type LocalCoverShape = 'square' | 'heart' | 'circle' | 'scatter'
export type CreativeCoverShape =
  | 'fan'
  | 'wreath'
  | 'heart'
  | 'cloud'
  | 'crescent'
  | 'ribbon'
  | 'arch'
  | 'starburst'
  | 'bowtie'
  | 'circle'
  | 'scatter'
  | 'hand-fan'
export type CoverShape = 'auto' | 'follow' | LocalCoverShape | CreativeCoverShape
export type StickerLayout = 'grid' | 'stagger' | CoverShape
export type StickerSource = 'sheet' | 'stack'
export type Density = 'loose' | 'normal' | 'dense'
export type HeroPolicy = 'change' | 'keep' | 'none'
export interface ReorderOptions {
  source: StickerSource
  layout: StickerLayout
  density: Density
  hero: HeroPolicy
  removeBadges?: boolean
  notes?: string
  count?: number
  columns?: number
  heroIndex?: number
}
export const CREATIVE_COVER_SHAPES: readonly CreativeCoverShape[] = [
  'fan',
  'wreath',
  'crescent',
  'cloud',
  'heart',
  'ribbon',
  'arch',
  'starburst',
  'bowtie',
  'hand-fan',
  'circle',
  'scatter',
] as const
export const layoutLabels: Record<StickerLayout, string> = {
  auto: '创意随机排版',
  follow: '跟随原图构图',
  grid: '整齐分格',
  stagger: '错落平铺',
  square: '方形满铺',
  heart: '心形拼贴',
  circle: '立体满圆',
  scatter: '杂志风散铺',
  fan: '银杏折扇展开',
  wreath: '中空花环圆圈',
  cloud: '蓬松云朵轮廓',
  crescent: '新月弧形流线',
  ribbon: '斜向丝带瀑布',
  arch: '复古拱门画框',
  starburst: '星芒花瓣发散',
  bowtie: '蝴蝶结双翼',
  'hand-fan': '手持扇形展开',
}
export const isCover = (layout: StickerLayout): layout is CoverShape =>
  layout !== 'grid' && layout !== 'stagger' && Object.hasOwn(layoutLabels, layout)

/**
 * 为 AI 叠放图挑选变化幅度大的创意版式：
 * - 若识别出原图本身已是圆形或心形，优先避开同轮廓，强拉视觉反差；
 * - 批内多图自动错开，单张「换一版」自动避开上一版式。
 */
export function pickCreativeShape(options: {
  sourceShape?: LocalCoverShape
  exclude?: ReadonlyArray<StickerLayout>
  random?: () => number
} = {}): CreativeCoverShape {
  const random = options.random ?? Math.random
  const excluded = new Set<string>(options.exclude ?? [])
  const preferred = CREATIVE_COVER_SHAPES.filter(shape => {
    if (excluded.has(shape)) return false
    if (options.sourceShape === 'circle' && shape === 'circle') return false
    if (options.sourceShape === 'heart' && shape === 'heart') return false
    return true
  })
  const pool = preferred.length > 0
    ? preferred
    : CREATIVE_COVER_SHAPES.filter(shape => !excluded.has(shape))
  const finalPool = pool.length > 0 ? pool : CREATIVE_COVER_SHAPES
  return finalPool[Math.floor(random() * finalPool.length)]!
}
export type Point = { x: number; y: number }
export interface Placement extends Point {
  index: number
  angle: number
  span: number
  height?: number
  hero: boolean
}
const tau = Math.PI * 2
const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v))

/** 只做版面判断，绝不把压在一起的贴纸按方格切开。 */
export function detectStack({ data, width, height }: Raster): LocalCoverShape | undefined {
  const step = Math.max(1, Math.round(Math.max(width, height) / 360))
  let samples = 0, ink = 0, top = 0, middle = 0, bottom = 0, valley = 0, lobes = 0, foot = 0
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const i = (y * width + x) * 4
    samples++
    if (data[i + 3] < 90 || Math.min(data[i], data[i+1], data[i+2]) > 222) continue
    ink++
    const u = Math.abs((x + .5) / width - .5), v = (y + .5) / height
    if (v < .20) top++
    if (v > .4 && v < .6) middle++
    if (v > .80) bottom++
    if (v < .17) {
      if (u < .075) valley++
      else if (u > .16 && u < .31) lobes++
    }
    if (u < .125 && v > .82) foot++
  }
  if (ink < samples * .14 || !middle || ink > samples * .968) return
  if (top > bottom * 1.36 && lobes > 2.8 * valley && foot > bottom * .35) return 'heart'
  return top + bottom < middle * 1.37 ? 'circle' : 'square'
}

/** 沿轮廓按弧长均匀取点，心形的凹口和底尖都由完整贴纸围成。 */
function rim(shape: LocalCoverShape, count: number): Point[] {
  const path: Point[] = [], lengths = [0]
  for (let i = 0; i <= 720; i++) {
    const t = i / 720 * tau
    const a = Math.sin(t), b = -Math.cos(t)
    const p = shape === 'heart'
      ? { x: a ** 3, y: (-13 * Math.cos(t) + 5 * Math.cos(2*t) + 2 * Math.cos(3*t) + Math.cos(4*t) - 2.55) / 14.45 }
      : shape === 'circle' ? { x: a, y: b }
      : { x: a / Math.max(Math.abs(a), Math.abs(b)), y: b / Math.max(Math.abs(a), Math.abs(b)) }
    const last = path.at(-1)
    if (last) lengths.push(lengths.at(-1)! + Math.hypot(p.x - last.x, p.y - last.y))
    path.push(p)
  }
  let cursor = 0
  return Array.from({ length: count }, (_, i) => {
    const target = (i + (shape === 'square' ? count / 8 : shape === 'heart' ? .5 : .22)) * lengths.at(-1)! / count
    const distance = target % lengths.at(-1)!
    if (lengths[cursor] > distance) cursor = 0
    while (lengths[cursor + 1] <= distance) cursor++
    const part = (distance - lengths[cursor]) / (lengths[cursor + 1] - lengths[cursor])
    const p = path[cursor], q = path[cursor + 1]
    return { x: p.x + (q.x - p.x) * part, y: p.y + (q.y - p.y) * part }
  })
}

function mix(n: number, random: () => number): number[] {
  const order = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * i)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

/** 每个编号出现一次，外层先铺，内层交错，最后放主角。坐标和宽度相对于画布。 */
export function coverPlan(n: number, shape: LocalCoverShape, density: Density, pinned?: number, random = Math.random): Placement[] {
  if (!Number.isInteger(n) || n < 2 || n > 256) throw new Error('请先确认分格，支持 2 至 256 张贴纸。')
  const order = mix(n, random)
  if (shape === 'scatter') {
    const cols = Math.ceil(Math.sqrt(n))
    const rows = Math.ceil(n / cols)
    const factor = density === 'loose' ? .88 : density === 'dense' ? 1.12 : 1
    const cellW = .84 / cols, cellH = .84 / rows
    const span = Math.min(.36, Math.min(cellW, cellH) * 1.14 * factor)
    const result: Placement[] = []
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols), c = i % cols
      const rowCount = r === rows - 1 ? n - r * cols : cols
      const xOffset = (cols - rowCount) * cellW * .5
      const jx = (random() - .5) * cellW * .38
      const jy = (random() - .5) * cellH * .38
      result.push({
        index: order[i],
        x: clamp(.08 + xOffset + (c + .5) * cellW + jx, .12, .88),
        y: clamp(.08 + (r + .5) * cellH + jy, .12, .88),
        span: span * (.92 + random() * .16),
        angle: (random() - .5) * .62,
        hero: false,
      })
    }
    if (pinned !== undefined && pinned >= 0 && pinned < n) {
      const idx = result.findIndex(p => p.index === pinned)
      if (idx >= 0) {
        const [item] = result.splice(idx, 1)
        result.push({ ...item, x: .5, y: .5, span: clamp(span * 1.38, .22, .38), angle: (random() - .5) * .12, hero: true })
      }
    }
    return result
  }
  const hero = pinned !== undefined && pinned >= 0 && pinned < n ? pinned : Math.floor(random() * n)
  order.splice(order.indexOf(hero), 1)
  const factor = density === 'loose' ? .92 : density === 'dense' ? 1.13 : 1
  const count = n - 1, square = shape === 'square'
  const layers = Math.max(1, Math.round((Math.sqrt(count) - .85) / (square ? 2 : 1.83)))
  const size = Math.min(.45, (square ? 1.2 : shape === 'heart' ? 1.065 : 1.12) / Math.sqrt(n))
  const extent = .49 - size * .46
  const result: Placement[] = []
  for (let i = layers; i > 0; i--) {
    let amount = i === 1 ? order.length : Math.round(order.length * 2 / (i + 1))
    if (i === layers && square && i > 1) amount = Math.min(order.length - 2, Math.max(4, Math.round(amount / 4) * 4))
    if (i === layers && shape === 'heart' && i > 1 && amount % 2 === 0) amount++
    const r = extent * (i / layers)
    const outline = rim(shape === 'heart' && i < layers ? 'circle' : shape, amount)
    for (const point of outline) {
      const offset = i === layers ? .027 : .065
      const jitter = (): number => size * (random() - .5) * offset * 2
      const px = .5 + point.x * r * (shape === 'heart' && i < layers ? 1.15 : 1) + jitter()
      const py = shape === 'heart' && i === layers
        ? .5 + point.y * r * .966 - .045 * Math.max(0, (point.y - .57) / .43) + (point.y < -.43 ? .045 * Math.max(0,1-Math.abs(point.x)*1.8) : 0) + jitter()
        : (shape === 'heart' ? .481 : .5) + point.y * r * (shape === 'heart' && point.y < 0 ? .84 : 1) + jitter()
      result.push({ index: order.pop()!, x: px, y: py, hero: false,
        span: size * (.97 + random() * .095) * factor, angle: (random() - .5) * .33 })
    }
  }
  result.push({ index: hero, x: .5, y: shape === 'heart' ? .466 : .5,
    span: clamp(size * 1.54, .205, n < 10 ? .48 : .36) * Math.sqrt(factor), angle: 0, hero: true })
  return result
}

/** 错落平铺仍保留每张贴纸的完整占位，末行自动居中。 */
export function contentPlan(n: number, columns: number, random = Math.random): Placement[] {
  if (n < 2 || !Number.isInteger(columns) || columns < 1 || columns > n) throw new Error('请先确认每行贴纸数。')
  const rows = Math.ceil(n / columns), gap = columns > 1 ? .28 : 0
  const lengths = Array.from({ length: rows }, (_, i) => Math.min(columns, n - i * columns))
  // 例如把 25 张分成每行最多 6 张时，避免末尾只剩一张、周围全是空白。
  for (let i = rows - 2; i >= 0 && lengths[rows - 1] < Math.ceil(columns * .66); i--) {
    if (lengths[i] - lengths[rows-1] > 1) { lengths[i]--; lengths[rows-1]++ }
  }
  const order = mix(n,random)
  let start = 0
  return lengths.flatMap((total,row) => {
    const shift = rows < 2 || total < columns ? 0 : (row % 2 === 0 ? -1 : 1) * gap * .48
    const span = total + gap + (columns - total) * .34
    return Array.from({ length: total }, (_, i) => ({
      index: order[start++], x: .5 + (i - (total - 1) * .5 + shift) / span,
      y: (row + .5) / rows, span: .94 / span, height: .92 / rows, angle: 0, hero: false,
    }))
  })
}
