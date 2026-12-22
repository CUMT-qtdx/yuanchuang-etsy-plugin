import type { ReorderOptions } from '../etsy/reorder/layout.ts'
import { useEffect, useRef, useState } from 'react'
import type { GenerateRequest } from '../protocol.ts'
import type { HoopSettings } from '../etsy/hoop/options.ts'
import type { GenerationMetadata } from '../metadata/generated.ts'
import { ETSY_API, type EtsyProduct } from '../etsy/types.ts'
import { etsyCall } from './etsy-api.ts'
import { downloadImages } from './metadata-download.ts'

export type Workroom = 'felt' | 'hoop' | 'reorder'
type CreativeKind = Exclude<Workroom, 'felt'>
interface HoopInput { settings: HoopSettings; subject?: string; craft?: string; reviseInstruction?: string }
interface ReorderInput { subject: string; ratio: string; layout?: ReorderOptions; batchCount?: number }
export interface StudioRecord {
  id: string
  title: string
  createdAt: number
  settings?: HoopSettings
  subject?: string
  craft?: string
  images: Array<{ url: string; metadata?: GenerationMetadata }>
  pending: boolean
  error?: string
}
interface StudioProps<Input> {
  active: boolean
  busy: boolean
  history: StudioRecord[]
  generate: (input: Input) => Promise<StudioRecord>
  download: (url: string, name: string) => Promise<void>
  downloadBatch?: (items: Array<{ url: string; name: string }>) => Promise<void>
}
export type CreativeStudioProps = StudioProps<HoopInput> & { openRecord?: { id: string } }
export type ReorderStudioProps = StudioProps<ReorderInput> & { openRecord?: { id: string } }

export const studioAsset = (id: string, file: string): string =>
  `${ETSY_API}/image?id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}&preview=2`

export function studioRecord(product: EtsyProduct): StudioRecord {
  const job = product.creative
  const ref = (index: number): string | undefined => product.referenceFiles[index] ? studioAsset(product.id, product.referenceFiles[index]) : undefined
  const errors = product.images.flatMap(item => item.generation.error ? [item.generation.error] : [])
  const pending = product.images.some(item => ['queued', 'running'].includes(item.generation.status))
  const images = product.images.flatMap(item => item.files.map(file => ({ url: studioAsset(product.id, file), metadata: item.metadata })))
  return {
    id: product.id, title: product.displayName || product.facts.name, createdAt: product.createdAt,
    settings: job?.kind === 'hoop' ? job.settings : undefined,
    subject: job?.kind === 'reorder' || job?.hasSubject ? ref(0) : undefined,
    craft: job?.kind === 'hoop' && job.hasCraft ? ref(job.hasSubject ? 1 : 0) : undefined,
    images, pending, error: [...new Set([...errors, ...product.errors])].join(' · ') || (product.cancelled ? '任务已停止' : undefined),
  }
}

const download = (url: string, name: string): Promise<void> => downloadImages([{ url, name }])
const downloadBatch = (items: Array<{ url: string; name: string }>): Promise<void> => downloadImages(items)
const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

/** 只有提交动作会创建任务。重开页面、切换工作台、短时断线只回读档案。 */
export function useCreativeStudio<K extends CreativeKind>(kind: K, active: boolean, request: GenerateRequest, blocked: boolean, issue: string) {
  const [history, setHistory] = useState<StudioRecord[]>([])
  const [submitting, setSubmitting] = useState(false), [warning, setWarning] = useState('')
  const locked = useRef(false), mounted = useRef(true), epoch = useRef(0)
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
        const list = await etsyCall<EtsyProduct[]>('creative-list', { kind })
        if (stopped || before !== epoch.current || locked.current) return
        const next = list.map(studioRecord)
        setHistory(next); setWarning('')
        if (next.some(item => item.pending)) timer = setTimeout(sync, 1500)
      } catch (error) {
        if (!stopped) { setWarning(error instanceof Error ? error.message : '历史记录读取失败'); timer = setTimeout(sync, 5000) }
      }
    }
    void sync()
    return () => { stopped = true; clearTimeout(timer) }
  }, [active, submitting, kind])
  const generate = async (input: K extends 'hoop' ? HoopInput : ReorderInput): Promise<StudioRecord> => {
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
      let record = studioRecord(product), failures = 0
      accept(record)
      while (record.pending && mounted.current) {
        await delay(1200)
        if (!mounted.current) break
        try {
          record = studioRecord(await etsyCall<EtsyProduct>('get', { id: product.id }))
          failures = 0; accept(record)
        } catch {
          if (++failures >= 4) throw new Error('暂时无法读取任务进度。恢复连接后请查看历史，已提交的任务不会重发。')
        }
      }
      if (!record.images.length) throw new Error(record.error || '暂未收到成品，请查看历史记录')
      return record
    } finally {
      locked.current = false
      if (mounted.current) setSubmitting(false)
    }
  }
  const change = async (action: 'cancel' | 'delete', id: string): Promise<void> => {
    if (!history.some(item => item.id === id)) return
    if (action === 'cancel') { accept(studioRecord(await etsyCall<EtsyProduct>('cancel', { id }))); return }
    await etsyCall('delete', { id })
    epoch.current++
    setHistory(list => list.filter(item => item.id !== id))
  }
  return { active, change, busy: blocked || submitting || history.some(item => item.pending), history, download, downloadBatch, generate, warning }
}
