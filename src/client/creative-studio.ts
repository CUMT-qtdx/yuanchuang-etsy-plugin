import type { ReorderOptions } from '../etsy/reorder/layout.ts'
import { useEffect, useRef, useState } from 'react'
import type { ChannelConfig, GenerateRequest, GenerationStage } from '../protocol.ts'
import type { CharmSettings } from '../etsy/charm/options.ts'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import type { HoopSettings } from '../etsy/hoop/options.ts'
import type { LeatherSettings } from '../etsy/leather/options.ts'
import type { GenerationMetadata } from '../metadata/generated.ts'
import { ETSY_API, type CreationGroup, type EtsyCopy, type EtsyProduct, type StageStatus } from '../etsy/types.ts'
import type { AuxiliaryWorkroomId, WorkroomId } from '../studios/registry.ts'
import { clearLocalName, readLocalNames, withLocalName, writeLocalName } from './creation-names.ts'
import { etsyCall, EtsyRouteError } from './etsy-api.ts'
import { downloadImages } from './metadata-download.ts'

export type Workroom = WorkroomId
type CreativeKind = AuxiliaryWorkroomId
interface BatchExtra {
  batchMode?: CreativeBatchMode
  suiteScenes?: string[]
  skuColors?: string[]
  compareModelA?: { channelId: string; model: string }
  compareModel?: { channelId: string; model: string }
}
interface HoopInput extends BatchExtra { settings: HoopSettings; subject?: string; craft?: string; reviseInstruction?: string }
interface CharmInput extends BatchExtra { settings: CharmSettings; subject: string; craft?: string; reviseInstruction?: string }
interface LeatherInput extends BatchExtra { settings: LeatherSettings; subject?: string; craft?: string; reviseInstruction?: string }
export interface ReorderBatchPayloadItem {
  fileName: string
  engine: 'local-grid' | 'local-rows' | 'ai'
  subject: string
  localResult?: string
  layout?: ReorderOptions
  ratio?: string
  count?: number
}
export type ReorderInput =
  | { subject: string; ratio: string; layout?: ReorderOptions; batchCount?: number }
  | { batch: ReorderBatchPayloadItem[] }
export interface ReorderSlotRegenerateInput {
  id: string
  slotIndex: number
  layout: ReorderOptions
  ratio?: string
}
export interface StudioProgressStageSlot {
  status: StageStatus
  phase?: GenerationStage
  startedAt?: number
  queuePosition?: number
}
export interface StudioProgressSnapshot {
  phase: GenerationStage
  startedAt?: number
  done: number
  total: number
  model?: string
  queuePosition?: number
  stages: StudioProgressStageSlot[]
}
export interface ReorderBatchSlotRecord {
  index: number
  imageId?: string
  fileName: string
  engine: 'local-grid' | 'local-rows' | 'ai'
  subject?: string
  layout?: ReorderOptions
  count?: number
  status: StageStatus
  phase?: GenerationStage
  startedAt?: number
  queuePosition?: number
  redownloadAvailable?: boolean
  url?: string
  model?: string
  quality?: string
  durationMs?: number
  metadata?: GenerationMetadata
  error?: string
}
export interface StudioImageSlot {
  id: string
  url?: string
  label?: string
  status: StageStatus
  redownloadAvailable?: boolean
  model?: string
  quality?: string
  durationMs?: number
  metadata?: GenerationMetadata
  error?: string
}
export interface StudioRecord {
  id: string
  title: string
  createdAt: number
  groupId?: string
  settings?: HoopSettings
  charmSettings?: CharmSettings
  leatherSettings?: LeatherSettings
  batchMode?: CreativeBatchMode
  reorderLayout?: ReorderOptions
  reorderBatch?: ReorderBatchSlotRecord[]
  subject?: string
  craft?: string
  images: Array<{ id: string; url: string; label?: string; model?: string; quality?: string; durationMs?: number; metadata?: GenerationMetadata }>
  slots: StudioImageSlot[]
  creativeCopies?: Record<string, EtsyCopy>
  pending: boolean
  queuedOnly?: boolean
  progress?: StudioProgressSnapshot
  error?: string
}
interface StudioProps<Input> {
  active: boolean
  busy: boolean
  channels?: readonly ChannelConfig[]
  currentModel?: { channelId: string; model: string }
  history: StudioRecord[]
  generate: (input: Input) => Promise<StudioRecord>
  retrySlot?: (id: string, imageId: string) => Promise<StudioRecord>
  redownloadSlot?: (id: string, imageId: string) => Promise<StudioRecord>
  generateListing?: (id: string, imageId?: string) => Promise<StudioRecord>
  download: (url: string, name: string) => Promise<void>
  downloadBatch?: (items: Array<{ url: string; name: string }>) => Promise<void>
  onSelectRecord?: (id: string) => void
  /** 右侧创作设置底部嵌入的共享模型与分辨率选择区（羊毛毡 / 绣绷 / 挂饰 / 皮革统一使用）。 */
  modelDock?: React.ReactNode
}
export type CreativeStudioProps = StudioProps<HoopInput> & { openRecord?: { id: string } }
export type CharmStudioProps = StudioProps<CharmInput> & { openRecord?: { id: string } }
export type LeatherStudioProps = StudioProps<LeatherInput> & { openRecord?: { id: string } }
export type ReorderStudioProps = StudioProps<ReorderInput> & {
  openRecord?: { id: string }
  regenerateSlot?: (input: ReorderSlotRegenerateInput) => Promise<StudioRecord>
}

