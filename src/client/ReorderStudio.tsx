import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, Check, Copy, Download, Expand, Grid2X2, ImagePlus, Layers,
  LoaderCircle, Plus, RotateCcw, Shuffle, SlidersHorizontal, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import { detectGrid, evenCuts, gridCount, MAX_DIVISIONS, type Grid, type Tile } from '../etsy/reorder/grid.ts'
import { detectStack, isCover, layoutLabels, pickCreativeShape, type CoverShape, type ReorderOptions, type StickerLayout } from '../etsy/reorder/layout.ts'
import { wantsNonSquareShape } from '../etsy/reorder/prompt.ts'
import {
  exampleFile, exampleUrl, openSheet, readSubject, sortRowSheet, sortSheet,
  type ReorderSheet,
} from '../etsy/reorder/sheet.ts'
import type { GenerationMetadata } from '../metadata/generated.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import type { GenerationStage } from '../protocol.ts'
import type { ReorderBatchPayloadItem, ReorderBatchSlotRecord, ReorderStudioProps, StudioRecord } from './creative-studio.ts'
import { CreationImageViewer, type CreationPreviewImage } from './CreationImageViewer.tsx'
import { StudioProgressBar, StudioTileProgress, stageToProgressPhase, type StudioProgressSlot } from './StudioProgressBar.tsx'
import { copyImageUrl } from './image-clipboard.ts'
import css from './reorder-studio.module.css'

type Axis = keyof Grid
type EngineMode = 'local-grid' | 'local-rows' | 'ai'
type Preview = { images: CreationPreviewImage[]; index: number }

interface BatchResult {
  url: string
  engine: EngineMode
  recordId?: string
  layout?: StickerLayout
  customLayout?: boolean
  count?: number
  tiles?: Tile[]
  order?: number[]
  model?: string
  quality?: string
  durationMs?: number
  metadata?: GenerationMetadata
  blobUrl?: boolean
}

interface BatchItem {
  id: string
  recordId?: string
  imageId?: string
  slotIndex?: number
  sheet: ReorderSheet
  mode: EngineMode
  grid: Grid
  editingGrid: boolean
  status: 'idle' | 'running' | 'done' | 'error'
  activeLayout?: CoverShape
  livePhase?: GenerationStage
  liveStartedAt?: number
  liveQueuePosition?: number
  redownloadAvailable?: boolean
  usedLayouts: CoverShape[]
  result?: BatchResult
  variants?: BatchResult[]
  variantIndex?: number
  runNonce?: number
  error?: string
  compareOriginal: boolean
}

const MAX_BATCH = 12
const makeId = (): string => typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
const exampleBefore = exampleUrl(), exampleAfter = exampleUrl(true)
const message = (error: unknown): string => error instanceof Error ? error.message : '图片处理失败，请重试。'
const titleOf = (file: File): string => file.name.replace(/\.[^.]+$/, '').slice(0, 80) || '贴纸图'

function releaseResult(result?: BatchResult): void {
  if (result?.blobUrl) URL.revokeObjectURL(result.url)
}

function releaseItem(item: BatchItem): void {
  if (item.sheet.url.startsWith('blob:')) URL.revokeObjectURL(item.sheet.url)
  releaseResult(item.result)
}

function buildRecordResults(record: StudioRecord): BatchResult[] {
  const layout = record.reorderLayout?.layout
  const customLayout = layout === 'auto' && !!record.reorderLayout?.notes
  return record.images.map(image => ({
    url: image.url,
    engine: 'ai',
    recordId: record.id,
    layout,
    customLayout,
    model: image.model,
    quality: image.quality,
    durationMs: image.durationMs,
    metadata: image.metadata,
    blobUrl: false,
  }))
}

function slotToResult(recordId: string, slot: ReorderBatchSlotRecord): BatchResult | undefined {
  if (!slot.url) return undefined
  if (slot.engine === 'ai') {
    const layout = slot.layout?.layout
    return {
      url: slot.url,
      engine: 'ai',
      recordId,
      layout,
      customLayout: layout === 'auto' && !!slot.layout?.notes,
      model: slot.model,
      quality: slot.quality,
      durationMs: slot.durationMs,
      metadata: slot.metadata,
      blobUrl: false,
    }
  }
  return {
    url: slot.url,
    engine: slot.engine,
    recordId,
    count: slot.count,
    metadata: slot.metadata,
    blobUrl: false,
  }
}

async function urlToDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:image/')) return url
  const response = await fetch(url)
  if (!response.ok) throw new Error('图片读取失败，请重试。')
  const blob = await response.blob()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reader.onabort = () => reject(new Error('图片编码失败，请重试。'))
    reader.readAsDataURL(blob)
  })
}

async function fileFromRecordUrl(url: string, fallbackName: string): Promise<File> {
  const cleaned = fallbackName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 80) || '贴纸原图'
  let blob: Blob
  if (url.startsWith('data:image/')) {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(url)
    if (!match) throw new Error('历史原图格式无效')
    const binary = atob(match[2])
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    blob = new Blob([bytes], { type: match[1] })
  } else {
    const source = new URL(url, window.location.href)
    if (source.origin !== window.location.origin) throw new Error('无法读取跨站参考图')
    const response = await fetch(source)
    if (!response.ok) throw new Error('历史原图暂时无法读取')
    blob = await response.blob()
  }
  const mime = /^image\/(?:png|jpeg|webp)$/i.test(blob.type) ? blob.type : 'image/png'
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'
  const hasExt = /\.(png|jpe?g|webp)$/i.test(cleaned)
  return new File([blob], hasExt ? cleaned : `${cleaned}.${ext}`, { type: mime })
}

function Divider(props: {
  axis: Axis; index: number; grid: Grid; pixels: number; disabled: boolean
  move: (grid: Grid) => void
}): React.JSX.Element {
  const { axis, index, grid, pixels, disabled, move } = props
  const vertical = axis === 'x', cuts = grid[axis]
  const position = cuts[index]
  const low = Math.round((cuts[index - 1] ?? 0) * pixels) + 1
  const high = Math.round((cuts[index + 1] ?? 1) * pixels) - 1
  const commit = (newPosition: number): void => {
    if (disabled || low > high) return
    const value = Math.max(low, Math.min(high, Math.round(newPosition))) / pixels
    if (value === position) return
    move({ ...grid, [axis]: cuts.map((item, i) => i === index ? value : item) })
  }
  return <button type="button" role="slider" className={css.divider} data-axis={axis} disabled={disabled}
    aria-label={`第 ${index + 1} 条${vertical ? '竖' : '横'}分格线`} aria-orientation={vertical ? 'horizontal' : 'vertical'}
    aria-valuemin={low} aria-valuemax={high} aria-valuenow={Math.round(position * pixels)}
    style={vertical ? { left: position * 100 + '%' } : { top: position * 100 + '%' }}
    onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId) }}
    onPointerMove={event => {
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
      const box = event.currentTarget.parentElement!.getBoundingClientRect()
      commit(pixels * (vertical ? (event.clientX - box.left) / box.width : (event.clientY - box.top) / box.height))
    }}
    onKeyDown={event => {
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0
      if (!direction) return
      event.preventDefault()
      commit(position * pixels + direction * (event.shiftKey ? 10 : 1))
    }} />
}

function modeBadge(item: BatchItem): string {
  if (item.mode === 'local-grid') {
    const r = item.grid.y.length + 1, c = item.grid.x.length + 1
    return `整齐网格 ${r}×${c} · 本机免费`
  }
  if (item.mode === 'local-rows') {
    const count = item.result?.count ?? item.sheet.rowSheet.slots.length
    return `整齐平铺 ${count} 张 · 本机免费`
  }
  return '错综叠放 · AI 重排'
}

