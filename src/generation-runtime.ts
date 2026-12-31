/**
 * Shared host-side generation runtime. Both the browser routes and Agent tools
 * submit to this one queue so persisted history and cancellation semantics stay
 * identical regardless of where a request originated.
 *
 * Requests carry a channel id (host-filled by the route/tool resolution); the
 * runtime picks that channel's upstream credentials, otherwise the default
 * channel, and records a channel snapshot on the history entry so usage
 * counters and filters survive channel deletion.
 */

import { randomUUID } from 'node:crypto'
import { generateImage, imageGenerationBudgetMs, ImageGenError, type UpstreamConfig } from './engine.ts'
import { detectImageMime } from './image-format.ts'
import { vendorOf, type SubscriptionManager, type SubscriptionReferenceImage } from './subscription/manager.ts'
import { appendHistory } from './history-store.ts'
import { prepareGeneratedImage } from './metadata/generated.ts'
import { GenerationTaskQueue } from './task-queue.ts'
import { composeFeltPrompt } from './etsy/felt/composer.ts'
import { applyRulePackAppendix } from './studios/rule-packs.ts'
import type { ChannelConfig, GeneratedImage, GenerateRequest, GenerateResult, GenerationStage, HistoryEntry, HistoryEntryInput, SubscriptionProvider } from './protocol.ts'

/** A channel with its resolved API key (the settings doc holds the key
 *  separately so redacted reads never expose it). */
export interface RuntimeChannel extends ChannelConfig {
  apiKey: string
}

/** The resolved channels view the runtime picks upstream credentials from. */
export interface ChannelsView {
  channels: RuntimeChannel[]
  defaultChannelId: string
}

export interface HistorySink {
  append(entry: HistoryEntryInput): Promise<HistoryEntry[]>
}

/** 主机级并发上限：同时覆盖单工作台最多 12 张贴纸批处理或多工作台并行出图。 */
export const IMAGE_QUEUE_CONCURRENCY = 12

export class ImageGenerationRuntime {
  readonly queue: GenerationTaskQueue

  constructor(
    private readonly resolve: () => ChannelsView,
    private readonly history: HistorySink = { append: appendHistory },
    private readonly subscriptions?: SubscriptionManager,
  ) {
    this.queue = new GenerationTaskQueue((request, signal, reportStage) => this.run(request, signal, reportStage), IMAGE_QUEUE_CONCURRENCY, request => {
      const view = this.resolve()
      const channel = view.channels.find(channel => channel.id === request.channelId) ?? view.channels.find(channel => channel.id === view.defaultChannelId) ?? view.channels[0]
      return channel ? imageGenerationBudgetMs(channel) : undefined
    })
  }

