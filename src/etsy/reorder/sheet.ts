import { MAX_PRODUCT_IMAGE_BYTES } from '../../image-limits.ts'
import {
  detectGrid, detectStickerRows, planTiles, shuffleSlotOrder,
  type Grid, type GridDetection, type RowSheetDetection, type Tile,
} from './grid.ts'

export type AutoReorderMode = 'grid' | 'rows' | 'ai'

export interface ReorderSheet {
  file: File
  url: string
  image: HTMLImageElement
  raster: ImageData
  initial: GridDetection
  rowSheet: RowSheetDetection
  autoMode: AutoReorderMode
  width: number
  height: number
}

export interface SortedSheet {
  url: string
  tiles?: Tile[]
  order?: number[]
  count: number
}

const ratios = ['1:1', '3:4', '4:3', '4:5', '5:4', '2:3', '3:2', '16:9', '9:16', '21:9']
export function nearestRatio(width: number, height: number): string {
  const distance = (ratio: string): number => {
    const [w, h] = ratio.split(':').map(Number)
    return Math.abs(Math.log(width * h / (height * w)))
  }
  return ratios.reduce((before, ratio) => distance(ratio) < distance(before) ? ratio : before)
}

export function readSubject(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reader.onabort = () => reject(new Error('读取原图失败，请重新选择图片。'))
    reader.readAsDataURL(file)
  })
}

function surface(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前画布无法处理这张图片，请换用尺寸较小的图片。')
  return context
}

function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片编码失败，请减小原图尺寸后重试。')), 'image/png')
  })
}