export function ReorderStudio(props: ReorderStudioProps): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLElement>(null)
  const itemsRef = useRef<BatchItem[]>([])
  const operation = useRef(0)
  const batchOp = useRef(0)
  const filesOp = useRef(0)
  const submittingIds = useRef(new Set<string>())
  const touched = useRef(false)
  const opened = useRef<{ id: string }>()
  const latest = props.history[0]

  const [items, setItems] = useState<BatchItem[]>([])
  const [batchRecordId, setBatchRecordId] = useState('')
  const [batchRunNonce, setBatchRunNonce] = useState(0)
  const [notes, setNotes] = useState('')
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [batchRunning, setBatchRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState('')
  const [error, setError] = useState('')
  const [drop, setDrop] = useState(false)
  const [preview, setPreview] = useState<Preview>()

  itemsRef.current = items

  useEffect(() => () => {
    operation.current++
    batchOp.current++
    filesOp.current++
    submittingIds.current.clear()
    for (const item of itemsRef.current) releaseItem(item)
  }, [])
  useEffect(() => { if (!props.active) { setPreview(undefined); setDrop(false) } }, [props.active])

  // 首次进入有历史记录的工作台时，自动恢复最新一条排版记录，与羊毛毡/绣绷/挂饰体验一致。
  useEffect(() => {
    if (props.active && !props.openRecord && latest && !touched.current && !itemsRef.current.length) {
      void openHistory(latest)
    }
  }, [props.active, props.openRecord, latest])

  // 响应最左栏点击历史标题（直接恢复整组双栏工作台）与「+ 新创作」重置。
  // 允许在任务后台运行时随时点击「+ 新创作」创建并发新批次或切换浏览历史记录。
  useEffect(() => {
    const command = props.openRecord
    if (!props.active || loadingFiles || !command || opened.current === command) return
    if (command.id && !props.history.some(item => item.id === command.id)) return
    opened.current = command
    if (command.id) {
      const target = props.history.find(entry => entry.id === command.id)
      if (target) void openHistory(target)
    } else {
      reset()
    }
  }, [props.active, props.openRecord, props.history, loadingFiles])

  // 只同步当前页面已关联记录的槽位实时进度：
  // 既支持整批归档（batchRecordId），也支持未归档多图队列中单张「仅重排此张」（各自的 item.recordId）。
  const liveHistoryRecord = batchRecordId
    ? props.history.find(item => item.id === batchRecordId)
    : undefined

  useEffect(() => {
    if (batchRunning || !itemsRef.current.length) return
    const historyById = new Map(props.history.map(entry => [entry.id, entry]))
    setItems(list => {
      let changed = false
      const next = list.map((item, idx) => {
        if (submittingIds.current.has(item.id)) return item
        const targetRecordId = item.recordId || batchRecordId
        if (!targetRecordId) return item
        const rec = historyById.get(targetRecordId)
        if (!rec) return item

        const slots = rec.reorderBatch
        if (slots && slots.length > 0) {
          let resolvedSlotIndex: number | undefined
          if (batchRecordId && rec.id === batchRecordId && slots.length === list.length) {
            resolvedSlotIndex = idx
          } else if (item.slotIndex !== undefined && item.slotIndex >= 0 && item.slotIndex < slots.length) {
            resolvedSlotIndex = item.slotIndex
          } else if (item.imageId) {
            const matchedIdx = slots.findIndex(s => s.imageId === item.imageId)
            if (matchedIdx >= 0) resolvedSlotIndex = matchedIdx
          }
          if (resolvedSlotIndex === undefined && slots.length === 1) {
            resolvedSlotIndex = 0
          }
          if (resolvedSlotIndex === undefined) return item

          const slot = slots[resolvedSlotIndex]
          if (!slot || slot.engine !== 'ai') return item
          if (item.status !== 'running' && item.recordId !== rec.id) return item

          if (slot.status === 'completed' && slot.url) {
            if (item.status === 'done' && item.result?.url === slot.url) return item
            changed = true
            releaseResult(item.result)
            const layout = slot.layout?.layout
            const used = layout && isCover(layout) && layout !== 'auto' && !item.usedLayouts.includes(layout)
              ? [...item.usedLayouts.slice(-9), layout]
              : item.usedLayouts
            return {
              ...item,
              recordId: rec.id,
              imageId: slot.imageId ?? item.imageId,
              slotIndex: resolvedSlotIndex,
              status: 'done' as const,
              activeLayout: undefined,
              livePhase: 'completed' as const,
              liveQueuePosition: undefined,
              redownloadAvailable: false,
              usedLayouts: used,
              result: slotToResult(rec.id, slot),
              variants: undefined,
              variantIndex: 0,
              error: undefined,
            }
          }
          if (slot.status === 'failed' || slot.status === 'cancelled' || slot.status === 'unknown') {
            const nextErr = slot.error || '这张图片重排未成功'
            const nextRedownload = slot.redownloadAvailable === true
            if (
              item.status === 'error'
              && item.error === nextErr
              && Boolean(item.redownloadAvailable) === nextRedownload
              && item.imageId === (slot.imageId ?? item.imageId)
              && item.slotIndex === resolvedSlotIndex
            ) return item
            changed = true
            return {
              ...item,
              recordId: rec.id,
              imageId: slot.imageId ?? item.imageId,
              slotIndex: resolvedSlotIndex,
              status: 'error' as const,
              activeLayout: undefined,
              liveQueuePosition: undefined,
              redownloadAvailable: nextRedownload,
              error: nextErr,
            }
          }
          if (slot.status === 'queued' || slot.status === 'running') {
            const nextPhase: GenerationStage = slot.phase ?? (slot.status === 'queued' ? 'queued' : 'generating')
            const nextQueuePos = slot.queuePosition
            if (
              item.status === 'running'
              && item.livePhase === nextPhase
              && item.liveStartedAt === slot.startedAt
              && item.liveQueuePosition === nextQueuePos
              && item.recordId === rec.id
              && item.imageId === (slot.imageId ?? item.imageId)
              && item.slotIndex === resolvedSlotIndex
            ) {
              return item
            }
            changed = true
            return {
              ...item,
              recordId: rec.id,
              imageId: slot.imageId ?? item.imageId,
              slotIndex: resolvedSlotIndex,
              status: 'running' as const,
              livePhase: nextPhase,
              liveStartedAt: slot.startedAt,
              liveQueuePosition: nextQueuePos,
              redownloadAvailable: false,
            }
          }
          return item
        }

        // 兼容旧版单图记录（无 reorderBatch 字段）
        if (!rec.pending && item.recordId === rec.id && item.status === 'running') {
          changed = true
          const variants = buildRecordResults(rec)
          const first = variants[0]
          return {
            ...item,
            status: first ? 'done' as const : 'error' as const,
            activeLayout: undefined,
            livePhase: first ? 'completed' as const : undefined,
            liveQueuePosition: undefined,
            result: first,
            variants: variants.length > 1 ? variants : undefined,
            variantIndex: 0,
            error: first ? undefined : (rec.error || '本次重排未生成图片，可点击重试'),
          }
        }
        return item
      })
      return changed ? next : list
    })
  }, [props.history, batchRecordId, batchRunning])

  const busy = loadingFiles || batchRunning || saving
  const anyItemRunning = items.some(item => item.status === 'running')
  const batchLocked = busy || anyItemRunning || props.busy
  const queueLocked = busy
  const aiItems = items.filter(item => item.mode === 'ai')
  const pendingAiCount = items.filter(item => item.mode === 'ai' && item.status !== 'done').length
  const localCount = items.length - aiItems.length
  const readyItems = items.filter(item => !!item.result)
  const pendingRecord = liveHistoryRecord?.pending ? liveHistoryRecord : undefined
  const runningAiItems = items.filter(item => item.mode === 'ai' && item.status === 'running')
  const aiDoneCount = aiItems.filter(item => item.status === 'done').length
  const showBatchBanner = items.length > 1 && aiItems.length > 1 && (batchRunning || runningAiItems.length > 1)
  const aiBatchStages: StudioProgressSlot[] = aiItems.map(item => {
    if (item.status === 'done') return { status: 'completed', phase: 'completed' }
    if (item.status === 'error') return { status: 'failed' }
    if (item.status === 'running') {
      return {
        status: item.livePhase === 'queued' || (item.liveQueuePosition ?? 0) > 0 ? 'queued' : 'running',
        phase: item.livePhase ?? 'generating',
        startedAt: item.liveStartedAt ?? pendingRecord?.progress?.startedAt,
        queuePosition: item.liveQueuePosition,
      }
    }
    return { status: 'queued', phase: 'queued' }
  })

  function patchItem(id: string, updater: (item: BatchItem) => BatchItem): void {
    setItems(list => list.map(item => item.id === id ? updater(item) : item))
  }

  async function openHistory(record: StudioRecord): Promise<void> {
    touched.current = true
    const token = ++operation.current
    batchOp.current++
    filesOp.current++
    submittingIds.current.clear()
    setBatchRunning(false)
    setLoadingFiles(true)
    setError('')
    setPreview(undefined)
    setDrop(false)
    props.onSelectRecord?.(record.id)
    try {
      const restored: BatchItem[] = []
      if (record.reorderBatch && record.reorderBatch.length > 0) {
        const loadedSheets = await Promise.all(record.reorderBatch.map(async slot => {
          for (const candidate of [slot.subject, slot.url]) {
            if (!candidate) continue
            try { return await openSheet(await fileFromRecordUrl(candidate, slot.fileName)) }
            catch { /* 回退下一候选 */ }
          }
          return openSheet(await exampleFile())
        }))
        if (token !== operation.current) {
          for (const s of loadedSheets) if (s.url.startsWith('blob:')) URL.revokeObjectURL(s.url)
          return
        }
        record.reorderBatch.forEach((slot, idx) => {
          const sheet = loadedSheets[idx]
          const res = slotToResult(record.id, slot)
          const rawLayout = slot.layout?.layout
          const coverLayout = rawLayout && isCover(rawLayout) ? rawLayout : undefined
          const isPendingSlot = slot.status === 'queued' || slot.status === 'running'
          restored.push({
            id: makeId(),
            recordId: record.id,
            imageId: slot.imageId,
            slotIndex: idx,
            sheet,
            mode: slot.engine,
            grid: sheet.initial,
            editingGrid: false,
            status: isPendingSlot ? 'running' : res ? 'done' : 'error',
            activeLayout: isPendingSlot ? coverLayout : undefined,
            livePhase: isPendingSlot ? (slot.phase ?? (slot.status === 'queued' ? 'queued' : 'generating')) : undefined,
            liveStartedAt: slot.startedAt,
            liveQueuePosition: isPendingSlot ? slot.queuePosition : undefined,
            redownloadAvailable: !isPendingSlot && !res && slot.redownloadAvailable === true,
            usedLayouts: coverLayout && coverLayout !== 'auto' ? [coverLayout] : [],
            result: res,
            runNonce: 0,
            error: !isPendingSlot && !res ? (slot.error || '本次重排未生成图片，可点击重试') : undefined,
            compareOriginal: false,
          })
        })
        const firstNotes = record.reorderBatch.find(s => s.layout?.notes)?.layout?.notes ?? record.reorderLayout?.notes ?? ''
        for (const prev of itemsRef.current) releaseItem(prev)
        setBatchRecordId(record.id)
        setItems(restored)
        setNotes(firstNotes)
      } else {
        let sheet: ReorderSheet | undefined
        for (const candidate of [record.subject, record.images[0]?.url]) {
          if (!candidate) continue
          try {
            sheet = await openSheet(await fileFromRecordUrl(candidate, record.title))
            break
          } catch { /* 回退下一候选原图 */ }
        }
        if (!sheet) sheet = await openSheet(await exampleFile())
        if (token !== operation.current) {
          if (sheet.url.startsWith('blob:')) URL.revokeObjectURL(sheet.url)
          return
        }
        for (const prev of itemsRef.current) releaseItem(prev)
        const variants = buildRecordResults(record)
        const first = variants[0]
        const rawLayout = record.reorderLayout?.layout
        const coverLayout = rawLayout && isCover(rawLayout) ? rawLayout : undefined
        restored.push({
          id: makeId(),
          recordId: record.id,
          slotIndex: 0,
          sheet,
          mode: 'ai',
          grid: sheet.initial,
          editingGrid: false,
            status: record.pending ? 'running' : first ? 'done' : 'error',
            activeLayout: record.pending ? coverLayout : undefined,
            livePhase: record.pending ? (record.progress?.phase ?? 'generating') : undefined,
            liveStartedAt: record.progress?.startedAt,
            liveQueuePosition: record.pending ? record.progress?.queuePosition : undefined,
            usedLayouts: coverLayout && coverLayout !== 'auto' ? [coverLayout] : [],
          result: first,
          variants: variants.length > 1 ? variants : undefined,
          variantIndex: 0,
          runNonce: 0,
          error: !record.pending && !first ? (record.error || '本次重排未生成图片，可点击重试') : undefined,
          compareOriginal: false,
        })
        setBatchRecordId(record.id)
        setItems(restored)
        setNotes(record.reorderLayout?.notes ?? '')
      }
    } catch (caught) {
      if (token === operation.current) setError(message(caught))
    } finally {
      if (token === operation.current) setLoadingFiles(false)
    }
  }

  function reset(): void {
    touched.current = true
    operation.current++
    batchOp.current++
    filesOp.current++
    submittingIds.current.clear()
    for (const item of itemsRef.current) releaseItem(item)
    setItems([])
    setBatchRecordId('')
    setNotes('')
    setError('')
    setLoadingFiles(false)
    setBatchRunning(false)
    setPreview(undefined)
    setDrop(false)
    props.onSelectRecord?.('')
  }

  function removeItem(id: string): void {
    const targetItem = itemsRef.current.find(item => item.id === id)
    if (!targetItem || queueLocked || targetItem.status === 'running') return
    touched.current = true
    let emptied = false
    setBatchRecordId('')
    setItems(list => {
      const target = list.find(item => item.id === id)
      if (target) releaseItem(target)
      const next = list
        .filter(item => item.id !== id)
        .map(item => item.status === 'running' ? item : { ...item, recordId: undefined, slotIndex: undefined })
      emptied = next.length === 0
      return next
    })
    if (emptied) props.onSelectRecord?.('')
    setError('')
  }

  async function runLocalItem(item: BatchItem, customGrid?: Grid, forcedMode?: 'local-grid' | 'local-rows'): Promise<BatchResult> {
    const mode = forcedMode ?? (item.mode === 'local-rows' ? 'local-rows' : 'local-grid')
    if (mode === 'local-rows') {
      const sorted = await sortRowSheet(item.sheet, item.result?.order)
      return { url: sorted.url, engine: 'local-rows', count: sorted.count, order: sorted.order, blobUrl: true }
    }
    const grid = customGrid ?? item.grid
    const sorted = await sortSheet(item.sheet, grid, item.result?.tiles)
    return { url: sorted.url, engine: 'local-grid', count: sorted.count, tiles: sorted.tiles, blobUrl: true }
  }

  function buildAiLayout(chosenLayout: CoverShape, customNotes: string): ReorderOptions {
    return {
      source: 'stack',
      layout: chosenLayout,
      density: 'normal',
      hero: 'change',
      removeBadges: true,
      ...(customNotes ? { notes: customNotes } : {}),
    }
  }

  function nextLayoutFor(item: BatchItem, batchUsed: CoverShape[]): { layout: CoverShape; custom: boolean } {
    const trimmed = notes.trim()
    // 默认输出标准方形主图；只有补充要求中明确提到其他形状或“随便设计/随机”时，才切换为异形/随机创意排版。
    if (wantsNonSquareShape(trimmed)) {
      const asksRandomOnly = /随便|随意|自由|随机|创意形状|其他形状|不限形状|\b(?:random|creative|any shape|freeform)\b/i.test(trimmed)
        && !/心形|爱心|圆形|圆圈|圆环|花环|扇形|折扇|银杏|云朵|月牙|新月|拱门|丝带|瀑布|星芒|蝴蝶结|花瓣|散铺|\b(?:heart|circle|round|wreath|fan|ginkgo|cloud|crescent|moon|arch|ribbon|starburst|bowtie|scatter)\b/i.test(trimmed)
      if (asksRandomOnly) {
        const sourceShape = detectStack(item.sheet.raster)
        const picked = pickCreativeShape({ sourceShape, exclude: [...batchUsed, ...item.usedLayouts] })
        return { layout: picked, custom: false }
      }
      return { layout: 'auto', custom: true }
    }
    return { layout: 'square', custom: false }
  }

  async function addFiles(files?: File[]): Promise<void> {
    if (queueLocked || !props.active) return
    touched.current = true
    const session = operation.current
    const filesToken = ++filesOp.current
    setLoadingFiles(true)
    setError('')
    setDrop(false)
    if (!itemsRef.current.length) props.onSelectRecord?.('')
    const added: BatchItem[] = []
    try {
      const incoming = files && files.length ? files : [await exampleFile()]
      if (session !== operation.current || filesToken !== filesOp.current) return
      const remaining = MAX_BATCH - itemsRef.current.length
      if (remaining <= 0) {
        setError(`单批最多支持 ${MAX_BATCH} 张图片，请先删除部分图片或点击左栏「新创作」。`)
        return
      }
      const accepted = incoming.slice(0, remaining)
      const warnings: string[] = []
      if (incoming.length > remaining) warnings.push(`单批最多 ${MAX_BATCH} 张，已导入前 ${remaining} 张。`)

      for (const file of accepted) {
        try {
          const sheet = await openSheet(file)
          if (session !== operation.current || filesToken !== filesOp.current) {
            URL.revokeObjectURL(sheet.url)
            for (const prevAdded of added) releaseItem(prevAdded)
            return
          }
          const mode: EngineMode = sheet.autoMode === 'grid'
            ? 'local-grid'
            : sheet.autoMode === 'rows'
              ? 'local-rows'
              : 'ai'
          const item: BatchItem = {
            id: makeId(),
            sheet,
            mode,
            grid: sheet.initial,
            editingGrid: false,
            status: 'idle',
            usedLayouts: [],
            compareOriginal: false,
          }
          // 整齐网格 / 整齐多行平铺图在导入时立即免费本机打乱，零延迟出图。
          if (mode === 'local-grid' || mode === 'local-rows') {
            try {
              const localRes = await runLocalItem(item, sheet.initial, mode)
              if (session !== operation.current || filesToken !== filesOp.current) {
                URL.revokeObjectURL(sheet.url)
                releaseResult(localRes)
                for (const prevAdded of added) releaseItem(prevAdded)
                return
              }
              item.result = localRes
              item.status = 'done'
            } catch (caught) {
              item.status = 'error'
              item.error = message(caught)
            }
          }
          added.push(item)
        } catch (caught) {
          warnings.push(`${file.name}：${message(caught)}`)
        }
      }
      if (session !== operation.current || filesToken !== filesOp.current) {
        for (const prevAdded of added) releaseItem(prevAdded)
        return
      }
      if (added.length) {
        setBatchRecordId('')
        setItems(prev => [
          ...prev.map(item => item.status === 'running' ? item : { ...item, recordId: undefined, slotIndex: undefined }),
          ...added,
        ])
      }
      if (warnings.length) setError(warnings.join(' '))
    } finally {
      if (filesToken === filesOp.current) setLoadingFiles(false)
    }
  }

  useEffect(() => {
    if (!props.active || queueLocked || preview) return
    const paste = (event: ClipboardEvent): void => {
      if (event.defaultPrevented || !root.current?.getClientRects().length) return
      const node = event.target
      if (node instanceof Element && node.closest('input,textarea,[contenteditable="true"],[role="dialog"]')) return
      const transfer = event.clipboardData
      if (!transfer) return
      const files = Array.from(transfer.files).filter(file => file.type.startsWith('image/'))
      if (!files.length) return
      event.preventDefault()
      event.stopPropagation()
      void addFiles(files)
    }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [props.active, queueLocked, preview])

  async function processSingle(id: string, overrideGrid?: Grid, overrideMode?: EngineMode): Promise<void> {
    const snapshot = itemsRef.current
    const targetIdx = snapshot.findIndex(item => item.id === id)
    const target = targetIdx >= 0 ? snapshot[targetIdx] : undefined
    if (!target || loadingFiles || batchRunning || target.status === 'running') return
    const token = operation.current
    const mode = overrideMode ?? target.mode
    if (mode === 'ai' && props.busy) return
    const grid = overrideGrid ?? target.grid
    const trimmedNotes = notes.trim()

    if (mode !== 'ai') {
      setError('')
      patchItem(id, cur => ({ ...cur, status: 'running', error: undefined, compareOriginal: false }))
      try {
        const next = await runLocalItem(target, grid, mode)
        if (token !== operation.current) { releaseResult(next); return }
        patchItem(id, cur => {
          releaseResult(cur.result)
          return { ...cur, mode, grid, result: next, variants: undefined, variantIndex: 0, status: 'done', error: undefined }
        })
      } catch (caught) {
        if (token !== operation.current) return
        patchItem(id, cur => ({ ...cur, status: 'error', error: message(caught) }))
      }
      return
    }

    // 若这组批次尚未保存、且整组里只有这一张 AI 图（其余均已本机免费打乱），直接走整批归档为 1 组记录！
    if (!batchRecordId && !anyItemRunning && !saving && snapshot.filter(entry => entry.mode === 'ai').length === 1) {
      await runBatch(false)
      return
    }

    const inPlaceBatchSlot = Boolean(batchRecordId && target.slotIndex !== undefined && props.regenerateSlot)
    const siblingLayouts = snapshot
      .filter(entry => entry.id !== id && entry.result?.layout && isCover(entry.result.layout) && entry.result.layout !== 'auto')
      .map(entry => entry.result!.layout as CoverShape)
    const picked = nextLayoutFor(target, siblingLayouts)
    const layout = buildAiLayout(picked.layout, trimmedNotes)
    setError('')
    submittingIds.current.add(id)
    patchItem(id, cur => ({
      ...cur,
      ...(inPlaceBatchSlot ? {} : { recordId: undefined, imageId: undefined, slotIndex: undefined }),
      status: 'running',
      activeLayout: picked.layout,
      livePhase: 'queued',
      liveStartedAt: Date.now(),
      runNonce: (cur.runNonce ?? 0) + 1,
      error: undefined,
      compareOriginal: false,
    }))

    try {
      // 已归档批次内的「换个版式 / 重试单张」：原地更新同一条记录对应槽位，绝不在左栏拆出散乱记录。
      if (inPlaceBatchSlot) {
        const updated = await props.regenerateSlot!({ id: batchRecordId, slotIndex: target.slotIndex!, layout, ratio: '1:1' })
        if (token !== operation.current) return
        const slot = updated.reorderBatch?.[target.slotIndex!]
        if (updated.pending || slot?.status === 'queued' || slot?.status === 'running') {
          patchItem(id, cur => ({
            ...cur,
            mode: 'ai',
            grid,
            recordId: updated.id,
            imageId: slot?.imageId ?? cur.imageId,
            status: 'running',
            livePhase: slot?.phase ?? (slot?.status === 'queued' ? 'queued' : 'generating'),
            liveStartedAt: slot?.startedAt ?? cur.liveStartedAt,
            liveQueuePosition: slot?.queuePosition ?? updated.progress?.queuePosition,
            error: undefined,
          }))
          return
        }
        const res = slot ? slotToResult(updated.id, slot) : (updated.images[0] ? {
          url: updated.images[0].url, engine: 'ai' as const, recordId: updated.id, layout: picked.layout, customLayout: picked.custom, metadata: updated.images[0].metadata, blobUrl: false,
        } : undefined)
        if (!res) throw new Error(slot?.error || updated.error || '模型未返回图片。')
        patchItem(id, cur => {
          releaseResult(cur.result)
          const nextUsed = !picked.custom ? [...cur.usedLayouts.slice(-9), picked.layout] : cur.usedLayouts
          return {
            ...cur, mode: 'ai', grid, recordId: updated.id, imageId: slot?.imageId ?? cur.imageId, activeLayout: undefined, livePhase: 'completed', liveQueuePosition: undefined,
            usedLayouts: nextUsed, result: res, variants: undefined, variantIndex: 0, status: 'done', error: undefined,
          }
        })
        return
      }

      if (target.sheet.file.size > 10 * 1024 * 1024) {
        throw new Error(`「${target.sheet.file.name}」超过 10 MiB，请压缩后再用 AI 重排。`)
      }
      const subject = await readSubject(target.sheet.file)
      if (token !== operation.current) return
      const record = await props.generate({
        batch: [{ fileName: target.sheet.file.name, engine: 'ai', subject, layout, ratio: '1:1' }],
      })
      if (token !== operation.current) return
      const slot = record.reorderBatch?.[0]
      if (snapshot.length === 1) setBatchRecordId(record.id)
      if (record.pending || slot?.status === 'queued' || slot?.status === 'running') {
        patchItem(id, cur => ({
          ...cur,
          mode: 'ai',
          grid,
          recordId: record.id,
          imageId: slot?.imageId ?? cur.imageId,
          slotIndex: 0,
          status: 'running',
          livePhase: slot?.phase ?? (slot?.status === 'queued' ? 'queued' : 'generating'),
          liveStartedAt: slot?.startedAt ?? cur.liveStartedAt,
          liveQueuePosition: slot?.queuePosition ?? record.progress?.queuePosition,
          error: undefined,
        }))
        return
      }
      const res = slot ? slotToResult(record.id, slot) : (record.images[0] ? {
        url: record.images[0].url, engine: 'ai' as const, recordId: record.id, layout: picked.layout, customLayout: picked.custom, metadata: record.images[0].metadata, blobUrl: false,
      } : undefined)
      if (!res) throw new Error(slot?.error || record.error || '模型未返回图片。')
      patchItem(id, cur => {
        releaseResult(cur.result)
        const nextUsed = !picked.custom ? [...cur.usedLayouts.slice(-9), picked.layout] : cur.usedLayouts
        return {
          ...cur, mode: 'ai', grid, recordId: record.id, imageId: slot?.imageId ?? cur.imageId, slotIndex: 0,
          activeLayout: undefined, livePhase: 'completed', liveQueuePosition: undefined, usedLayouts: nextUsed,
          result: res, variants: undefined, variantIndex: 0, status: 'done', error: undefined,
        }
      })
    } catch (caught) {
      if (token !== operation.current) return
      patchItem(id, cur => ({ ...cur, activeLayout: undefined, status: 'error', error: message(caught) }))
    } finally {
      submittingIds.current.delete(id)
    }
  }

  async function runBatch(forceAll = false): Promise<void> {
    const snapshot = itemsRef.current
    if (!snapshot.length || batchLocked) return
    const session = operation.current
    const batchToken = ++batchOp.current
    setBatchRunning(true)
    setError('')
    try {
      const hasAi = snapshot.some(item => item.mode === 'ai')
      // 纯本机批量：零网络、免费秒出。
      if (!hasAi) {
        for (const item of snapshot) {
          if (session !== operation.current || batchToken !== batchOp.current) return
          patchItem(item.id, cur => ({ ...cur, status: 'running', error: undefined, compareOriginal: false }))
          try {
            const next = await runLocalItem(item)
            if (session !== operation.current || batchToken !== batchOp.current) { releaseResult(next); return }
            patchItem(item.id, cur => {
              releaseResult(cur.result)
              return { ...cur, result: next, status: 'done', error: undefined }
            })
          } catch (caught) {
            if (session !== operation.current || batchToken !== batchOp.current) return
            patchItem(item.id, cur => ({ ...cur, status: 'error', error: message(caught) }))
          }
        }
        return
      }

      // 整批含 AI 图：全部 1~12 张（含已打乱的本机图 + 全部 AI 图）一次性归档为同一条左侧创作记录！
      const batchUsed: CoverShape[] = []
      const trimmedNotes = notes.trim()
      const payload: ReorderBatchPayloadItem[] = []
      const chosenLayouts = new Map<string, { layout: CoverShape; custom: boolean }>()

      for (const item of snapshot) {
        if (session !== operation.current || batchToken !== batchOp.current) return
        if (item.sheet.file.size > 10 * 1024 * 1024) {
          throw new Error(`「${item.sheet.file.name}」超过 10 MiB，请压缩后再提交批量重排。`)
        }
        const subject = await readSubject(item.sheet.file)
        if (session !== operation.current || batchToken !== batchOp.current) return
        if (item.mode === 'ai') {
          const picked = nextLayoutFor(item, batchUsed)
          if (!picked.custom) batchUsed.push(picked.layout)
          chosenLayouts.set(item.id, picked)
          payload.push({
            fileName: item.sheet.file.name,
            engine: 'ai',
            subject,
            layout: buildAiLayout(picked.layout, trimmedNotes),
            ratio: '1:1',
          })
        } else {
          let localRes = item.result
          if (forceAll || !localRes) {
            localRes = await runLocalItem(item)
            if (session !== operation.current || batchToken !== batchOp.current) { releaseResult(localRes); return }
            patchItem(item.id, cur => {
              releaseResult(cur.result)
              return { ...cur, result: localRes, status: 'done', error: undefined }
            })
          }
          const localDataUrl = await urlToDataUrl(localRes.url)
          if (session !== operation.current || batchToken !== batchOp.current) return
          payload.push({
            fileName: item.sheet.file.name,
            engine: item.mode,
            subject,
            localResult: localDataUrl,
            count: localRes.count,
          })
        }
      }

      if (session !== operation.current || batchToken !== batchOp.current) return
      const runStart = Date.now()
      setBatchRecordId('')
      setBatchRunNonce(n => n + 1)
      setItems(list => list.map((cur, idx) => {
        if (cur.mode !== 'ai') return { ...cur, slotIndex: idx, compareOriginal: false }
        const picked = chosenLayouts.get(cur.id)
        return {
          ...cur,
          slotIndex: idx,
          status: 'running',
          activeLayout: picked?.layout,
          livePhase: 'queued',
          liveStartedAt: runStart,
          runNonce: (cur.runNonce ?? 0) + 1,
          error: undefined,
          compareOriginal: false,
        }
      }))

      const record = await props.generate({ batch: payload })
      if (session !== operation.current || batchToken !== batchOp.current) return
      setBatchRecordId(record.id)

      if (record.reorderBatch && record.reorderBatch.length === snapshot.length) {
        setItems(list => list.map((cur, idx) => {
          const slot = record.reorderBatch![idx]
          const res = slotToResult(record.id, slot)
          if (cur.mode !== 'ai') {
            if (res) releaseResult(cur.result)
            return { ...cur, recordId: record.id, slotIndex: idx, ...(res ? { result: res } : {}) }
          }
          if (slot.status === 'queued' || slot.status === 'running') {
            return {
              ...cur,
              recordId: record.id,
              imageId: slot.imageId ?? cur.imageId,
              slotIndex: idx,
              status: 'running',
              livePhase: slot.phase ?? (slot.status === 'queued' ? 'queued' : 'generating'),
              liveStartedAt: slot.startedAt ?? cur.liveStartedAt,
              liveQueuePosition: slot.queuePosition ?? record.progress?.queuePosition,
              error: undefined,
            }
          }
          const picked = chosenLayouts.get(cur.id)
          const nextUsed = picked && !picked.custom ? [...cur.usedLayouts.slice(-9), picked.layout] : cur.usedLayouts
          if (res) {
            releaseResult(cur.result)
            return {
              ...cur, recordId: record.id, imageId: slot.imageId ?? cur.imageId, slotIndex: idx, activeLayout: undefined, livePhase: 'completed', liveQueuePosition: undefined,
              usedLayouts: nextUsed, result: res, variants: undefined, variantIndex: 0, status: 'done', error: undefined,
            }
          }
          return {
            ...cur, recordId: record.id, imageId: slot.imageId ?? cur.imageId, slotIndex: idx, activeLayout: undefined, liveQueuePosition: undefined,
            redownloadAvailable: slot.redownloadAvailable === true,
            status: 'error', error: slot.error || record.error || '这张图片重排未成功',
          }
        }))
      } else if (record.pending) {
        setItems(list => list.map((cur, idx) => cur.mode !== 'ai'
          ? { ...cur, recordId: record.id, slotIndex: idx }
          : {
            ...cur,
            recordId: record.id,
            slotIndex: idx,
            status: 'running',
            livePhase: record.progress?.phase ?? 'queued',
            liveStartedAt: record.progress?.startedAt ?? cur.liveStartedAt,
            liveQueuePosition: record.progress?.queuePosition,
          }))
      } else {
        // 兼容简化单图模拟后端
        let imgCursor = 0
        setItems(list => list.map((cur, idx) => {
          if (cur.mode !== 'ai') return { ...cur, recordId: record.id, slotIndex: idx }
          const picked = chosenLayouts.get(cur.id)
          const img = record.images[imgCursor++] ?? record.images[0]
          if (!img) return { ...cur, activeLayout: undefined, status: 'error', error: record.error || '模型未返回图片。' }
          releaseResult(cur.result)
          const nextUsed = picked && !picked.custom ? [...cur.usedLayouts.slice(-9), picked.layout] : cur.usedLayouts
          return {
            ...cur, recordId: record.id, slotIndex: idx, activeLayout: undefined, livePhase: 'completed',
            usedLayouts: nextUsed,
            result: { url: img.url, engine: 'ai', recordId: record.id, layout: picked?.layout, customLayout: picked?.custom, metadata: img.metadata, blobUrl: false },
            status: 'done', error: undefined,
          }
        }))
      }
    } catch (caught) {
      if (session !== operation.current || batchToken !== batchOp.current) return
      const msg = message(caught)
      setError(msg)
      setItems(list => list.map(cur => cur.status === 'running' ? { ...cur, activeLayout: undefined, status: 'error', error: msg } : cur))
    } finally {
      if (batchToken === batchOp.current) setBatchRunning(false)
    }
  }

  function switchItemMode(item: BatchItem, nextMode: EngineMode): void {
    if (queueLocked || item.status === 'running' || item.mode === nextMode) return
    setError('')
    setBatchRecordId('')
    if (nextMode === 'ai') {
      patchItem(item.id, cur => {
        releaseResult(cur.result)
        return { ...cur, recordId: undefined, slotIndex: undefined, mode: 'ai', editingGrid: false, result: undefined, status: 'idle', error: undefined, compareOriginal: false }
      })
      return
    }
    if (nextMode === 'local-rows' && item.sheet.rowSheet.confident) {
      patchItem(item.id, cur => ({ ...cur, recordId: undefined, slotIndex: undefined, mode: 'local-rows', editingGrid: false }))
      void processSingle(item.id, item.grid, 'local-rows')
      return
    }
    const nextGrid = gridCount(item.grid) >= 2 ? item.grid : { x: evenCuts(3), y: evenCuts(3) }
    const openEditor = !item.sheet.initial.confident
    patchItem(item.id, cur => ({ ...cur, recordId: undefined, slotIndex: undefined, mode: 'local-grid', grid: nextGrid, editingGrid: openEditor }))
    if (!openEditor) void processSingle(item.id, nextGrid, 'local-grid')
    else {
      patchItem(item.id, cur => {
        releaseResult(cur.result)
        return { ...cur, result: undefined, status: 'idle', error: undefined }
      })
    }
  }

  function updateItemGrid(id: string, nextGrid: Grid): void {
    patchItem(id, cur => {
      releaseResult(cur.result)
      return { ...cur, grid: nextGrid, result: undefined, status: 'idle', error: undefined }
    })
  }

  function changeItemAxis(item: BatchItem, axis: Axis, amount: number): void {
    const rows = item.grid.y.length + 1
    const cols = item.grid.x.length + 1
    const adjusted = detectGrid(item.sheet.raster, { rows: axis === 'y' ? amount : rows, columns: axis === 'x' ? amount : cols })
    updateItemGrid(item.id, { ...item.grid, [axis]: adjusted[axis] })
  }

  async function downloadOne(item: BatchItem, orderNumber: number): Promise<void> {
    if (!item.result || saving) return
    setSaving(true)
    setError('')
    try {
      const prefix = items.length > 1 ? String(orderNumber).padStart(2, '0') + '_' : ''
      const suffix = item.result.engine === 'ai' ? '_AI重排' : '_重新排序'
      await props.download(item.result.url, `${prefix}${titleOf(item.sheet.file)}${suffix}.png`)
    } catch (caught) {
      setError(message(caught))
    } finally {
      setSaving(false)
    }
  }

  async function downloadAll(): Promise<void> {
    const completed = items
      .map((item, idx) => ({ item, orderNumber: idx + 1 }))
      .filter((entry): entry is { item: BatchItem & { result: BatchResult }; orderNumber: number } => !!entry.item.result)
    if (!completed.length || saving) return
    setSaving(true)
    setError('')
    try {
      const files = completed.map(({ item, orderNumber }) => ({
        url: item.result.url,
        name: `${String(orderNumber).padStart(2, '0')}_${titleOf(item.sheet.file)}${item.result.engine === 'ai' ? '_AI重排' : '_重新排序'}.png`,
      }))
      if (props.downloadBatch) await props.downloadBatch(files)
      else for (const file of files) await props.download(file.url, file.name)
    } catch (caught) {
      setError(message(caught))
    } finally {
      setSaving(false)
    }
  }

  async function copyOne(item: BatchItem): Promise<void> {
    const url = item.compareOriginal ? item.sheet.url : item.result?.url
    if (!url) return
    setError('')
    try {
      await copyImageUrl(url)
      setCopiedId(item.id)
      window.setTimeout(() => setCopiedId(cur => cur === item.id ? '' : cur), 1800)
    } catch (caught) {
      setError(message(caught))
    }
  }

  function inspectAll(focusItemId: string, showOriginal = false): void {
    const gallery: CreationPreviewImage[] = []
    let startIndex = 0
    items.forEach((item, idx) => {
      const num = idx + 1
      if (item.id === focusItemId && showOriginal) startIndex = gallery.length
      if (showOriginal && item.id === focusItemId) {
        gallery.push({ id: item.id + '-orig', src: item.sheet.url, title: `#${num} 原图 · ${item.sheet.file.name}`, downloadName: item.sheet.file.name })
      }
      if (item.variants && item.variants.length > 1) {
        item.variants.forEach((variant, vIdx) => {
          if (item.id === focusItemId && !showOriginal && vIdx === (item.variantIndex ?? 0)) startIndex = gallery.length
          gallery.push({
            id: `${item.id}-res-${vIdx}`,
            src: variant.url,
            title: `#${num} AI 重排 (${vIdx + 1}/${item.variants!.length}) · ${item.sheet.file.name}`,
            downloadName: `${String(num).padStart(2, '0')}_${titleOf(item.sheet.file)}_重排_${vIdx + 1}.png`,
          })
        })
      } else if (item.result) {
        if (item.id === focusItemId && !showOriginal) startIndex = gallery.length
        gallery.push({
          id: item.id + '-res',
          src: item.result.url,
          title: `#${num} ${item.result.engine === 'ai' ? 'AI 重排' : '本机打乱'} · ${item.sheet.file.name}`,
          downloadName: `${String(num).padStart(2, '0')}_${titleOf(item.sheet.file)}_重排.png`,
        })
      }
    })
    if (gallery.length) setPreview({ images: gallery, index: startIndex })
  }

  const primaryLabel = batchRunning
    ? `正在批量重排（已完成 ${aiDoneCount} / ${aiItems.length} 张 AI）…`
    : pendingAiCount > 0
      ? (aiItems.length === items.length
        ? `开始批量重排（${pendingAiCount} 张 AI）`
        : `开始批量重排（共 ${items.length} 张 · 处理 ${pendingAiCount} 张 AI）`)
      : aiItems.length > 0
        ? `全部重新打乱（${items.length} 张 · 含 ${aiItems.length} 张 AI）`
        : items.length === 1
          ? '再打乱一次'
          : `全部本机打乱（${items.length} 张 · 免费）`

  return <section ref={root} className={css.studio} data-reorder-studio="" data-dragging={drop}
    onDragOver={event => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = queueLocked ? 'none' : 'copy'
      if (!queueLocked) setDrop(true)
    }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrop(false) }}
    onDrop={event => { event.preventDefault(); event.stopPropagation(); setDrop(false); void addFiles(Array.from(event.dataTransfer.files)) }}>
    <input ref={input} hidden multiple type="file" accept="image/png,image/jpeg,image/webp" aria-label="上传贴纸图片" data-reorder-input=""
      onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; if (files.length) void addFiles(files) }} />

    {!items.length ? (
      <div className={css.empty}>
        <div className={css.art} aria-hidden="true">
          <img src={exampleBefore} alt="" />
          <span><ArrowRight size={22} /></span>
          <img src={exampleAfter} alt="" />
        </div>
        <h2>一次上传 1～12 张贴纸图，自动识别并创意重排</h2>
        <p>整齐平铺图本机免费打乱 · 错综叠放图由 AI 创意重排</p>
        <div className={css.actions}>
          <button className={css.primary} type="button" onClick={() => input.current?.click()} disabled={queueLocked}>
            {loadingFiles ? <><LoaderCircle size={17} className={css.spin} />正在识别…</> : <><Upload size={17} />选择贴纸图片（可多选）</>}
          </button>
          <button type="button" disabled={queueLocked} onClick={() => { void addFiles() }}>试用示例</button>
        </div>
        <div className={css.hint}>拖入或 <kbd>Ctrl</kbd> + <kbd>V</kbd> 粘贴 · PNG / JPG / WebP · 每次最多 {MAX_BATCH} 张</div>
        {error ? <p className={css.error} role="alert">{error}</p> : null}
      </div>
    ) : (
      <div className={css.layout}>
        {/* 左侧：批量上传队列（独立滚动）+ 底部常驻开始重排栏 */}
        <aside className={css.form} aria-label="贴纸批量队列与设置">
          <div className={css.formScroll}>
          <div className={css.section}>
            <div className={css.heading}>
              <h3><Layers size={16}/>已传原图（{items.length}/{MAX_BATCH}）</h3>
              <div className={css.headBtns}>
                <button type="button" className={css.addBtn} disabled={queueLocked || items.length >= MAX_BATCH} onClick={() => input.current?.click()}>
                  <Plus size={14}/>添加图片
                </button>
                <button type="button" className={css.quiet} disabled={loadingFiles || saving} onClick={reset} title="清空当前队列重新上传">
                  <Trash2 size={13}/>清空
                </button>
              </div>
            </div>

            <div className={css.queueList} data-reorder-queue="">
              {items.map((item, idx) => {
                const orderNum = idx + 1
                const rows = item.grid.y.length + 1
                const cols = item.grid.x.length + 1
                const cellTotal = gridCount(item.grid)
                const itemMutateLocked = queueLocked || item.status === 'running'
                return <div key={item.id} className={css.queueCard} data-queue-item={orderNum} data-queue-mode={item.mode}>
                  <div className={css.queueTop}>
                    <div className={css.thumbWrap}>
                      <span className={css.orderTag}>#{orderNum}</span>
                      <img src={item.sheet.url} alt={`原图 ${orderNum}`} data-reorder-original="" onClick={() => inspectAll(item.id, true)} />
                      <button type="button" className={css.thumbRemove} disabled={itemMutateLocked}
                        aria-label={`移除第 ${orderNum} 张原图`} title="移除这张原图"
                        onClick={() => removeItem(item.id)}>
                        <X size={12} strokeWidth={2.6} />
                      </button>
                    </div>
                    <div className={css.queueInfo}>
                      <strong title={item.sheet.file.name}>{item.sheet.file.name}</strong>
                      <div className={css.queueMeta}>
                        <span>{item.sheet.width}×{item.sheet.height}</span>
                        <span className={item.mode === 'ai' ? css.modeAi : css.modeLocal}>{modeBadge(item)}</span>
                      </div>
                      <div className={css.queueTools}>
                        {item.mode === 'ai' ? (
                          <button type="button" className={css.miniBtn} disabled={itemMutateLocked}
                            onClick={() => switchItemMode(item, item.sheet.rowSheet.confident ? 'local-rows' : 'local-grid')}>
                            <Grid2X2 size={12}/>改用本机切块
                          </button>
                        ) : (
                          <>
                            <button type="button" className={css.miniBtn} disabled={itemMutateLocked}
                              onClick={() => switchItemMode(item, 'ai')}>
                              <Sparkles size={12}/>改用 AI 重排
                            </button>
                            {item.mode === 'local-grid' && (
                              <button type="button" className={css.miniBtn} aria-pressed={item.editingGrid} disabled={itemMutateLocked}
                                onClick={() => patchItem(item.id, cur => ({ ...cur, editingGrid: !cur.editingGrid }))}>
                                <SlidersHorizontal size={12}/>{item.editingGrid ? '收起分格' : '调分格线'}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {item.mode === 'local-grid' && item.editingGrid && (
                    <div className={css.gridDrawer}>
                      <div className={css.sourceStage}>
                        <div className={css.paper} style={{ width: `min(100%, ${100 * item.sheet.width / item.sheet.height}cqh)`, aspectRatio: `${item.sheet.width}/${item.sheet.height}` }}>
                          <img alt={`分格预览 ${orderNum}`} draggable={false} src={item.sheet.url} />
                          {(['x', 'y'] as const).map(axis => item.grid[axis].map((_, index) =>
                            <Divider key={axis + index} axis={axis} index={index} grid={item.grid}
                              move={next => updateItemGrid(item.id, next)} disabled={itemMutateLocked}
                              pixels={axis === 'x' ? item.sheet.width : item.sheet.height} />))}
                        </div>
                      </div>
                      <div className={css.gridControls}>
                        {(['y', 'x'] as const).map(axis => <label key={axis} className={css.axisPick}>
                          <select aria-label={axis === 'y' ? '行数' : '列数'} value={item.grid[axis].length + 1} disabled={itemMutateLocked}
                            onChange={event => changeItemAxis(item, axis, Number(event.currentTarget.value))}>
                            {Array.from({ length: Math.min(MAX_DIVISIONS, axis === 'y' ? item.sheet.height : item.sheet.width) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                          </select>{axis === 'y' ? '行' : '列'}
                        </label>)}
                        <button type="button" className={css.quiet} disabled={itemMutateLocked || cellTotal < 2}
                          onClick={() => updateItemGrid(item.id, { x: evenCuts(cols), y: evenCuts(rows) })}>等分</button>
                        <button type="button" className={css.quiet} disabled={itemMutateLocked}
                          onClick={() => {
                            const init = item.sheet.initial
                            updateItemGrid(item.id, init)
                            if (init.confident) void processSingle(item.id, init, 'local-grid')
                          }}><RotateCcw size={12}/>自动识别</button>
                        <button type="button" className={css.applyGridBtn} disabled={itemMutateLocked || cellTotal < 2}
                          onClick={() => { void processSingle(item.id, item.grid, 'local-grid') }}>按分格重排</button>
                      </div>
                    </div>
                  )}
                </div>
              })}
            </div>

            {items.length < MAX_BATCH && (
              <button type="button" className={css.uploadBox} disabled={queueLocked} onClick={() => input.current?.click()}>
                <ImagePlus size={16}/><span>继续添加图片（支持多选 / 拖入 / Ctrl+V）</span>
              </button>
            )}
          </div>

          {aiItems.length > 0 && (
            <div className={css.section}>
              <div className={css.heading}>
                <h3><Sparkles size={16}/>AI 主图重排设置</h3>
                <small>默认方形主图 · 人物原样重排</small>
              </div>
              <label className={css.notesBox}>
                <span>补充要求（可选）</span>
                <input
                  aria-label="贴纸排版补充要求"
                  maxLength={240}
                  disabled={loadingFiles || batchRunning}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="默认方形满铺；如需心形/圆形/扇形等其他形状或填「随便设计」请在此说明"
                />
              </label>
            </div>
          )}
          </div>

          <div className={css.dock}>
            {error ? <p className={css.error} role="alert">{error}</p> : null}
            <div className={css.summaryLine}>
              <span>本批共 <strong>{items.length}</strong> 张</span>
              <small>{localCount} 张本机免费 · {aiItems.length} 张 AI 重排</small>
            </div>
            <button type="button" className={css.primary} data-reorder-batch-run="" disabled={batchLocked}
              onClick={() => { void runBatch(pendingAiCount === 0) }}>
              {batchRunning
                ? <><LoaderCircle size={16} className={css.spin}/>{primaryLabel}</>
                : pendingAiCount > 0
                  ? <><Sparkles size={16}/>{primaryLabel}</>
                  : <><Shuffle size={16}/>{primaryLabel}</>}
            </button>
          </div>
        </aside>

        {/* 右侧：与左列严格 1 对 1 顺序对应的重排结果画廊 */}
        <article className={css.card}>
          <div className={css.header}>
            <h3>重排结果（{readyItems.length} / {items.length} 张）</h3>
            {batchRunning && <span className={css.progressPill}><LoaderCircle size={13} className={css.spin}/>正在并行重排（已完成 {readyItems.length} / {items.length} 张）</span>}
            <div className={css.headerRight}>
              <button type="button" className={css.downloadBtn} disabled={!readyItems.length || loadingFiles || saving} onClick={() => { void downloadAll() }}>
                <Download size={14}/>{saving ? '正在打包…' : readyItems.length > 1 ? `全部下载（${readyItems.length} 张）` : '下载图片'}
              </button>
            </div>
          </div>

          <div className={css.cardScroll}>
          {showBatchBanner ? (
            <div className={css.batchBanner}>
              <StudioProgressBar
                theme="sticker"
                mode="direct"
                variant="banner"
                phase="generating"
                runKey={`reorder-batch-${batchRecordId || batchRunNonce}`}
                startedAt={pendingRecord?.progress?.startedAt}
                badge={`AI 总进度 ${aiDoneCount} / ${aiItems.length} 张`}
                model={pendingRecord?.progress?.model}
                done={aiDoneCount}
                total={aiItems.length}
                queuePosition={pendingRecord?.progress?.queuePosition}
                stages={aiBatchStages}
              />
            </div>
          ) : null}

          <div className={items.length === 1 ? css.singleGrid : css.resultGrid} data-reorder-results="">
            {items.map((item, idx) => {
              const orderNum = idx + 1
              const shown = item.compareOriginal ? item.sheet.url : item.result?.url
              const isAi = item.mode === 'ai'
              const itemRunning = item.status === 'running'
              const itemRunLocked = loadingFiles || batchRunning || itemRunning || (isAi && props.busy)
              const itemRecord = item.recordId ? props.history.find(h => h.id === item.recordId) : pendingRecord
              const itemPhase = stageToProgressPhase(item.livePhase ?? itemRecord?.progress?.phase)
              const layoutBadge = notes.trim()
                ? '按要求自定义'
                : (item.activeLayout ? layoutLabels[item.activeLayout] : '创意随机')
              const isBusyAi = itemRunning && isAi
              const stageClass = items.length === 1
                ? `${css.stageSingle}${isBusyAi ? ` ${css.stageSingleBusy}` : ''}`
                : `${css.stageTile}${isBusyAi ? ` ${css.stageTileBusy}` : ''}`

              return <section key={item.id} className={css.resultItem} data-result-item={orderNum}>
                <div className={css.resultItemHead}>
                  <span className={css.resultOrder}>#{orderNum}</span>
                  <strong title={item.sheet.file.name}>{item.sheet.file.name}</strong>
                  <span className={item.result?.engine === 'ai' || (isAi && !item.result) ? css.modeAi : css.modeLocal}>
                    {itemRunning
                      ? (isAi ? 'AI 创意重排中…' : '本机打乱中…')
                      : item.result
                        ? (item.result.engine === 'ai'
                          ? (item.result.customLayout ? 'AI · 自定义排版' : `AI · ${item.result.layout ? layoutLabels[item.result.layout] : '已重排'}`)
                          : `本机已打乱${item.result.count ? ` · ${item.result.count} 贴` : ''}`)
                        : isAi ? '待 AI 创意重排' : '待分格确认'}
                  </span>
                  <div className={css.resultHeadBtns}>
                    {item.result && (
                      <button type="button" className={css.chipBtn} aria-pressed={item.compareOriginal}
                        onClick={() => patchItem(item.id, cur => ({ ...cur, compareOriginal: !cur.compareOriginal }))}>
                        {item.compareOriginal ? '看结果' : '对比原图'}
                      </button>
                    )}
                    {item.result && (
                      <button type="button" className={css.icon} aria-label={`放大第 ${orderNum} 张结果`} title="放大查看"
                        onClick={() => inspectAll(item.id, item.compareOriginal)}>
                        <Expand size={14}/>
                      </button>
                    )}
                  </div>
                </div>

                <div className={stageClass}>
                  {itemRunning ? (
                    isAi ? (
                      items.length === 1 ? (
                        <div className={css.progressStage}>
                          <StudioProgressBar
                            theme="sticker"
                            mode="direct"
                            variant="card"
                            phase={itemPhase}
                            runKey={`reorder-${item.id}-${item.runNonce ?? 0}`}
                            startedAt={item.liveStartedAt ?? itemRecord?.progress?.startedAt}
                            badge={layoutBadge}
                            model={itemRecord?.progress?.model ?? pendingRecord?.progress?.model}
                            done={0}
                            total={1}
                            queuePosition={item.liveQueuePosition ?? itemRecord?.progress?.queuePosition}
                          />
                        </div>
                      ) : (
                        <div className={css.progressStage}>
                          <StudioTileProgress
                            theme="sticker"
                            phase={itemPhase}
                            badge={layoutBadge}
                            startedAt={item.liveStartedAt ?? itemRecord?.progress?.startedAt}
                            queuePosition={item.liveQueuePosition ?? itemRecord?.progress?.queuePosition}
                            runKey={`reorder-tile-${item.id}-${item.runNonce ?? 0}`}
                          />
                        </div>
                      )
                    ) : (
                      <div className={css.wait} role="status">
                        <LoaderCircle className={css.spin} size={24}/>
                        <strong>正在本机切块打乱…</strong>
                        <span>原像素无损换位中</span>
                      </div>
                    )
                  ) : item.status === 'error' ? (
                    <div className={css.wait} role="alert">
                      <p className={css.error}>{item.error || '这张图片重排未成功'}</p>
                      {item.redownloadAvailable && item.recordId && item.imageId && props.redownloadSlot ? (
                        <button
                          type="button"
                          className={css.primary}
                          data-redownload-reorder={item.imageId}
                          disabled={loadingFiles || batchRunning || itemRunning || props.busy}
                          onClick={() => {
                            const recId = item.recordId!, imgId = item.imageId!, slotIdx = item.slotIndex
                            const session = operation.current
                            submittingIds.current.add(item.id)
                            patchItem(item.id, cur => ({ ...cur, status: 'running', livePhase: 'fetching', error: undefined }))
                            void props.redownloadSlot!(recId, imgId).then(updated => {
                              if (session !== operation.current) return
                              const slot = (slotIdx !== undefined ? updated.reorderBatch?.[slotIdx] : undefined)
                                ?? updated.reorderBatch?.find(s => s.imageId === imgId)
                                ?? updated.reorderBatch?.[0]
                                ?? updated.slots.find(s => s.id === imgId)
                              const res = slot && 'engine' in slot ? slotToResult(updated.id, slot) : (slot?.url ? { url: slot.url, engine: 'ai' as const, recordId: updated.id, metadata: slot.metadata, blobUrl: false } : undefined)
                              patchItem(item.id, cur => res
                                ? { ...cur, status: 'done', livePhase: 'completed', result: res, redownloadAvailable: false, error: undefined }
                                : { ...cur, status: 'error', redownloadAvailable: slot?.redownloadAvailable === true, error: slot?.error || updated.error || '原图重新下载未成功' })
                            }).catch(caught => {
                              if (session !== operation.current) return
                              patchItem(item.id, cur => ({ ...cur, status: 'error', error: message(caught) }))
                            }).finally(() => {
                              submittingIds.current.delete(item.id)
                            })
                          }}
                        >
                          <Download size={13}/>免费重下原图（不扣费）
                        </button>
                      ) : null}
                      <button type="button" className={css.ghostBtn} disabled={itemRunLocked} onClick={() => { void processSingle(item.id) }}>
                        <RotateCcw size={13}/>重试这张
                      </button>
                    </div>
                  ) : shown ? (
                    <button type="button" className={css.result} onClick={() => inspectAll(item.id, item.compareOriginal)} aria-label={`查看第 ${orderNum} 张大图`}>
                      <img src={shown} alt={`第 ${orderNum} 张重排结果`} data-reorder-result="" />
                      {item.compareOriginal && <span className={css.compareBadge}>原图 #{orderNum}</span>}
                    </button>
                  ) : (
                    <div className={css.wait} role="status">
                      {isAi ? <Sparkles size={24}/> : <Grid2X2 size={24}/>}
                      <strong>{isAi ? '已识别为错综叠放图' : '请先在左侧调整分格线'}</strong>
                      <span>{isAi ? '点击左侧「开始批量重排」或下方「单张重排」开始打乱顺序' : '在左侧展开「调分格线」确认行列后即可免费打乱'}</span>
                      {isAi && (
                        <button type="button" className={css.ghostBtn} disabled={itemRunLocked} onClick={() => { void processSingle(item.id) }}>
                          <Sparkles size={13}/>仅重排此张
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {item.variants && item.variants.length > 1 && (
                  <div className={css.variantThumbs} aria-label="同组重排版本">
                    {item.variants.map((variant, vIdx) => (
                      <button key={variant.url} type="button" aria-label={`查看第 ${vIdx + 1} 张重排`}
                        aria-pressed={vIdx === (item.variantIndex ?? 0) && !item.compareOriginal}
                        onClick={() => patchItem(item.id, cur => ({ ...cur, result: variant, variantIndex: vIdx, compareOriginal: false }))}>
                        <img src={variant.url} alt="" />
                      </button>
                    ))}
                  </div>
                )}

                <div className={css.resultItemFoot}>
                  <div className={css.metaGroup}>
                    {item.result?.engine === 'ai' && item.result.model ? (
                      <span className={css.modelPill} data-reorder-model-tag="">
                        {item.result.model}
                        {item.result.quality && item.result.quality !== 'auto' ? ` · ${item.result.quality.toUpperCase()}` : ''}
                        {item.result.durationMs && item.result.durationMs > 0 ? ` · ${Math.max(1, Math.round(item.result.durationMs / 1000))}s` : ''}
                      </span>
                    ) : null}
                    <small className={css.metaText} title={item.result?.metadata ? metadataHint(item.result.metadata) : undefined}>
                      {item.result
                        ? item.result.engine === 'ai' && item.result.metadata
                          ? metadataLabel(item.result.metadata)
                          : '本机无损 PNG · 无 AI 元数据'
                        : isAi ? '默认方形主图 · 建议顶部选 GPT 生图' : '本机免费无损'}
                    </small>
                  </div>
                  <div className={css.btnRow}>
                    <button type="button" className={css.ghostBtn} disabled={itemRunLocked || (item.mode === 'local-grid' && gridCount(item.grid) < 2)}
                      onClick={() => { void processSingle(item.id) }}>
                      <Shuffle size={13}/>{item.result ? (isAi ? '换个版式' : '重排此张') : '开始此张'}
                    </button>
                    <button type="button" className={css.ghostBtn} disabled={!item.result || loadingFiles || itemRunning} onClick={() => { void copyOne(item) }}>
                      {copiedId === item.id ? <><Check size={13}/>已复制</> : <><Copy size={13}/>复制</>}
                    </button>
                    <button type="button" className={css.downloadSm} disabled={!item.result || loadingFiles || saving || itemRunning} onClick={() => { void downloadOne(item, orderNum) }}>
                      <Download size={13}/>下载
                    </button>
                  </div>
                </div>
              </section>
            })}
          </div>
          </div>
        </article>
      </div>
    )}

    {props.active && preview && <CreationImageViewer images={preview.images} index={preview.index} onIndex={index => setPreview({ ...preview, index })} onClose={() => setPreview(undefined)} />}
  </section>
}
