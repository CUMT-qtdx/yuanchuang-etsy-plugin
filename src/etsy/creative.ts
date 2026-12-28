import { detectImageMime } from '../image-format.ts'
import type { GenerateRequest } from '../protocol.ts'
import { applyRulePackAppendix } from '../studios/rule-packs.ts'
import { charmPrompt, charmRevisePrompt, charmScenes, charmTitle, normalizeCharmSettings, type CharmSettings } from './charm/options.ts'
import { hoopPrompt, hoopRevisePrompt, hoopScenesForDisplay, hoopTitle, normalizeHoopSettings, type HoopSettings } from './hoop/options.ts'
import { leatherColors, leatherPrompt, leatherRevisePrompt, leatherScenesFor, leatherTitle, normalizeLeatherSettings, type LeatherSettings } from './leather/options.ts'
import { isCover, layoutLabels, type ReorderOptions } from './reorder/layout.ts'
import { reorderOptions, reorderPrompt } from './reorder/prompt.ts'
import type { CreativeSlotSpec, ProductStart } from './types.ts'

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

export type CreativeBatchMode = 'standard' | 'suite' | 'multi-color-sku' | 'ab-compare'

export type CreativeJob =
  | { kind: 'hoop'; settings: HoopSettings; hasSubject: boolean; hasCraft: boolean; batchMode?: CreativeBatchMode }
  | { kind: 'reorder'; layout?: ReorderOptions; batch?: ReorderBatchSlot[] }
  | { kind: 'charm'; settings: CharmSettings; hasSubject: boolean; hasDetail: boolean; batchMode?: CreativeBatchMode }
  | { kind: 'leather'; settings: LeatherSettings; hasBase: boolean; hasPattern: boolean; batchMode?: CreativeBatchMode }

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
  const rawBatchMode = typeof body.batchMode === 'string' ? body.batchMode : 'standard'
  const batchMode: CreativeBatchMode = (['standard', 'suite', 'multi-color-sku', 'ab-compare'] as const).includes(rawBatchMode as CreativeBatchMode)
    ? rawBatchMode as CreativeBatchMode
    : 'standard'
  const compareRaw = body.compareModel && typeof body.compareModel === 'object' ? body.compareModel as { channelId?: unknown; model?: unknown } : undefined
  const compareModel = typeof compareRaw?.model === 'string' && compareRaw.model.trim()
    ? { channelId: typeof compareRaw.channelId === 'string' ? compareRaw.channelId : '', model: compareRaw.model.trim() }
    : undefined
  const compareARaw = body.compareModelA && typeof body.compareModelA === 'object' ? body.compareModelA as { channelId?: unknown; model?: unknown } : undefined
  const compareModelA = typeof compareARaw?.model === 'string' && compareARaw.model.trim()
    ? { channelId: typeof compareARaw.channelId === 'string' ? compareARaw.channelId : '', model: compareARaw.model.trim() }
    : undefined
  const requestedSuiteScenes = Array.isArray(body.suiteScenes)
    ? [...new Set(body.suiteScenes.filter((s): s is string => typeof s === 'string' && s.trim().length > 0))].slice(0, 4)
    : []
  let job: CreativeJob, prompt: string, name: string, size: string, count = 1
  let pendingSlots: Array<{ label: string; prompt: string; size?: string; channelId?: string; model?: string }> | undefined
  if (body.kind === 'hoop') {
    const settings = normalizeHoopSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (reviseInstruction) {
      if (!subject) throw new Error('请先选择一张已生成的绣绷成品再修改')
      job = { kind: 'hoop', settings: { ...settings, count: 1 }, hasSubject: true, hasCraft: false }
      prompt = applyRulePackAppendix('hoop', hoopRevisePrompt(settings, reviseInstruction), settings.scene)
      name = hoopTitle(settings) + ' · 精修'
      size = '1:1'
      count = 1
    } else if (batchMode === 'suite') {
      const allowedHoopScenes = hoopScenesForDisplay(settings.display)
      const picked = (requestedSuiteScenes.length
        ? requestedSuiteScenes.map(id => allowedHoopScenes.find(sc => sc.id === id)).filter((sc): sc is typeof allowedHoopScenes[number] => !!sc)
        : allowedHoopScenes.slice(0, 4))
      if (picked.length < 2) throw new Error('场景套图请至少勾选 2 个当前模式可用的拍摄背景（最多 4 个）')
      job = { kind: 'hoop', settings: { ...settings, count: picked.length }, hasSubject: !!subject, hasCraft: !!craft, batchMode }
      pendingSlots = picked.map(sc => {
        const next = { ...settings, scene: sc.id, count: 1 }
        return { label: sc.label, prompt: applyRulePackAppendix('hoop', hoopPrompt(next, !!craft, !!subject), sc.id) }
      })
      prompt = pendingSlots[0].prompt
      name = `${hoopTitle(settings)} · ${picked.length}场景套图`
      size = settings.ratio
      count = pendingSlots.length
    } else {
      const requested = (body.settings as Partial<HoopSettings> | undefined)?.count
      if (requested !== undefined && requested !== settings.count) throw new Error('绣绷每次可生成 1 至 4 张')
      job = { kind: 'hoop', settings, hasSubject: !!subject, hasCraft: !!craft, ...(batchMode === 'ab-compare' ? { batchMode } : {}) }
      prompt = applyRulePackAppendix('hoop', hoopPrompt(settings, !!craft, !!subject), settings.scene)
      name = batchMode === 'ab-compare' ? `${hoopTitle(settings)} · 双模型对比` : hoopTitle(settings)
      size = settings.ratio
      count = batchMode === 'ab-compare' ? 2 : settings.count
    }
  } else if (body.kind === 'charm') {
    const settings = normalizeCharmSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (!subject) throw new Error(reviseInstruction ? '请先选择一张已生成的挂饰成品再修改' : '请先上传组装好的挂饰实物照片')
    if (reviseInstruction) {
      job = { kind: 'charm', settings: { ...settings, count: 1 }, hasSubject: true, hasDetail: false }
      prompt = applyRulePackAppendix('charm', charmRevisePrompt(settings, reviseInstruction), settings.scene)
      name = charmTitle(settings) + ' · 精修'
      size = settings.ratio
      count = 1
    } else if (batchMode === 'suite') {
      const defaultCharmSuite = ['bag-black', 'hand-hold', 'white-flat', 'plate-flat']
      const picked = (requestedSuiteScenes.length ? requestedSuiteScenes : defaultCharmSuite)
        .map(sid => charmScenes.find(item => item.id === sid))
        .filter((sc): sc is typeof charmScenes[number] => !!sc)
      if (picked.length < 2) throw new Error('场景套图请至少勾选 2 个拍摄背景（最多 4 个）')
      job = { kind: 'charm', settings: { ...settings, count: picked.length }, hasSubject: true, hasDetail: !!craft, batchMode }
      pendingSlots = picked.map(sc => {
        const next = { ...settings, scene: sc.id, count: 1 }
        return { label: sc.label, prompt: applyRulePackAppendix('charm', charmPrompt(next, !!craft), sc.id) }
      })
      prompt = pendingSlots[0].prompt
      name = `挂饰 · ${picked.length}场景套图`
      size = settings.ratio
      count = pendingSlots.length
    } else {
      const requested = (body.settings as Partial<CharmSettings> | undefined)?.count
      if (requested !== undefined && requested !== settings.count) throw new Error('挂饰每次可生成 1 至 4 张')
      job = { kind: 'charm', settings, hasSubject: true, hasDetail: !!craft, ...(batchMode === 'ab-compare' ? { batchMode } : {}) }
      prompt = applyRulePackAppendix('charm', charmPrompt(settings, !!craft), settings.scene)
      name = batchMode === 'ab-compare' ? `${charmTitle(settings)} · 双模型对比` : charmTitle(settings)
      size = settings.ratio
      count = batchMode === 'ab-compare' ? 2 : settings.count
    }
  } else if (body.kind === 'leather') {
    const settings = normalizeLeatherSettings(body.settings)
    const reviseInstruction = typeof body.reviseInstruction === 'string' ? body.reviseInstruction.trim() : ''
    if (reviseInstruction) {
      if (!subject) throw new Error('请先选择一张已生成的皮革成品再修改')
      job = { kind: 'leather', settings: { ...settings, count: 1 }, hasBase: true, hasPattern: false }
      prompt = applyRulePackAppendix('leather', leatherRevisePrompt(settings, reviseInstruction), settings.scene)
      name = leatherTitle(settings) + ' · 精修'
      size = settings.ratio
      count = 1
    } else {
      if (settings.mode === 'redesign' && !subject) throw new Error('参考图改款模式请先上传一张参考图')
      if (settings.mode === 'texture_only' && !subject) throw new Error('「仅改雕刻质感」模式请先上传一张待精修原图')
      if (settings.mode === 'blank' && settings.product === 'any_leather' && !subject && !settings.notes.trim()) {
        throw new Error('「不限款·随原图」请先上传皮具实物图，或在补充要求里写明产品类型（如洗漱包/钥匙扣/钱包）')
      }
      const effectiveBatchMode: CreativeBatchMode = settings.mode === 'texture_only' && (batchMode === 'suite' || batchMode === 'multi-color-sku')
        ? 'standard'
        : batchMode
      if (effectiveBatchMode === 'suite') {
        const allowedLeatherScenes = leatherScenesFor(settings.product, settings.display)
        const suiteSpecs: Array<{ label: string; patch: Partial<LeatherSettings> }> = requestedSuiteScenes.length
          ? requestedSuiteScenes
            .map(sid => allowedLeatherScenes.find(item => item.id === sid))
            .filter((sc): sc is typeof allowedLeatherScenes[number] => !!sc)
            .map(sc => ({ label: sc.label, patch: { scene: sc.id, display: settings.display } }))
          : settings.display === 'multi_color'
            ? allowedLeatherScenes.slice(0, 4).map(sc => ({ label: sc.label, patch: { scene: sc.id, display: 'multi_color' as const } }))
            : settings.product === 'travel_set'
              ? [
                { label: '浅橡木礼盒拍', patch: { scene: 'oak_giftbox', display: 'single' } },
                { label: '暖米石材台面', patch: { scene: 'warm_stone', display: 'single' } },
                { label: '极简暖白棚拍', patch: { scene: 'clean_studio', display: 'single' } },
                { label: '复古实木桌面', patch: { scene: 'rustic_wood', display: 'single' } },
              ]
              : [
                { label: '复古实木桌面', patch: { scene: 'rustic_wood', display: 'single' } },
                { label: '暖米石材台面', patch: { scene: 'warm_stone', display: 'single' } },
                { label: '复古皮箱挂拍', patch: { scene: 'suitcase', display: 'single' } },
                { label: '复古地图平铺', patch: { scene: 'flat_map', display: 'single' } },
              ]
        if (suiteSpecs.length < 2) throw new Error('场景套图请至少勾选 2 个当前模式可用的拍摄背景（最多 4 个）')
        job = { kind: 'leather', settings: { ...settings, count: suiteSpecs.length }, hasBase: !!subject, hasPattern: !!craft, batchMode }
        pendingSlots = suiteSpecs.map(spec => {
          const next = normalizeLeatherSettings({ ...settings, ...spec.patch, count: 1 })
          return { label: spec.label, prompt: applyRulePackAppendix('leather', leatherPrompt(next, { hasBase: !!subject, hasPattern: !!craft }), next.scene) }
        })
        prompt = pendingSlots[0].prompt
        name = `${leatherTitle(settings)} · ${suiteSpecs.length}场景套图`
        size = settings.ratio
        count = pendingSlots.length
      } else if (effectiveBatchMode === 'multi-color-sku') {
        const rawColors = Array.isArray(body.skuColors) ? body.skuColors.filter((c): c is string => typeof c === 'string') : []
        const validColors = [...new Set(rawColors)]
          .map(id => leatherColors.find(c => c.id === id && c.id !== 'keep'))
          .filter((c): c is NonNullable<typeof c> => !!c)
          .slice(0, 4)
        if (validColors.length < 2) throw new Error('多色 SKU 批出请至少选择 2 种皮料颜色（最多 4 种）')
        job = { kind: 'leather', settings: { ...settings, count: validColors.length, display: 'single' }, hasBase: !!subject, hasPattern: !!craft, batchMode }
        pendingSlots = validColors.map(colorObj => {
          const next = normalizeLeatherSettings({ ...settings, display: 'single', color: colorObj.id, count: 1 })
          return { label: colorObj.label, prompt: applyRulePackAppendix('leather', leatherPrompt(next, { hasBase: !!subject, hasPattern: !!craft }), next.scene) }
        })
        prompt = pendingSlots[0].prompt
        name = `${leatherTitle({ ...settings, color: 'keep' })} · ${validColors.length}色SKU`
        size = settings.ratio
        count = pendingSlots.length
      } else {
        const requested = (body.settings as Partial<LeatherSettings> | undefined)?.count
        if (requested !== undefined && requested !== settings.count) throw new Error('皮革雕刻每次可生成 1 至 4 张')
        job = { kind: 'leather', settings, hasBase: !!subject, hasPattern: !!craft, ...(effectiveBatchMode === 'ab-compare' ? { batchMode: effectiveBatchMode } : {}) }
        prompt = applyRulePackAppendix('leather', leatherPrompt(settings, { hasBase: !!subject, hasPattern: !!craft }), settings.scene)
        name = effectiveBatchMode === 'ab-compare' ? `${leatherTitle(settings)} · 双模型对比` : leatherTitle(settings)
        size = settings.ratio
        count = effectiveBatchMode === 'ab-compare' ? 2 : settings.count
      }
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
        const slotPrompt = applyRulePackAppendix('reorder', reorderPrompt(slotLayout), slotLayout.layout)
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
    prompt = applyRulePackAppendix('reorder', reorderPrompt(layout), layout.layout)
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

  let creativeSlots: CreativeSlotSpec[] | undefined
  if (batchMode === 'ab-compare' && job.kind !== 'reorder') {
    if (!compareModel) throw new Error('双模型对比请先选择模型 B')
    const normalizedA = compareModelA
      ? normalize({
          mode: image ? 'edit' : 'text', model: compareModelA.model, channelId: compareModelA.channelId || undefined, quality,
          detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
          prompt, size, n: 1, ...(image ? { image } : {}), ...(subject && craft ? { images: [craft] } : {}),
        })
      : normalized
    if (!normalizedA.ok) throw new Error(`模型 A 不可用：${normalizedA.message}`)
    const normalizedB = normalize({
      mode: image ? 'edit' : 'text', model: compareModel.model, channelId: compareModel.channelId || undefined, quality,
      detail: raw.detail === 'high' || raw.detail === 'standard' ? raw.detail : '',
      prompt, size, n: 1, ...(image ? { image } : {}), ...(subject && craft ? { images: [craft] } : {}),
    })
    if (!normalizedB.ok) throw new Error(`模型 B 不可用：${normalizedB.message}`)
    creativeSlots = [
      { label: `模型A · ${normalizedA.request.model}`, prompt, request: normalizedA.request },
      { label: `模型B · ${normalizedB.request.model}`, prompt, request: normalizedB.request },
    ]
    count = 2
  } else if (pendingSlots?.length) {
    creativeSlots = pendingSlots.map(slot => ({
      label: slot.label,
      prompt: slot.prompt,
      request: { ...normalized.request, prompt: slot.prompt, size: slot.size ?? size },
    }))
    count = creativeSlots.length
  }

  return {
    creative: job,
    ...(creativeSlots ? { creativeSlots } : {}),
    requestKey: job.kind + '-' + key,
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
  const prompt = applyRulePackAppendix('reorder', reorderPrompt(layout), layout.layout)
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
