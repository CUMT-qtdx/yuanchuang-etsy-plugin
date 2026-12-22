import type { GeneratedImage } from '../protocol.ts'
import { cleanImageMetadata, MAX_EXPORT_IMAGE_BYTES } from '../metadata/aimeta.ts'
import { exportNotice, readResponse } from './metadata-download.ts'

/** 复制前复检旧附件。系统剪贴板会重新编码图片，含多图／HDR 偏移索引的文件使用下载入口保留原格式。 */
async function pngBlob(bytes: Uint8Array): Promise<Blob> {
  const cleaned = await cleanImageMetadata(bytes)
  if (cleaned.report.protectedBlocks) throw new Error('剪贴板无法完整保留多图或 HDR 信息，请使用“下载原图”。')
  const blob = new Blob([cleaned.data], { type: cleaned.mime })
  if (cleaned.mime === 'image/png') return blob
  const url = URL.createObjectURL(blob)
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const source = new Image()
      source.onerror = () => reject(new Error('图片解码失败'))
      source.onload = () => {
        try {
          const canvas = document.createElement('canvas')
          canvas.width = source.naturalWidth
          canvas.height = source.naturalHeight
          const context = canvas.getContext('2d')
          if (!context || !canvas.width || !canvas.height) throw new Error('无法转换图片格式')
          context.drawImage(source, 0, 0)
          canvas.toBlob(png => png ? resolve(png) : reject(new Error('无法生成剪贴板图片')), 'image/png')
        } catch (error) { reject(error) }
      }
      source.src = url
    })
  } finally { URL.revokeObjectURL(url) }
}

/** 在点击时立即启动写入，避免异步读取或转换导致浏览器收回用户手势授权。 */
async function writeImage(read: () => Promise<Uint8Array>): Promise<void> {
  try {
    if (typeof ClipboardItem === 'undefined' || navigator.clipboard?.write === undefined) throw new Error('当前环境无法写入图片剪贴板，请使用“下载原图”。')
    const ready = read().then(pngBlob)
    // 系统可能在读取结束前拒绝写入，分别接住两条异步路径的错误。
    void ready.catch(() => {})
    await Promise.all([ready, navigator.clipboard.write([new ClipboardItem({ 'image/png': ready })])])
  } catch (error) {
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      exportNotice(`未复制图片。${error instanceof Error ? error.message : '请检查剪贴板权限。'}`, true)
    }
    throw error
  }
}

export function copyGeneratedImage(image: GeneratedImage): Promise<void> {
  return writeImage(async () => {
    const binary = atob(image.b64)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
    return bytes
  })
}

export function copyImageUrl(url: string): Promise<void> {
  return writeImage(async () => readResponse(await fetch(url, { cache: 'no-store' }), MAX_EXPORT_IMAGE_BYTES))
}
