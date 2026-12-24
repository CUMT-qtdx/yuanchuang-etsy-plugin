import { detectImageMime } from '../image-format.ts'
import type { GenerateRequest } from '../protocol.ts'
import { charmPrompt, charmRevisePrompt, charmTitle, normalizeCharmSettings, type CharmSettings } from './charm/options.ts'
import { hoopPrompt, hoopRevisePrompt, hoopTitle, normalizeHoopSettings, type HoopSettings } from './hoop/options.ts'
import { leatherPrompt, leatherRevisePrompt, leatherTitle, normalizeLeatherSettings, type LeatherSettings } from './leather/options.ts'
import { isCover, layoutLabels, type ReorderOptions } from './reorder/layout.ts'
import { reorderOptions, reorderPrompt } from './reorder/prompt.ts'
import type { ProductStart } from './types.ts'

export interface ReorderBatchSlot {
  fileName: string
  engine: 'local-grid' | 'local-rows' | 'ai'
  layout?: ReorderOptions
  count?: number
}

export interface ReorderBatchSlotInput extends ReorderBatchSlot {
  subject: string
  localResult?: string
  generation?: GenerateRequest
}

export type CreativeJob =
  | { kind: 'hoop'; settings: HoopSettings; hasSubject: boolean; hasCraft: boolean }
  | { kind: 'reorder'; layout?: ReorderOptions; batch?: ReorderBatchSlot[] }
  | { kind: 'charm'; settings: CharmSettings; hasSubject: boolean; hasDetail: boolean }
  | { kind: 'leather'; settings: LeatherSettings; hasBase: boolean; hasPattern: boolean }

const ratios = ['1:1', '3:4', '4:3', '4:5', '5:4', '2:3', '3:2', '16:9', '9:16', '21:9']
const reorderEngines = new Set(['local-grid', 'local-rows', 'ai'])

function reference(value: unknown): string | undefined {
  if (value == null || value === '') return
  if (typeof value !== 'string') throw new Error('请选择一张图片')
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) throw new Error('仅支持 JPG、PNG 或 WebP 参考图')
  if (Buffer.byteLength(match[2], 'base64') > 10 * 1024 * 1024) throw new Error('每张参考图不能超过 10 MiB')
  if (detectImageMime(Buffer.from(match[2].slice(0, 24), 'base64')) !== match[1]) throw new Error('图片内容与文件格式不一致')
  return value
}

