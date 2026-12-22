import type { GenerationMetadata } from './generated.ts'

/** 只在图片有实际处理记录时展示状态，旧档案留空。 */
export function metadataLabel(report?: GenerationMetadata): string {
  if (!report) return ''
  switch (report.status) {
    case 'cleaned': return '已清理元数据'
    case 'unchanged': return '无需清理'
    case 'partial': return '部分清理 · 保留来源凭证'
    case 'uncleaned': return report.reason.includes('C2PA') ? '已保留来源凭证' : '已保留原文件'
    case 'failed': return '元数据清理失败'
    case 'unsupported': return '暂不支持清理'
  }
}

export function metadataHint(report?: GenerationMetadata): string {
  if (!report) return ''
  const keptCredential = (report.status === 'partial' || report.status === 'uncleaned') && report.reason.includes('C2PA')
  return keptCredential ? report.reason + '。平台仍可能显示 AI 内容提示。' : report.reason
}
