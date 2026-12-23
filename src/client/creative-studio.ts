import type { ReorderOptions } from '../etsy/reorder/layout.ts'
import { useEffect, useRef, useState } from 'react'
import type { GenerateRequest, GenerationStage } from '../protocol.ts'
import type { CharmSettings } from '../etsy/charm/options.ts'
import type { HoopSettings } from '../etsy/hoop/options.ts'
import type { GenerationMetadata } from '../metadata/generated.ts'
import { ETSY_API, type CreationGroup, type EtsyProduct, type StageStatus } from '../etsy/types.ts'
import type { AuxiliaryWorkroomId, WorkroomId } from '../studios/registry.ts'
import { clearLocalName, readLocalNames, withLocalName, writeLocalName } from './creation-names.ts'
import { etsyCall, EtsyRouteError } from './etsy-api.ts'
import { downloadImages } from './metadata-download.ts'

export type Workroom = WorkroomId
type CreativeKind = AuxiliaryWorkroomId
interface HoopInput { settings: HoopSettings; subject?: string; craft?: string; reviseInstruction?: string }
interface CharmInput { settings: CharmSettings; subject: string; craft?: string; reviseInstruction?: string }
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
}
export interface StudioProgressSnapshot {
  phase: GenerationStage
  startedAt?: number
  done: number
  total: number
  model?: string
  stages: StudioProgressStageSlot[]
}
export interface ReorderBatchSlotRecord {
  index: number
  fileName: string
  engine: 'local-grid' | 'local-rows' | 'ai'
  subject?: string
  layout?: ReorderOptions
  count?: number
  status: StageStatus
  phase?: GenerationStage
  startedAt?: number
  url?: string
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
  reorderLayout?: ReorderOptions
  reorderBatch?: ReorderBatchSlotRecord[]
  subject?: string
  craft?: string
  images: Array<{ url: string; metadata?: GenerationMetadata }>
  pending: boolean
  progress?: StudioProgressSnapshot
  error?: string
}
interface StudioProps<Input> {
  active: boolean
  busy: boolean
  history: StudioRecord[]
  generate: (input: Input) => Promise<StudioRecord>
  download: (url: string, name: string) => Promise<void>
  downloadBatch?: (items: Array<{ url: string; name: string }>) => Promise<void>
  onSelectRecord?: (id: string) => void
}
export type CreativeStudioProps = StudioProps<HoopInput> & { openRecord?: { id: string } }
export type CharmStudioProps = StudioProps<CharmInput> & { openRecord?: { id: string } }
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
  const images = product.images.flatMap(item => item.files.map(file => ({ url: studioAsset(product.id, file), metadata: item.metadata })))
  const total = Math.max(1, product.images.length)
  const done = product.images.filter(item => item.generation.status === 'completed' && item.files.length > 0).length
  const runningImages = product.images.filter(item => item.generation.status === 'running')
  const phase: GenerationStage = runningImages.length > 0
    ? runningImages.reduce<GenerationStage>((best, item) => {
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
  }))
  const reorderBatch: ReorderBatchSlotRecord[] | undefined = job?.kind === 'reorder' && job.batch?.length
    ? job.batch.map((slot, i) => {
      const img = product.images[i]
      const file = img?.files[0]
      return {
        index: i,
        fileName: slot.fileName,
        engine: slot.engine,
        subject: ref(i),
        layout: slot.layout,
        count: slot.count,
        status: img?.generation.status ?? 'failed',
        phase: img?.generation.phase,
        startedAt: img?.generation.startedAt,
        url: file ? studioAsset(product.id, file) : undefined,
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
    reorderLayout: job?.kind === 'reorder' ? job.layout : undefined,
    reorderBatch,
    subject: job?.kind === 'reorder' || job?.hasSubject ? ref(0) : undefined,
    craft: job?.kind === 'hoop' && job.hasCraft
      ? ref(job.hasSubject ? 1 : 0)
      : job?.kind === 'charm' && job.hasDetail
        ? ref(1)
        : undefined,
    images, pending,
    progress: { phase, startedAt, done, total, model: product.request.model, stages },
    error: [...new Set([...errors, ...product.errors])].join(' · ') || (product.cancelled ? '任务已停止' : undefined),
  }
}

const download = (url: string, name: string): Promise<void> => downloadImages([{ url, name }])
const downloadBatch = (items: Array<{ url: string; name: string }>): Promise<void> => downloadImages(items)
const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

type CreativeInput<K extends CreativeKind> = K extends 'hoop' ? HoopInput : K extends 'charm' ? CharmInput : ReorderInput

/** 只有提交动作会创建任务。重开页面、切换工作台、短时断线只回读档案。 */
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
  const locked = useRef(false), mounted = useRef(true), epoch = useRef(0), namesSynced = useRef(false)
  const onCreatedRef = useRef(onCreated); onCreatedRef.current = onCreated
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const accept = (record: StudioRecord): void => {
    epoch.current++
    if (mounted.current) setHistory(list => [record, ...list.filter(item => item.id !== record.id)])
  }
  useEffect(() => {
    if (!active || submitting) return
    let stopped = false, timer: ReturnType<typeof setTimeout>
    const sync = async (): Promise<void> => {
      const before = epoch.current
      try {
        const localNames = readLocalNames()
        const [rawList, rawGroups] = await Promise.all([
          etsyCall<EtsyProduct[]>('creative-list', { kind }),
          etsyCall<CreationGroup[]>('groups', { scope: kind }).catch(() => undefined),
        ])
        if (stopped || before !== epoch.current || locked.current) return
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
        if (next.some(item => item.pending)) timer = setTimeout(sync, 1500)
      } catch (error) {
        if (!stopped) { setWarning(error instanceof Error ? error.message : '历史记录读取失败'); timer = setTimeout(sync, 5000) }
      }
    }
    void sync()
    return () => { stopped = true; clearTimeout(timer) }
  }, [active, submitting, kind])

  const pollUntilSettled = async (product: EtsyProduct, notifyCreated: boolean): Promise<StudioRecord> => {
    let record = studioRecord(withLocalName(product)), failures = 0
    accept(record)
    if (notifyCreated) onCreatedRef.current?.(record.id)
    while (record.pending && mounted.current) {
      await delay(750)
      if (!mounted.current) break
      try {
        record = studioRecord(withLocalName(await etsyCall<EtsyProduct>('get', { id: product.id })))
        failures = 0; accept(record)
      } catch {
        if (++failures >= 4) throw new Error('暂时无法读取任务进度。恢复连接后请查看历史，已提交的任务不会重发。')
      }
    }
    return record
  }

  const generate = async (input: CreativeInput<K>): Promise<StudioRecord> => {
    if (blocked) throw new Error('模型设置正在保存，请稍候')
    if (issue) throw new Error(issue)
    if (locked.current || history.some(item => item.pending)) throw new Error('当前工作台还有一项任务进行中')
    locked.current = true; setSubmitting(true); setWarning('')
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
      const record = await pollUntilSettled(product, true)
      if (!record.images.length && !record.reorderBatch?.length) throw new Error(record.error || '暂未收到成品，请查看历史记录')
      return record
    } finally {
      locked.current = false
      if (mounted.current) setSubmitting(false)
    }
  }

  const regenerateSlot = async (input: ReorderSlotRegenerateInput): Promise<StudioRecord> => {
    if (blocked) throw new Error('模型设置正在保存，请稍候')
    if (issue) throw new Error(issue)
    if (locked.current || history.some(item => item.pending)) throw new Error('当前工作台还有一项任务进行中')
    locked.current = true; setSubmitting(true); setWarning('')
    try {
      const product = await etsyCall<EtsyProduct>('creative-reorder-slot', { ...input, generation: request })
      const record = await pollUntilSettled(product, false)
      return record
    } finally {
      locked.current = false
      if (mounted.current) setSubmitting(false)
    }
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
    busy: blocked || submitting || history.some(item => item.pending),
    history, download, downloadBatch, generate, regenerateSlot, warning,
  }
}