/** 仅从共享设置读取渠道、模型和画质。提示词、图片用途、张数和调用上限由工作台决定。 */
export function creativeStart(body: Record<string, unknown>, normalize: (request: GenerateRequest) =>
  { ok: true; request: GenerateRequest } | { ok: false; message: string }): ProductStart {
  if (body.kind !== 'hoop' && body.kind !== 'reorder' && body.kind !== 'charm' && body.kind !== 'leather') throw new Error('请选择绣绷、贴纸排版、挂饰或皮革雕刻工作台')
  const key = String(body.requestKey ?? '')
  if (!/^[a-zA-Z0-9-]{8,72}$/.test(key)) throw new Error('无效请求标识')
  const subject = reference(body.subject), craft = reference(body.craft)
  const raw = body.generation as Partial<GenerateRequest> | undefined
  if (typeof raw?.model !== 'string' || !raw.model.trim()) throw new Error('请先在顶部选择生图模型')
  const quality = raw.quality ?? 'auto'
  if (!['auto', '1k', '2k', '4k'].includes(quality)) throw new Error('请选择合适的分辨率')
  let job: CreativeJob, prompt: string, name: string, size: string, count = 1
  if (body.kind === 'hoop') {
    const settings = normalizeHoopSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (reviseInstruction) {
      if (!subject) throw new Error('请先选择一张已生成的绣绷成品再修改')
      job = { kind: 'hoop', settings: { ...settings, count: 1 }, hasSubject: true, hasCraft: false }
      prompt = hoopRevisePrompt(settings, reviseInstruction)
      name = hoopTitle(settings) + ' · 精修'
      size = '1:1'
      count = 1
    } else {
      const requested = (body.settings as Partial<HoopSettings> | undefined)?.count
      if (requested !== undefined && requested !== settings.count) throw new Error('绣绷每次可生成 1 至 4 张')
      job = { kind: 'hoop', settings, hasSubject: !!subject, hasCraft: !!craft }
      prompt = hoopPrompt(settings, !!craft, !!subject)
      name = hoopTitle(settings)
      size = settings.ratio
      count = settings.count
    }
  } else if (body.kind === 'charm') {
    const settings = normalizeCharmSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (!subject) throw new Error(reviseInstruction ? '请先选择一张已生成的挂饰成品再修改' : '请先上传组装好的挂饰实物照片')
    if (reviseInstruction) {
      job = { kind: 'charm', settings: { ...settings, count: 1 }, hasSubject: true, hasDetail: false }
      prompt = charmRevisePrompt(settings, reviseInstruction)
      name = charmTitle(settings) + ' · 精修'
      size = settings.ratio
      count = 1
    } else {
      const requested = (body.settings as Partial<CharmSettings> | undefined)?.count
      if (requested !== undefined && requested !== settings.count) throw new Error('挂饰每次可生成 1 至 4 张')
      job = { kind: 'charm', settings, hasSubject: true, hasDetail: !!craft }
      prompt = charmPrompt(settings, !!craft)
      name = charmTitle(settings)
      size = settings.ratio
      count = settings.count
    }
  } else if (body.kind === 'leather') {
    const settings = normalizeLeatherSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (reviseInstruction) {
      if (!subject) throw new Error('请先选择一张已生成的皮革成品再修改')
      job = { kind: 'leather', settings: { ...settings, count: 1 }, hasBase: true, hasPattern: false }
      prompt = leatherRevisePrompt(settings, reviseInstruction)
      name = leatherTitle(settings) + ' · 精修'
      size = settings.ratio
      count = 1
    } else {
      if (settings.mode === 'redesign' && !subject) throw new Error('参考图改款模式请先上传一张参考图')
      const requested = (body.settings as Partial<LeatherSettings> | undefined)?.count
      if (requested !== undefined && requested !== settings.count) throw new Error('皮革雕刻每次可生成 1 至 4 张')
      job = { kind: 'leather', settings, hasBase: !!subject, hasPattern: !!craft }
      prompt = leatherPrompt(settings, { hasBase: !!subject, hasPattern: !!craft })
      name = leatherTitle(settings)
      size = settings.ratio
      count = settings.count
    }
  } else if (Array.isArray(body.batch)) {
    const rawItems = body.batch
    if (!rawItems.length || rawItems.length > 12) throw new Error('批量贴纸重排一次支持 1 至 12 张图片')
    const slots: ReorderBatchSlotInput[] = []
    let aiCount = 0
    let firstAiLayout: ReorderOptions | undefined
    let firstNormalized: GenerateRequest | undefined
    for (let i = 0; i < rawItems.length; i++) {
      const entry = rawItems[i]
      if (!entry || typeof entry !== 'object') throw new Error(`第 ${i + 1} 张贴纸数据无效`)
      const row = entry as Record<string, unknown>
      const engine = String(row.engine ?? '')
      if (!reorderEngines.has(engine)) throw new Error(`第 ${i + 1} 张贴纸的重排模式无效`)
      const slotSubject = reference(row.subject)
      if (!slotSubject) throw new Error(`第 ${i + 1} 张贴纸缺少原图`)
      const fileName = (typeof row.fileName === 'string' ? row.fileName.trim() : '').slice(0, 120) || `贴纸_${i + 1}.png`
      if (engine === 'ai') {
        const slotRatio = typeof row.ratio === 'string' && ratios.includes(row.ratio) ? row.ratio : '1:1'
        const slotLayout = reorderOptions(row.layout)
        const slotPrompt = reorderPrompt(slotLayout)
        const slotSize = isCover(slotLayout.layout) && slotLayout.layout !== 'follow' ? '1:1' : slotRatio
        const norm = normalize({
          mode: 'edit', model: raw.model, channelId: raw.channelId, quality,
          detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
          prompt: slotPrompt, size: slotSize, n: 1, image: slotSubject,
        })
        if (!norm.ok) throw new Error(norm.message)
        if (raw.channelId && norm.request.channelId !== raw.channelId) throw new Error('所选渠道已变更，请刷新模型列表后再提交')
        aiCount++
        firstAiLayout ??= slotLayout
        firstNormalized ??= norm.request
        slots.push({
          fileName, engine: 'ai', subject: slotSubject, layout: slotLayout,
          generation: { ...norm.request, retryStickerDownload: true },
        })
      } else {
        const localResult = reference(row.localResult)
        if (!localResult) throw new Error(`第 ${i + 1} 张本机贴纸缺少打乱结果`)
        const slotCount = Number(row.count)
        slots.push({
          fileName,
          engine: engine as 'local-grid' | 'local-rows',
          subject: slotSubject,
          localResult,
          ...(Number.isInteger(slotCount) && slotCount > 0 ? { count: slotCount } : {}),
        })
      }
    }
    const baseRequest = firstNormalized ?? {
      mode: 'edit' as const, model: raw.model, channelId: raw.channelId, quality,
      detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
      prompt: 'local batch sticker reorder', size: '1:1', n: 1,
    }
    const batchMeta: ReorderBatchSlot[] = slots.map(({ fileName, engine, layout, count: slotCount }) => ({
      fileName, engine, ...(layout ? { layout } : {}), ...(slotCount ? { count: slotCount } : {}),
    }))
    const batchTitle = slots.length === 1
      ? (slots[0].engine === 'ai' && slots[0].layout
        ? `${slots[0].layout.layout === 'follow' ? '贴纸重排' : isCover(slots[0].layout.layout) ? '贴纸创意排版' : '贴纸内容图'} · ${layoutLabels[slots[0].layout.layout]}`
        : `贴纸本机打乱 · ${slots[0].fileName.replace(/\.[^.]+$/, '').slice(0, 30) || '合图'}`)
      : `贴纸批量重排 · ${slots.length}张`
    return {
      creative: { kind: 'reorder', ...(firstAiLayout ? { layout: firstAiLayout } : {}), batch: batchMeta },
      requestKey: 'reorder-' + key,
      generation: { ...baseRequest, retryStickerDownload: true },
      count: slots.length,
      maxCalls: Math.max(1, aiCount * 3),
      autoCheck: false,
      reorderBatch: slots,
      facts: {
        name: batchTitle, type: 'unspecified', requirements: firstAiLayout?.notes ?? '',
        materials: '', dimensions: '', packaging: '', processing: '', delivery: '', personalization: '', confirmed: false,
      },
    }
  } else {
    if (!subject || craft) throw new Error('图片排序只接受一张原始合图')
    if (typeof body.ratio !== 'string' || !ratios.includes(body.ratio)) throw new Error('合图画幅无效')
    const layout = reorderOptions(body.layout)
    const batch = body.batchCount === undefined ? 1 : Number(body.batchCount)
    if (!Number.isInteger(batch) || batch < 1 || batch > 4) throw new Error('AI 贴纸排版每次可生成 1 至 4 张')
    job = { kind: 'reorder', layout }
    prompt = reorderPrompt(layout)
    name = (layout.layout === 'follow' ? '贴纸重排' : isCover(layout.layout) ? '贴纸创意排版' : '贴纸内容图') + ' · ' + layoutLabels[layout.layout]
    size = isCover(layout.layout) && layout.layout !== 'follow' ? '1:1' : body.ratio
    count = batch
  }
  const image = subject ?? craft
  const normalized = normalize({
    mode: image ? 'edit' : 'text', model: raw.model, channelId: raw.channelId, quality,
    detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
    prompt, size, n: 1, ...(image ? { image } : {}), ...(subject && craft ? { images: [craft] } : {}),
  })
  if (!normalized.ok) throw new Error(normalized.message)
  if (raw.channelId && normalized.request.channelId !== raw.channelId) throw new Error('所选渠道已变更，请刷新模型列表后再提交')
  return {
    creative: job, requestKey: job.kind + '-' + key,
    generation: job.kind === 'reorder' ? { ...normalized.request, retryStickerDownload: true } : normalized.request,
    count, maxCalls: count, autoCheck: false,
    facts: { name, type: 'unspecified', requirements: job.kind === 'hoop' || job.kind === 'charm' || job.kind === 'leather' ? job.settings.notes : '',
      materials: '', dimensions: '', packaging: '', processing: '', delivery: '', personalization: '', confirmed: false },
  }
}