  async run(request: GenerateRequest, signal?: AbortSignal, reportStage?: (stage: GenerationStage) => void): Promise<GenerateResult> {
    reportStage?.('preparing')
    const view = this.resolve()
    const channel = view.channels.find(candidate => candidate.id === request.channelId)
      ?? view.channels.find(candidate => candidate.id === view.defaultChannelId)
      ?? view.channels[0]
    if (channel === undefined) {
      throw new ImageGenError('尚未配置任何渠道：请先打开「设置 → 生图配置」添加渠道并填写 API 地址与密钥', 'no-channels')
    }
    // 只重组 Etsy 工作流显式附带的视觉规则，普通画布、PPT 和高级工具沿用原请求。
    const rawVisualRules = request.feltContext ? composeFeltPrompt(request.feltContext, request.upstream ?? channel.models.find(model => model.alias === request.model)?.id ?? request.model, channel.auth === 'subscription' ? channel.subscription : undefined) : undefined
    const visualRules = rawVisualRules
      ? { ...rawVisualRules, prompt: applyRulePackAppendix('felt', rawVisualRules.prompt, rawVisualRules.photography.photography_preset) }
      : undefined
    if (visualRules) request = { ...request, prompt: visualRules.prompt, size: visualRules.photography.aspect_ratio }
    const generated = channel.auth === 'subscription' && channel.subscription !== undefined
      ? (reportStage?.('generating'), { images: await this.generateSubscription(channel.subscription, request, signal) })
      : await generateImage({ apiUrl: channel.apiUrl, apiKey: channel.apiKey, apiUrlFull: channel.apiUrlFull, protocol: channel.protocol, channelName: channel.name, ...channel.watermark === false ? { watermark: false } : {} } satisfies UpstreamConfig, request, { signal, onStage: reportStage })
    // 所有创作入口在返回预览、保存历史与发送会话附件前共用同一份结果。
    // 逐张运行，避免多张 4K 图的中间字节副本同时常驻。
    reportStage?.('finalizing')
    const images: GeneratedImage[] = []
    for (const image of generated.images) images.push((await prepareGeneratedImage(image)).image)
    const result: GenerateResult = { ...generated, images, ...(visualRules ? { visualRules } : {}) }
    try {
      const history = await this.history.append({
        id: randomUUID(),
        createdAt: Date.now(),
        mode: request.mode,
        model: request.model,
        prompt: request.prompt,
        size: request.size,
        quality: request.quality,
        detail: request.detail,
        n: request.n,
        images: result.images,
        ...request.refName === undefined ? {} : { refName: request.refName },
        ...request.channelId === undefined ? {} : { channelId: request.channelId },
        ...request.channel === undefined ? {} : { channel: request.channel },
        ...request.comparisonId === undefined ? {} : { comparisonId: request.comparisonId },
        ...request.comparisonModels === undefined ? {} : { comparisonModels: request.comparisonModels },
        ...request.workflow === undefined ? {} : { workflow: request.workflow },
        ...request.projectId === undefined ? {} : { projectId: request.projectId },
        ...request.projectName === undefined ? {} : { projectName: request.projectName },
        ...request.slotKey === undefined ? {} : { slotKey: request.slotKey },
        ...request.slotLabel === undefined ? {} : { slotLabel: request.slotLabel },
        ...request.canvas === undefined ? {} : { canvas: request.canvas },
      })
      return { ...result, history }
    } catch (error) {
      return { ...result, historyError: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Generate images through one logged-in subscription account. */
  private async generateSubscription(provider: SubscriptionProvider, request: GenerateRequest, signal?: AbortSignal): Promise<GeneratedImage[]> {
    if (this.subscriptions === undefined) {
      throw new ImageGenError('当前部署未挂载 DSH Credentials，订阅账号不可用', 'subscription-unavailable')
    }
    const references = subscriptionReferences(request)
    const count = Math.max(1, Math.min(4, Math.trunc(request.n) || 1))
    const batches = await Promise.all(Array.from({ length: count }, async () => await this.subscriptions!.generate({
      vendor: vendorOf(provider),
      prompt: request.prompt,
      size: request.size,
      quality: request.quality,
      ...(references.length > 0 ? { referenceImages: references } : {}),
      ...(signal === undefined ? {} : { signal }),
    })))
    return batches.flatMap(batch => batch.flatMap(row => {
      const bytes = Buffer.from(row.b64_json, 'base64')
      const mime = detectImageMime(bytes)
      if (mime === undefined) throw new ImageGenError('订阅图像返回了无法识别的图片格式', 'subscription-invalid-image')
      return [{ b64: row.b64_json, mime, ...row.revisedPrompt === undefined ? {} : { revisedPrompt: row.revisedPrompt } }]
    }))
  }
}

/** Decode the request's data-URL references into subscription wire images. */
function subscriptionReferences(request: GenerateRequest): SubscriptionReferenceImage[] {
  return [request.image, ...(request.images ?? [])]
    .filter((value): value is string => typeof value === 'string' && value !== '')
    .slice(0, 5)
    .map(value => {
      const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.*)$/su.exec(value)
      if (match === null || match[1] === undefined || match[2] === undefined) {
        throw new ImageGenError('订阅图生图收到无法解码的参考图片', 'subscription-invalid-reference')
      }
      return { data: Buffer.from(match[2], 'base64'), mediaType: match[1] }
    })
}
