/**
 * 改编自 muqadasejaz/AIMetaScrubber，MIT，Copyright (c) 2026 Muqadas Ejaz。
 * 来源：index.html 的 kind / strip / crc / chunk；固定提交见同目录 UPSTREAM.md。
 * 扩展：核心图像结构校验、跨格式 EXIF 容错清理、C2PA/AI 标识/文本注释剥离、尾随字节截断与色彩配置保护。
 */
import { ascii, cat, check, crc32, encoder, jpegSegment, latin, pngChunk, riffChunk, same, view } from './binary.ts'
import { cleanExif } from './exif.ts'
import { cleanPhotoshop, cleanXmp } from './rights.ts'

export type MetadataStatus = 'cleaned' | 'partial' | 'uncleaned' | 'unchanged'
export interface MetadataReport { status: MetadataStatus; removedBlocks: number; protectedBlocks: number; reason: string; format: 'jpeg' | 'png' | 'webp' }
export interface MetadataResult { data: Uint8Array; mime: string; report: MetadataReport }
export interface Piece { start: number; original: Uint8Array; output: Uint8Array; data?: Uint8Array; issue?: string; kind: string }
export const MAX_EXPORT_IMAGE_BYTES = 100 * 1024 * 1024
export function imageKind(b: Uint8Array): 'jpeg' | 'png' | 'webp' | undefined {
  if (b[0] === 255 && b[1] === 216) return 'jpeg'
  if (b.length >= 8 && same(b.subarray(0, 8), new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png'
  if (b.length >= 12 && ascii(b.subarray(0, 4)) === 'RIFF' && ascii(b.subarray(8, 12)) === 'WEBP') return 'webp'
}
const empty = new Uint8Array()
const xmpHead = encoder.encode('http://ns.adobe.com/xap/1.0/\0')
const mpfHead = encoder.encode('MPF\0')
const starts = (b: Uint8Array, prefix: Uint8Array): boolean => b.length >= prefix.length && same(b.subarray(0, prefix.length), prefix)
async function inflate(data: Uint8Array): Promise<Uint8Array | undefined> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const parts: Uint8Array[] = []; let size = 0
  try {
    while (true) {
      const r = await reader.read()
      if (r.done) break
      size += r.value.length
      if (size > 4 * 1024 * 1024) return undefined
      parts.push(r.value)
    }
  } catch {
    return undefined
  } finally {
    await reader.cancel().catch(() => {})
  }
  return cat(...parts)
}
async function pngText(type: string, b: Uint8Array): Promise<{ output?: Uint8Array }> {
  const zero = b.indexOf(0)
  // 键名无效、超长、旧式 raw profile 或所有普通作者/来源/版权文本块一律直接剥离，防止 AI 标识逃逸或阻断导出。
  if (zero <= 0 || zero > 79) return {}
  const key = latin.decode(b.subarray(0, zero))
  if (!/^XML:com\.adobe\.xmp$/i.test(key)) return {}
  let text: Uint8Array | undefined
  if (type === 'tEXt') text = b.subarray(zero + 1)
  else if (type === 'zTXt') {
    if (b[zero + 1] !== 0) return {}
    text = await inflate(b.subarray(zero + 2))
  } else {
    if ((b[zero + 1] !== 0 && b[zero + 1] !== 1) || b[zero + 2] !== 0) return {}
    const languageEnd = b.indexOf(0, zero + 3), translatedEnd = languageEnd >= 0 ? b.indexOf(0, languageEnd + 1) : -1
    if (languageEnd < zero + 3 || translatedEnd < languageEnd + 1) return {}
    text = b[zero + 1] ? await inflate(b.subarray(translatedEnd + 1)) : b.subarray(translatedEnd + 1)
  }
  if (!text) return {}
  const cleaned = cleanXmp(text)
  return { output: cleaned ? pngChunk('iTXt', cat(encoder.encode('XML:com.adobe.xmp'), new Uint8Array(5), cleaned)) : undefined }
}
async function parsePng(b: Uint8Array): Promise<Piece[]> {
  const pieces: Piece[] = [{ start: 0, original: b.subarray(0, 8), output: b.subarray(0, 8), kind: 'signature' }]
  let offset = 8, ended = false, image = false
  while (offset < b.length) {
    check(offset + 12 <= b.length)
    const length = view(b).getUint32(offset), end = offset + 12 + length
    check(end <= b.length)
    const type = ascii(b.subarray(offset + 4, offset + 8)), data = b.subarray(offset + 8, end - 4), original = b.subarray(offset, end)
    check(/^[A-Za-z]{4}$/.test(type) && crc32(original.subarray(4, original.length - 4)) === view(b).getUint32(end - 4), 'PNG 数据块校验失败，未导出')
    if (offset === 8) check(type === 'IHDR' && length === 13 && view(data).getUint32(0) && view(data).getUint32(4))
    else check(type !== 'IHDR')
    if (type === 'IDAT') image = true
    if (type === 'IEND') { check(length === 0 && image); ended = true }
    let output: Uint8Array = original
    // 元数据块清理发生任何解析/解压异常时直接丢弃该块（output = empty），既不阻断导出也不原样残留。
    try {
      if (type === 'caBX') output = empty
      else if (['tEXt', 'zTXt', 'iTXt'].includes(type)) { const clean = await pngText(type, data); output = clean.output ?? empty }
      else if (type === 'eXIf') { const clean = cleanExif(data); output = clean ? pngChunk(type, clean) : empty }
      else if (type === 'tIME') output = empty
    } catch { output = empty }
    // 未识别块原样保留，避免破坏 APNG、HDR、色彩配置（iCCP/sRGB/gAMA/cHRM/pHYs）及未来扩展。
    pieces.push({ start: offset, original, output, kind: type })
    offset = end
    if (ended) {
      if (offset < b.length) pieces.push({ start: offset, original: b.subarray(offset), output: empty, kind: 'trailing' })
      break
    }
  }
  check(ended, 'PNG 缺少结束数据块，未导出')
  return pieces
}
function parseJpeg(b: Uint8Array): Piece[] {
  const pieces: Piece[] = [{ start: 0, original: b.subarray(0, 2), output: b.subarray(0, 2), kind: 'SOI' }]
  let offset = 2, ended = false, hasFrame = false, hasScan = false
  while (offset < b.length) {
    const start = offset
    check(b[offset++] === 255)
    while (b[offset] === 255) offset++
    const marker = b[offset++]
    if (marker === 0xd9) {
      pieces.push({ start, original: b.subarray(start, offset), output: b.subarray(start, offset), kind: 'EOI' })
      if (offset < b.length) pieces.push({ start: offset, original: b.subarray(offset), output: empty, kind: 'trailing' })
      ended = true
      break
    }
    check(marker !== undefined && marker !== 0 && marker !== 0xd8 && !(marker >= 0xd0 && marker <= 0xd7) && offset + 2 <= b.length)
    const length = view(b).getUint16(offset), dataStart = offset + 2, end = offset + length
    check(length >= 2 && end <= b.length)
    const original = b.subarray(start, end), data = b.subarray(dataStart, end)
    if ([0xc0, 0xc1, 0xc2].includes(marker)) { check(data.length >= 6 && view(data).getUint16(1) && view(data).getUint16(3)); hasFrame = true }
    let output: Uint8Array = original
    // 元数据段解析或重建异常时直接整段丢弃，保护 APP2 ICC、APP14 与核心扫描图像数据。
    try {
      if (marker === 0xe1 && starts(data, encoder.encode('Exif\0\0'))) { const clean = cleanExif(data); output = clean ? jpegSegment(marker, clean) : empty }
      else if (marker === 0xe1 && starts(data, xmpHead)) { const text = data.subarray(xmpHead.length); const clean = cleanXmp(text); output = clean ? jpegSegment(marker, cat(xmpHead, clean)) : empty }
      else if (marker === 0xe1 && ascii(data.subarray(0, 34)).startsWith('http://ns.adobe.com/xmp/extension/')) output = empty
      else if (marker === 0xed) { const clean = cleanPhotoshop(data); output = clean ? jpegSegment(marker, clean) : empty }
      else if (marker === 0xfe) output = empty
      else if (marker >= 0xe1 && marker <= 0xef && ![0xe2, 0xee].includes(marker)) output = empty
    } catch { output = empty }
    // APP2 包括 ICC / MPF / HDR 增益图定位；整体保留，避免损伤多图和色彩解释。APP11（JUMBF）为 C2PA 凭证，随其他 APPn 一并移除。
    pieces.push({ start, original, output, data, kind: `APP${marker - 0xe0}` })
    offset = end
    if (marker === 0xda) {
      hasScan = true; const scanStart = offset
      while (offset < b.length) {
        if (b[offset] !== 255) { offset++; continue }
        let next = offset + 1
        while (b[next] === 255) next++
        if (b[next] === 0 || (b[next] >= 0xd0 && b[next] <= 0xd7)) { offset = next + 1; continue }
        break
      }
      pieces.push({ start: scanStart, original: b.subarray(scanStart, offset), output: b.subarray(scanStart, offset), kind: 'scan' })
    }
  }
  check(ended && hasFrame && hasScan, 'JPEG 图像数据不完整，未导出')
  return pieces
}
function parseWebp(b: Uint8Array): Piece[] {
  check(b.length >= 12, 'WebP 图像数据不完整，未导出')
  const declaredEnd = view(b).getUint32(4, true) + 8
  // 文件短于 RIFF 声明长度视为截断坏图；尾部多余填充/尾随字节自动截断丢弃。
  check(declaredEnd >= 12 && declaredEnd <= b.length, 'WebP 文件长度不一致，未导出')
  const pieces: Piece[] = [{ start: 0, original: b.subarray(0, 12), output: b.slice(0, 12), kind: 'RIFF' }]
  let image = false, vp8x = false
  for (let offset = 12; offset < declaredEnd;) {
    check(offset + 8 <= declaredEnd)
    const type = ascii(b.subarray(offset, offset + 4)), length = view(b).getUint32(offset + 4, true), end = offset + 8 + length + (length & 1)
    check(end <= declaredEnd)
    const original = b.subarray(offset, end), data = b.subarray(offset + 8, offset + 8 + length)
    if (['VP8 ', 'VP8L', 'ANMF'].includes(type)) { check(length > 0); image = true }
    if (type === 'VP8X') { check(!vp8x && offset === 12 && length === 10); vp8x = true }
    let output = original
    try {
      if (type === 'C2PA') output = empty
      else if (type === 'EXIF') { const clean = cleanExif(data); output = clean ? riffChunk(type, clean) : empty }
      else if (type === 'XMP ') { const clean = cleanXmp(data); output = clean ? riffChunk(type, clean) : empty }
    } catch { output = empty }
    pieces.push({ start: offset, original, output, kind: type })
    offset = end
  }
  if (declaredEnd < b.length) pieces.push({ start: declaredEnd, original: b.subarray(declaredEnd), output: empty, kind: 'trailing' })
  check(image, 'WebP 缺少图像数据，未导出')
  return pieces
}
export async function cleanImageMetadata(input: Uint8Array): Promise<MetadataResult> {
  check(input.length > 0 && input.length <= MAX_EXPORT_IMAGE_BYTES, '图片为空或超过 100 MiB，未导出')
  // Node Buffer 的 slice 与原数据共享内存。统一为普通字节视图，确保后续切片是副本。
  input = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  const format = imageKind(input)
  check(format, '自动元数据处理仅支持 JPG、PNG、WebP；未导出未经处理的文件')
  const pieces = format === 'png' ? await parsePng(input) : format === 'jpeg' ? parseJpeg(input) : parseWebp(input)
  const issue = pieces.find(p => p.issue !== undefined)?.issue
  check(issue === undefined, issue || '元数据解析失败')
  // MPF / HDR 图像使用绝对偏移，缩短头部会损坏后续图像定位，因此保持完整原文件（直接基于已解析 payload data 检测，兼容合法多字节 0xFF 填充前缀）。
  if (format === 'jpeg' && pieces.some(p => p.kind === 'APP2' && p.data !== undefined && starts(p.data, mpfHead))) {
    return { data: input.slice(), mime: 'image/jpeg', report: { format, status: 'uncleaned', removedBlocks: 0, protectedBlocks: 1, reason: '未清理：图片含多图／HDR 偏移索引，已保留原文件完整性' } }
  }
  if (format === 'webp') {
    const flags = pieces.find(p => p.kind === 'VP8X')
    if (flags) {
      flags.output = flags.output.slice()
      flags.output[8] = (flags.output[8] & ~0x0c) | (pieces.some(p => p.kind === 'EXIF' && p.output.length) ? 8 : 0) | (pieces.some(p => p.kind === 'XMP ' && p.output.length) ? 4 : 0)
    }
  }
  const changed = pieces.filter(p => !same(p.original, p.output)).length
  const output = cat(...pieces.map(p => p.output))
  if (format === 'webp') view(output).setUint32(4, output.length - 8, true)
  return { data: output, mime: `image/${format}`, report: { format, status: changed ? 'cleaned' : 'unchanged', removedBlocks: changed, protectedBlocks: 0,
    reason: changed ? '已清理元数据：已移除 C2PA 来源凭证、AI 生成标识、文本注释及非必要元数据；保留色彩配置与方向' : '无需清理：未发现可移除的隐私或 AI 来源元数据' } }
}