export const studioAsset = (id: string, file: string): string =>
  `${ETSY_API}/image?id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}&preview=2`

const STAGE_RANK: Record<GenerationStage, number> = {
  queued: 0,
  preparing: 1,
  generating: 2,
  fetching: 3,
  finalizing: 4,
  completed: 5,
}

export function studioRecord(product: EtsyProduct): StudioRecord {
  const job = product.creative
  const ref = (index: number): string | undefined => product.referenceFiles[index] ? studioAsset(product.id, product.referenceFiles[index]) : undefined
  const errors = product.images.flatMap(item => item.generation.error ? [item.generation.error] : [])
  const pending = product.images.some(item => ['queued', 'running'].includes(item.generation.status))
  const slots: StudioImageSlot[] = product.images.map(item => {
    const file = item.files[0]
    const started = item.generation.startedAt
    const finished = item.generation.finishedAt
    const durationMs = started && finished && finished >= started ? finished - started : undefined
    return {
      id: item.id,
      url: file ? studioAsset(product.id, file) : undefined,
      label: item.slotLabel,
      status: item.generation.status,
      redownloadAvailable: item.generation.redownloadAvailable === true,
      model: item.renderSettings?.model ?? item.slotRequest?.model ?? product.request.model,
      quality: item.renderSettings?.quality ?? item.slotRequest?.quality ?? product.request.quality,
      durationMs,
      metadata: item.metadata,
      error: item.generation.error,
    }
  })
  const images = product.images.flatMap(item => {
    const started = item.generation.startedAt
    const finished = item.generation.finishedAt
    const durationMs = started && finished && finished >= started ? finished - started : undefined
    const model = item.renderSettings?.model ?? item.slotRequest?.model ?? product.request.model
    const quality = item.renderSettings?.quality ?? item.slotRequest?.quality ?? product.request.quality
    return item.files.map(file => ({
      id: item.id,
      url: studioAsset(product.id, file),
      label: item.slotLabel,
      model,
      quality,
      durationMs,
      metadata: item.metadata,
    }))
  })
  const total = Math.max(1, product.images.length)
  const done = product.images.filter(item => item.generation.status === 'completed' && item.files.length > 0).length
  const runningImages = product.images.filter(item => item.generation.status === 'running')
  const activelyExecuting = runningImages.filter(item => !(item.generation.queuePosition && item.generation.queuePosition > 0))
  const minQueuePos = product.images.reduce<number | undefined>((min, item) => {
    const pos = item.generation.queuePosition
    if (!pos || pos <= 0) return min
    return min === undefined || pos < min ? pos : min
  }, undefined)
  const queuedOnly = pending && activelyExecuting.length === 0 && (minQueuePos ?? 0) > 0
  const phase: GenerationStage = activelyExecuting.length > 0
    ? activelyExecuting.reduce<GenerationStage>((best, item) => {
      const cur = item.generation.phase ?? 'generating'
      return STAGE_RANK[cur] > STAGE_RANK[best] ? cur : best
    }, 'queued')
    : pending
      ? 'queued'
      : done >= total ? 'completed' : 'queued'
  const startedAt = product.images.reduce<number | undefined>((earliest, item) => {
    const t = item.generation.startedAt
    if (!t) return earliest
    return earliest === undefined || t < earliest ? t : earliest
  }, undefined) ?? product.createdAt
  const stages: StudioProgressStageSlot[] = product.images.map(item => ({
    status: item.generation.status,
    phase: item.generation.phase,
    startedAt: item.generation.startedAt,
    queuePosition: item.generation.queuePosition,
  }))
  const reorderBatch: ReorderBatchSlotRecord[] | undefined = job?.kind === 'reorder' && job.batch?.length
    ? job.batch.map((slot, i) => {
      const img = product.images[i]
      const file = img?.files[0]
      const started = img?.generation.startedAt
      const finished = img?.generation.finishedAt
      const durationMs = started && finished && finished >= started ? finished - started : undefined
      return {
        index: i,
        imageId: img?.id,
        fileName: slot.fileName,
        engine: slot.engine,
        subject: ref(i),
        layout: slot.layout,
        count: slot.count,
        status: img?.generation.status ?? 'failed',
        phase: img?.generation.phase,
        startedAt: img?.generation.startedAt,
        queuePosition: img?.generation.queuePosition,
        redownloadAvailable: img?.generation.redownloadAvailable === true,
        url: file ? studioAsset(product.id, file) : undefined,
        model: slot.engine === 'ai' ? (img?.renderSettings?.model ?? img?.slotRequest?.model ?? product.request.model) : undefined,
        quality: slot.engine === 'ai' ? (img?.renderSettings?.quality ?? img?.slotRequest?.quality ?? product.request.quality) : undefined,
        durationMs: slot.engine === 'ai' ? durationMs : undefined,
        metadata: img?.metadata,
        error: img?.generation.error,
      }
    })
    : undefined
  return {
    id: product.id, title: product.displayName?.trim() || product.facts.name, createdAt: product.createdAt,
    groupId: product.groupId,
    settings: job?.kind === 'hoop' ? job.settings : undefined,
    charmSettings: job?.kind === 'charm' ? job.settings : undefined,
    leatherSettings: job?.kind === 'leather' ? job.settings : undefined,
    batchMode: job && job.kind !== 'reorder' ? job.batchMode : undefined,
    reorderLayout: job?.kind === 'reorder' ? job.layout : undefined,
    reorderBatch,
    subject: job?.kind === 'reorder' || (job?.kind === 'leather' ? job.hasBase : job?.hasSubject) ? ref(0) : undefined,
    craft: job?.kind === 'hoop' && job.hasCraft
      ? ref(job.hasSubject ? 1 : 0)
      : job?.kind === 'charm' && job.hasDetail
        ? ref(1)
        : job?.kind === 'leather' && job.hasPattern
          ? ref(job.hasBase ? 1 : 0)
          : undefined,
    images, slots, creativeCopies: product.creativeCopies, pending, queuedOnly,
    progress: { phase, startedAt, done, total, model: product.request.model, queuePosition: minQueuePos, stages },
    error: [...new Set([...errors, ...product.errors])].join(' · ') || (product.cancelled ? '任务已停止' : undefined),
  }
}