export async function openSheet(file: File): Promise<ReorderSheet> {
  if (!/^image\/(?:png|jpeg|webp)$/i.test(file.type) || !file.size) throw new Error('请使用 PNG、JPG 或 WebP 格式的单张合图。')
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) throw new Error('单张合图不能超过 20 MiB。')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    try { await image.decode() } catch { throw new Error('无法读取图片，请检查文件是否完整。') }
    const width = image.naturalWidth, height = image.naturalHeight
    if (width * height > 48_000_000 || Math.max(width, height) > 16_384) throw new Error('图片过大，请将总像素控制在 4800 万以内，最长边不超过 16384 像素。')
    const scale = Math.min(1, 1024 / Math.max(width, height))
    const ctx = surface(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    const { canvas } = ctx
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const raster = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const initial = detectGrid(raster)
    const rowSheet = detectStickerRows(raster)
    const irregularRows = rowSheet.confident && (new Set(rowSheet.rowCounts).size > 1 || !initial.confident || rowSheet.slots.length > (initial.x.length + 1) * (initial.y.length + 1))
    const autoMode: AutoReorderMode = irregularRows ? 'rows' : initial.confident ? 'grid' : rowSheet.confident ? 'rows' : 'ai'
    return { file, image, url, width, height, raster, initial, rowSheet, autoMode }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

/** 仅重排原尺寸的整格图块。预览的分格线和工作台标记不写入 PNG。 */
export async function sortSheet(sheet: ReorderSheet, grid: Grid, previous?: Tile[]): Promise<SortedSheet> {
  const { width, height, image } = sheet
  let tiles = planTiles(width, height, grid)
  // 小网格可能只有一种全换位方案，避免重复抽取形成死循环。
  for (let retry = 0; previous && retry < 5 && tiles.length > 2; retry++) {
    if (tiles.some((tile, i) => tile.id !== previous[i]?.id || tile.dx !== previous[i]?.dx || tile.dy !== previous[i]?.dy)) break
    tiles = planTiles(width, height, grid)
  }
  const context = surface(width, height)
  try {
    context.imageSmoothingEnabled = false
    for (const tile of tiles) {
      context.drawImage(image, tile.sx, tile.sy, tile.width, tile.height, tile.dx, tile.dy, tile.width, tile.height)
    }
    const bytes = await png(context.canvas)
    return { url: URL.createObjectURL(bytes), tiles, count: tiles.length }
  } finally {
    context.canvas.width = 0
    context.canvas.height = 0
  }
}

/** 针对每行张数不等的整齐平铺图（如 50 张 7-7-7-8-7-7-7），逐张无损切块并随机打乱重排。 */
export async function sortRowSheet(sheet: ReorderSheet, previousOrder?: number[]): Promise<SortedSheet> {
  const { width, height, image, rowSheet } = sheet
  if (!rowSheet.confident || rowSheet.slots.length < 2) throw new Error('未能识别独立平铺贴纸，请切换为 AI 重排。')
  const slots = rowSheet.slots
  const order = shuffleSlotOrder(slots.length, previousOrder)
  const context = surface(width, height)
  try {
    const [r, g, b, a] = rowSheet.bg
    if (a > 12) {
      context.fillStyle = `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`
      context.fillRect(0, 0, width, height)
    }
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    for (let targetIdx = 0; targetIdx < slots.length; targetIdx++) {
      const dst = slots[targetIdx]
      const src = slots[order[targetIdx]]
      const sx = Math.round(src.x * width)
      const sy = Math.round(src.y * height)
      const sw = Math.max(1, Math.round(src.width * width))
      const sh = Math.max(1, Math.round(src.height * height))
      const maxW = Math.max(1, Math.round(dst.cellWidth * width))
      const maxH = Math.max(1, Math.round(dst.cellHeight * height))
      const scale = Math.min(1, maxW / sw, maxH / sh)
      const rw = Math.max(1, Math.round(sw * scale))
      const rh = Math.max(1, Math.round(sh * scale))
      const rx = Math.max(0, Math.min(width - rw, Math.round(dst.cx * width - rw / 2)))
      const ry = Math.max(0, Math.min(height - rh, Math.round(dst.cy * height - rh / 2)))
      context.drawImage(image, sx, sy, sw, sh, rx, ry, rw, rh)
    }
    const bytes = await png(context.canvas)
    return { url: URL.createObjectURL(bytes), order, count: slots.length }
  } finally {
    context.canvas.width = 0
    context.canvas.height = 0
  }
}

// 空白工作台中的两张小样也能作为可操作示例，图案在本机绘制。
const symbols = [
  '<path fill="#f1ae76" d="M15 32 12 12 31 22Q40 19 49 22L68 12 65 32Q76 63 40 66 4 63 15 32Z"/><path d="M26 39v4m28-4v4M36 48l4 3 4-3" stroke="#594636" stroke-width="3.5" fill="none" stroke-linecap="round"/>',
  '<g fill="#f3c2b6">' + Array.from({ length: 7 }, (_, i) => '<ellipse cx="40" cy="21" rx="10" ry="14" transform="rotate(' + i * 360 / 7 + ' 40 40)"/>').join('') + '</g><circle cx="40" cy="40" r="12" fill="#e69939"/>',
  '<path d="M46 49Q69 48 68 14 39 16 40 40M31 63Q9 57 11 25 40 27 36 55" fill="#6e9f82"/><path d="M31 69Q39 40 58 25" stroke="#43735f" stroke-width="4" stroke-linecap="round" fill="none"/>',
  '<path fill="#537f99" d="M11 54Q23 65 41 62T69 54V34Q67 25 60 25L54 16H30L23 25Q11 25 11 34Z"/><circle cx="40" cy="42" r="15" fill="#f8f0de"/><circle cx="40" cy="42" r="10" fill="#325871"/><circle cx="44" cy="39" r="3.5" fill="#fff"/>',
  '<path d="m40 8 10 20 22 3-16 16 4 23-20-11-20 11 4-23L8 31l22-3Z" fill="#e8af3c" stroke="#e8af3c" stroke-width="4" stroke-linejoin="round"/><path d="M32 38v4m16-4v4" stroke="#674a2b" stroke-width="4" stroke-linecap="round"/>',
  '<path d="m28 37-4 27q16 8 32 0l-5-27" fill="#efcfaa"/><path d="M9 38Q14 10 40 10T71 38Q70 46 40 45T9 38" fill="#cb735c"/><g fill="#fff3db"><circle cx="24" cy="31" r="5"/><circle cx="42" cy="21" r="5"/><circle cx="56" cy="33" r="4"/></g>',
  '<path d="M40 68V31M40 59q-4-20-24-19 4 19 24 19M40 66q3-18 22-17-2 16-22 17" fill="#69947b" stroke="#69947b" stroke-width="4" stroke-linecap="round"/><path d="M19 12 31 22 40 9 49 22 61 12Q64 43 40 43T19 12" fill="#cd7260"/>',
  '<path d="M14 51Q14 14 48 14q23 0 23 24-13-7-23-9 5 13 0 29-8-14-15-16L22 67" fill="#a998c8"/><path d="M8 54q24 14 53 1" stroke="#83acbc" fill="none" stroke-width="5" stroke-linecap="round"/>',
  '<path d="M24 51Q36 42 42 16q8 8 11 34M43 16q11-10 24 3-11 9-24-3" stroke="#568260" fill="#6e9e69" stroke-width="4"/><circle cx="22" cy="52" r="15" fill="#c66052"/><circle cx="56" cy="53" r="15" fill="#d97c60"/><path d="m15 49 4-4m31 5 4-4" stroke="#ffe4d1" stroke-width="4" stroke-linecap="round"/>',
]
export function exampleUrl(shuffled = false): string {
  const order = shuffled ? [5, 8, 4, 7, 0, 2, 1, 3, 6] : [0, 1, 2, 3, 4, 5, 6, 7, 8]
  const drawing = order.map((id, i) => '<g transform="translate(' + (i % 3 * 86 + 3) + ' ' + (Math.floor(i / 3) * 86 + 3) + ')">' + symbols[id] + '</g>').join('')
  return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1032" height="1032" viewBox="0 0 258 258"><rect width="258" height="258" fill="white"/>' + drawing + '</svg>')
}

export async function exampleFile(): Promise<File> {
  const image = new Image()
  image.src = exampleUrl()
  await image.decode()
  const ctx = surface(1032, 1032)
  ctx.drawImage(image, 0, 0)
  return new File([await png(ctx.canvas)], '贴纸示例.png', { type: 'image/png' })
}