/** 单槽原地重排（换个版式 / 重试单张），沿用同一条批量记录，不再拆成散乱单条。 */
export function creativeReorderSlot(body: Record<string, unknown>, normalize: (request: GenerateRequest) =>
  { ok: true; request: GenerateRequest } | { ok: false; message: string }): {
  id: string; slotIndex: number; layout: ReorderOptions; generation: GenerateRequest
} {
  const id = String(body.id ?? '').trim()
  if (!id) throw new Error('缺少贴纸记录标识')
  const slotIndex = Number(body.slotIndex)
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= 12) throw new Error('无效的贴纸序号')
  const raw = body.generation as Partial<GenerateRequest> | undefined
  if (typeof raw?.model !== 'string' || !raw.model.trim()) throw new Error('请先在顶部选择生图模型')
  const quality = raw.quality ?? 'auto'
  if (!['auto', '1k', '2k', '4k'].includes(quality)) throw new Error('请选择合适的分辨率')
  const ratio = typeof body.ratio === 'string' && ratios.includes(body.ratio) ? body.ratio : '1:1'
  const layout = reorderOptions(body.layout)
  const prompt = reorderPrompt(layout)
  const size = isCover(layout.layout) && layout.layout !== 'follow' ? '1:1' : ratio
  const normalized = normalize({
    mode: 'edit', model: raw.model, channelId: raw.channelId, quality,
    detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
    prompt, size, n: 1,
  })
  if (!normalized.ok) throw new Error(normalized.message)
  if (raw.channelId && normalized.request.channelId !== raw.channelId) throw new Error('所选渠道已变更，请刷新模型列表后再提交')
  return { id, slotIndex, layout, generation: { ...normalized.request, retryStickerDownload: true } }
}
