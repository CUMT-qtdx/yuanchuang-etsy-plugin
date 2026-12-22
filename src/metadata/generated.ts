import type { GeneratedImage } from '../protocol.ts'
import { cleanImageMetadata, imageKind, type MetadataReport } from './aimeta.ts'

export type GenerationMetadata = MetadataReport | {
  status: 'failed' | 'unsupported'
  format?: MetadataReport['format']
  reason: string
  removedBlocks: 0
  protectedBlocks: 0
}

/** 历史图片按需处理内存副本，不写回历史原件。失败仍可预览，主动导出时另行复检。 */
export async function prepareDisplayImage(image: { data: Buffer; mime: string }, archived?: GenerationMetadata) {
  if (archived) return { ...image, metadataStatus: archived.status }
  if (!imageKind(image.data)) return { ...image, metadataStatus: 'unsupported' as const }
  try {
    const cleaned = await cleanImageMetadata(image.data)
    const data = cleaned.report.removedBlocks
      ? Buffer.from(cleaned.data.buffer, cleaned.data.byteOffset, cleaned.data.byteLength)
      : image.data
    return { data, mime: cleaned.mime, metadataStatus: cleaned.report.status }
  } catch {
    return { ...image, metadataStatus: 'failed' as const }
  }
}

/** 生成成功后、归档和分发前执行。异常仅标记本次结果，避免丢失已付费的图或触发重复生成。 */
export async function prepareGeneratedImage(source: GeneratedImage): Promise<{ image: GeneratedImage; report: GenerationMetadata }> {
  const bytes = Buffer.from(source.b64, 'base64')
  const format = imageKind(bytes)
  let report: GenerationMetadata
  let image = source
  if (!format) {
    report = { status: 'unsupported', reason: '未清理：该格式暂不支持自动处理，已在本机保留。', removedBlocks: 0, protectedBlocks: 0 }
  } else {
    try {
      const result = await cleanImageMetadata(bytes)
      report = result.report
      image = { ...source, mime: result.mime, b64: report.removedBlocks ? Buffer.from(result.data.buffer, result.data.byteOffset, result.data.byteLength).toString('base64') : source.b64 }
    } catch {
      // 不把解析器的输入、路径或上游响应写入商品记录。
      report = { format, status: 'failed', reason: '未清理：图片结构或元数据异常，已保留本机副本，请核对后再使用。', removedBlocks: 0, protectedBlocks: 0 }
    }
  }
  return { image: { ...image, metadata: report }, report }
}