const download = (url: string, name: string): Promise<void> => downloadImages([{ url, name }])
const downloadBatch = (items: Array<{ url: string; name: string }>): Promise<void> => downloadImages(items)

type CreativeInput<K extends CreativeKind> =
  K extends 'hoop' ? HoopInput
    : K extends 'charm' ? CharmInput
      : K extends 'leather' ? LeatherInput
        : ReorderInput

/**
 * 只有提交动作会创建任务。重开页面、切换工作台、短时断线只回读档案。
 * 支持同工作台多任务并发：提交建档成功后立即解锁，允许用户在等待时随时新建下一单并行生图。
 */
export function useCreativeStudio<K extends CreativeKind>(
  kind: K,
  active: boolean,
  request: GenerateRequest,
  blocked: boolean,
  issue: string,
  onCreated?: (id: string) => void,
) {
  const [history, setHistory] = useState<StudioRecord[]>([])
  const [groups, setGroups] = useState<CreationGroup[]>([])
  const [nameNotice, setNameNotice] = useState('')
  const [submitting, setSubmitting] = useState(false), [warning, setWarning] = useState('')
  const submittingLock = useRef(false), mounted = useRef(true), epoch = useRef(0), namesSynced = useRef(false)
  const onCreatedRef = useRef(onCreated); onCreatedRef.current = onCreated
  const hasPending = history.some(item => item.pending)

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  const accept = (record: StudioRecord): void => {
    epoch.current++
    if (mounted.current) setHistory(list => [record, ...list.filter(item => item.id !== record.id)])
  }

  // 只要当前页激活或本工作台仍有后台并发任务在跑，就持续温和同步最新状态与排队进度。
  useEffect(() => {
    if (!active && !hasPending) return
    let stopped = false, timer: ReturnType<typeof setTimeout>
    const sync = async (): Promise<void> => {
      const before = epoch.current
      try {
        const localNames = readLocalNames()
        const [rawList, rawGroups] = await Promise.all([
          etsyCall<EtsyProduct[]>('creative-list', { kind }),
          active ? etsyCall<CreationGroup[]>('groups', { scope: kind }).catch(() => undefined) : Promise.resolve(undefined),
        ])
        if (stopped) return
        if (before !== epoch.current) {
          // 同步途中刚刚提交了新任务或做了改名/删改，稍后重拉一次避免旧快照覆盖新状态。
          timer = setTimeout(sync, 350)
          return
        }
        const next = rawList.map(item => studioRecord(withLocalName(item, localNames)))
        setHistory(next); setWarning('')
        if (Array.isArray(rawGroups)) setGroups(rawGroups)
        if (!namesSynced.current) {
          namesSynced.current = true
          if (Object.keys(localNames).length) void (async () => {
            for (const [projectId, name] of Object.entries(localNames)) {
              if (!rawList.some(item => item.id === projectId)) continue
              try { await etsyCall('rename', { id: projectId, name }); clearLocalName(projectId); setNameNotice('') }
              catch { /* 旧路由仍未重启，继续保留本机名称 */ }
            }
          })()
        }
        if (next.some(item => item.pending)) {
          timer = setTimeout(sync, active ? 750 : 2000)
        }
      } catch (error) {
        if (!stopped) {
          setWarning(error instanceof Error ? error.message : '历史记录读取失败')
          timer = setTimeout(sync, 5000)
        }
      }
    }
    void sync()
    return () => { stopped = true; clearTimeout(timer) }
  }, [active, hasPending, kind])

  const generate = async (input: CreativeInput<K>): Promise<StudioRecord> => {
    if (blocked) throw new Error('模型设置正在保存，请稍候')
    if (issue) throw new Error(issue)
    if (submittingLock.current) throw new Error('正在提交上一项请求，请稍候片刻')
    submittingLock.current = true; setSubmitting(true); setWarning('')
    try {
      const key = crypto.randomUUID()
      let product: EtsyProduct
      try {
        product = await etsyCall<EtsyProduct>('creative-start', { ...input, kind, requestKey: key, generation: request })
      } catch (error) {
        // 提交响应中断时，按同一请求编号查询，绝不重发付费请求。
        if (!(error instanceof TypeError)) throw error
        const saved = (await etsyCall<EtsyProduct[]>('creative-list', { kind }).catch(() => [])).find(item => item.requestKey === kind + '-' + key)
        if (!saved) throw new Error('提交结果尚未确认，请先查看历史记录，避免重复扣费。')
        product = saved
      }
      const record = studioRecord(withLocalName(product))
      accept(record)
      onCreatedRef.current?.(record.id)
      // 建档成功即返回：后台统一轮询驱动实时进度，允许用户在等待时立即新建下一单并发生成。
      return record
    } finally {
      submittingLock.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  const regenerateSlot = async (input: ReorderSlotRegenerateInput): Promise<StudioRecord> => {
    if (blocked) throw new Error('模型设置正在保存，请稍候')
    if (issue) throw new Error(issue)
    if (submittingLock.current) throw new Error('正在提交上一项请求，请稍候片刻')
    submittingLock.current = true; setSubmitting(true); setWarning('')
    try {
      const product = await etsyCall<EtsyProduct>('creative-reorder-slot', { ...input, generation: request })
      const record = studioRecord(withLocalName(product))
      accept(record)
      return record
    } finally {
      submittingLock.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  const retrySlot = async (id: string, imageId: string): Promise<StudioRecord> => {
    const product = await etsyCall<EtsyProduct>('creative-retry-slot', { id, imageId })
    const record = studioRecord(withLocalName(product))
    accept(record)
    return record
  }

  const redownloadSlot = async (id: string, imageId: string): Promise<StudioRecord> => {
    const product = await etsyCall<EtsyProduct>('redownload', { id, imageId })
    const record = studioRecord(withLocalName(product))
    accept(record)
    return record
  }

  const generateListing = async (id: string, imageId?: string): Promise<StudioRecord> => {
    const product = await etsyCall<EtsyProduct>('creative-listing', { id, ...(imageId ? { imageId } : {}) })
    const record = studioRecord(withLocalName(product))
    accept(record)
    return record
  }

  const change = async (action: 'cancel' | 'delete', id: string): Promise<void> => {
    if (!history.some(item => item.id === id)) return
    if (action === 'cancel') { accept(studioRecord(withLocalName(await etsyCall<EtsyProduct>('cancel', { id })))); return }
    await etsyCall('delete', { id })
    clearLocalName(id)
    epoch.current++
    setHistory(list => list.filter(item => item.id !== id))
  }
  const rename = async (id: string, name: string): Promise<void> => {
    try {
      const next = await etsyCall<EtsyProduct>('rename', { id, name })
      clearLocalName(id)
      accept(studioRecord(next))
      setNameNotice('')
    } catch (caught) {
      if (!(caught instanceof EtsyRouteError)) throw caught
      writeLocalName(id, name)
      epoch.current++
      setHistory(list => list.map(item => item.id === id ? { ...item, title: name } : item))
      setNameNotice('名称已在本机生效；完全重启宿主后会自动同步到创作档案。')
    }
  }
  const createGroup = async (name: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('create-group', { name, scope: kind })
    setGroups(next)
    return next
  }
  const renameGroup = async (groupId: string, name: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('rename-group', { groupId, name, scope: kind })
    setGroups(next)
    return next
  }
  const deleteGroup = async (groupId: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('delete-group', { groupId, scope: kind })
    setGroups(next)
    epoch.current++
    setHistory(list => list.map(item => item.groupId === groupId ? { ...item, groupId: undefined } : item))
    return next
  }
  const moveGroup = async (id: string, groupId: string): Promise<void> => {
    const next = await etsyCall<EtsyProduct>('move-group', { id, groupId })
    accept(studioRecord(withLocalName(next)))
  }
  return {
    active, change, rename, groups, nameNotice, createGroup, renameGroup, deleteGroup, moveGroup,
    busy: blocked || submitting,
    runningCount: history.filter(item => item.pending).length,
    history, download, downloadBatch, generate, retrySlot, redownloadSlot, generateListing, regenerateSlot, warning,
  }
}
