import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight, Check, Copy, Download, Expand, Grid2X2, ImagePlus, Layers,
  LoaderCircle, Plus, RotateCcw, ShieldCheck, Shuffle, SlidersHorizontal, Sparkles, Trash2, Upload, X,
} from 'lucide-react'
import { detectGrid, evenCuts, gridCount, MAX_DIVISIONS, type Grid, type Tile } from '../etsy/reorder/grid.ts'
import { detectStack, layoutLabels, pickCreativeShape, type CoverShape } from '../etsy/reorder/layout.ts'
import {
  exampleFile, exampleUrl, openSheet, readSubject, sortRowSheet, sortSheet,
  type ReorderSheet,
} from '../etsy/reorder/sheet.ts'
import type { GenerationMetadata } from '../metadata/generated.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import type { ReorderStudioProps } from './creative-studio.ts'
import { CreationImageViewer, type CreationPreviewImage } from './CreationImageViewer.tsx'
import { copyImageUrl } from './image-clipboard.ts'
import css from './reorder-studio.module.css'

type Axis = keyof Grid
type EngineMode = 'local-grid' | 'local-rows' | 'ai'
type Preview = { images: CreationPreviewImage[]; index: number }

interface BatchResult {
  url: string
  engine: EngineMode
  layout?: CoverShape
  customLayout?: boolean
  count?: number
  tiles?: Tile[]
  order?: number[]
  metadata?: GenerationMetadata
  blobUrl?: boolean
}

interface BatchItem {
  id: string
  sheet: ReorderSheet
  mode: EngineMode
  grid: Grid
  editingGrid: boolean
  status: 'idle' | 'running' | 'done' | 'error'
  activeLayout?: CoverShape
  usedLayouts: CoverShape[]
  result?: BatchResult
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
  URL.revokeObjectURL(item.sheet.url)
  releaseResult(item.result)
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
    return `整齐平铺 ${item.sheet.rowSheet.slots.length} 张 · 本机免费`
  }
  return '错综叠放 · AI 重排'
}

export function ReorderStudio(props: ReorderStudioProps): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLElement>(null)
  const itemsRef = useRef<BatchItem[]>([])
  const operation = useRef(0)
  const opened = useRef<{ id: string }>()

  const [items, setItems] = useState<BatchItem[]>([])
  const [notes, setNotes] = useState('')
  const [loadingFiles, setLoadingFiles] = useState(false)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchProgress, setBatchProgress] = useState('')
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState('')
  const [error, setError] = useState('')
  const [drop, setDrop] = useState(false)
  const [preview, setPreview] = useState<Preview>()

  itemsRef.current = items

  useEffect(() => () => {
    operation.current++
    for (const item of itemsRef.current) releaseItem(item)
  }, [])
  useEffect(() => { if (!props.active) { setPreview(undefined); setDrop(false) } }, [props.active])

  // 响应最左栏「+ 新创作」一键重置本工作台，避免生成后卡住无法新建。
  useEffect(() => {
    const command = props.openRecord
    if (!props.active || batchRunning || loadingFiles || !command || opened.current === command) return
    opened.current = command
    if (!command.id) reset()
  }, [props.active, props.openRecord, batchRunning, loadingFiles])

  const busy = loadingFiles || batchRunning || saving
  const anyItemRunning = items.some(item => item.status === 'running')
  const locked = busy || anyItemRunning || props.busy
  const aiItems = items.filter(item => item.mode === 'ai')
  const pendingAiCount = items.filter(item => item.mode === 'ai' && item.status !== 'done').length
  const localCount = items.length - aiItems.length
  const readyItems = items.filter(item => !!item.result)

  function patchItem(id: string, updater: (item: BatchItem) => BatchItem): void {
    setItems(list => list.map(item => item.id === id ? updater(item) : item))
  }

  function reset(): void {
    operation.current++
    for (const item of itemsRef.current) releaseItem(item)
    setItems([])
    setNotes('')
    setError('')
    setBatchProgress('')
    setLoadingFiles(false)
    setBatchRunning(false)
    setPreview(undefined)
    setDrop(false)
  }

  function removeItem(id: string): void {
    if (locked) return
    setItems(list => {
      const target = list.find(item => item.id === id)
      if (target) releaseItem(target)
      return list.filter(item => item.id !== id)
    })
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

  async function runAiItem(item: BatchItem, chosenLayout: CoverShape, customNotes: string): Promise<BatchResult> {
    if (item.sheet.file.size > 10 * 1024 * 1024) {
      throw new Error(`「${item.sheet.file.name}」超过 10 MiB，请压缩后再用 AI 重排。`)
    }
    const subject = await readSubject(item.sheet.file)
    const ratio = '1:1'
    const record = await props.generate({
      subject,
      ratio,
      batchCount: 1,
      layout: {
        source: 'stack',
        layout: chosenLayout,
        density: 'normal',
        hero: 'change',
        removeBadges: true,
        ...(customNotes ? { notes: customNotes } : {}),
      },
    })
    const first = record.images[0]
    if (!first) throw new Error(record.error || '模型未返回图片。')
    return { url: first.url, engine: 'ai', layout: chosenLayout, customLayout: !!customNotes, metadata: first.metadata, blobUrl: false }
  }

  function nextLayoutFor(item: BatchItem, batchUsed: CoverShape[]): { layout: CoverShape; custom: boolean } {
    const trimmed = notes.trim()
    if (trimmed) return { layout: 'auto', custom: true }
    const sourceShape = detectStack(item.sheet.raster)
    const picked = pickCreativeShape({
      sourceShape,
      exclude: [...batchUsed, ...item.usedLayouts],
    })
    return { layout: picked, custom: false }
  }

  async function addFiles(files?: File[]): Promise<void> {
    if (locked || !props.active) return
    const token = ++operation.current
    setLoadingFiles(true)
    setError('')
    setDrop(false)
    try {
      const incoming = files && files.length ? files : [await exampleFile()]
      const remaining = MAX_BATCH - itemsRef.current.length
      if (remaining <= 0) {
        setError(`单批最多支持 ${MAX_BATCH} 张图片，请先删除部分图片或点击左栏「新创作」。`)
        return
      }
      const accepted = incoming.slice(0, remaining)
      const warnings: string[] = []
      if (incoming.length > remaining) warnings.push(`单批最多 ${MAX_BATCH} 张，已导入前 ${remaining} 张。`)

      const added: BatchItem[] = []
      for (const file of accepted) {
        try {
          const sheet = await openSheet(file)
          if (token !== operation.current) { URL.revokeObjectURL(sheet.url); return }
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
              if (token !== operation.current) {
                URL.revokeObjectURL(sheet.url)
                releaseResult(localRes)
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
      if (added.length) setItems(prev => [...prev, ...added])
      if (warnings.length) setError(warnings.join(' '))
    } finally {
      if (token === operation.current) setLoadingFiles(false)
    }
  }

  useEffect(() => {
    if (!props.active || locked || preview) return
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
  }, [props.active, locked, preview])

  async function processSingle(id: string, overrideGrid?: Grid, overrideMode?: EngineMode): Promise<void> {
    const target = itemsRef.current.find(item => item.id === id)
    if (!target || locked) return
    const token = operation.current
    const mode = overrideMode ?? target.mode
    const grid = overrideGrid ?? target.grid
    const trimmedNotes = notes.trim()
    const siblingLayouts = itemsRef.current
      .filter(entry => entry.id !== id && entry.result?.layout && entry.result.layout !== 'auto')
      .map(entry => entry.result!.layout!)
    const picked = mode === 'ai' ? nextLayoutFor(target, siblingLayouts) : undefined
    setError('')
    patchItem(id, cur => ({ ...cur, status: 'running', activeLayout: picked?.layout, error: undefined, compareOriginal: false }))
    try {
      const next = mode === 'ai'
        ? await runAiItem(target, picked!.layout, trimmedNotes)
        : await runLocalItem(target, grid, mode)
      if (token !== operation.current) { releaseResult(next); return }
      patchItem(id, cur => {
        releaseResult(cur.result)
        const nextUsed = picked && !picked.custom
          ? [...cur.usedLayouts.slice(-9), picked.layout]
          : cur.usedLayouts
        return { ...cur, mode, grid, activeLayout: undefined, usedLayouts: nextUsed, result: next, status: 'done', error: undefined }
      })
    } catch (caught) {
      if (token !== operation.current) return
      patchItem(id, cur => ({ ...cur, activeLayout: undefined, status: 'error', error: message(caught) }))
    }
  }

  async function runBatch(forceAll = false): Promise<void> {
    const snapshot = itemsRef.current
    if (!snapshot.length || locked) return
    const token = operation.current
    setBatchRunning(true)
    setError('')
    try {
      const queue = snapshot.filter(item => {
        if (forceAll) return true
        if (item.mode === 'ai') return item.status !== 'done'
        // 如果本批全是本机图，点主按钮直接全部再打乱一轮。
        if (pendingAiCount === 0) return true
        return item.status !== 'done'
      })
      const batchUsed: CoverShape[] = []
      const trimmedNotes = notes.trim()
      for (let i = 0; i < queue.length; i++) {
        if (token !== operation.current) return
        const current = itemsRef.current.find(entry => entry.id === queue[i].id)
        if (!current) continue
        const orderIndex = itemsRef.current.findIndex(entry => entry.id === current.id) + 1
        const picked = current.mode === 'ai' ? nextLayoutFor(current, batchUsed) : undefined
        if (picked && !picked.custom) batchUsed.push(picked.layout)
        setBatchProgress(picked
          ? `正在重排第 ${orderIndex} / ${itemsRef.current.length} 张（${picked.custom ? '按要求创意重排' : layoutLabels[picked.layout]}）…`
          : `正在重排第 ${orderIndex} / ${itemsRef.current.length} 张（${current.sheet.file.name}）…`)
        patchItem(current.id, cur => ({ ...cur, status: 'running', activeLayout: picked?.layout, error: undefined, compareOriginal: false }))
        try {
          const next = current.mode === 'ai'
            ? await runAiItem(current, picked!.layout, trimmedNotes)
            : await runLocalItem(current)
          if (token !== operation.current) { releaseResult(next); return }
          patchItem(current.id, cur => {
            releaseResult(cur.result)
            const nextUsed = picked && !picked.custom
              ? [...cur.usedLayouts.slice(-9), picked.layout]
              : cur.usedLayouts
            return { ...cur, activeLayout: undefined, usedLayouts: nextUsed, result: next, status: 'done', error: undefined }
          })
        } catch (caught) {
          if (token !== operation.current) return
          patchItem(current.id, cur => ({ ...cur, activeLayout: undefined, status: 'error', error: message(caught) }))
        }
      }
    } finally {
      if (token === operation.current) {
        setBatchRunning(false)
        setBatchProgress('')
      }
    }
  }

  function switchItemMode(item: BatchItem, nextMode: EngineMode): void {
    if (locked || item.mode === nextMode) return
    setError('')
    if (nextMode === 'ai') {
      patchItem(item.id, cur => {
        releaseResult(cur.result)
        return { ...cur, mode: 'ai', editingGrid: false, result: undefined, status: 'idle', error: undefined, compareOriginal: false }
      })
      return
    }
    if (nextMode === 'local-rows' && item.sheet.rowSheet.confident) {
      patchItem(item.id, cur => ({ ...cur, mode: 'local-rows', editingGrid: false }))
      void processSingle(item.id, item.grid, 'local-rows')
      return
    }
    // 切换为本机分格：如果原本未识别出行列，默认给 3×3 并展开分格微调器，避免空白卡死。
    const nextGrid = gridCount(item.grid) >= 2 ? item.grid : { x: evenCuts(3), y: evenCuts(3) }
    const openEditor = !item.sheet.initial.confident
    patchItem(item.id, cur => ({ ...cur, mode: 'local-grid', grid: nextGrid, editingGrid: openEditor }))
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
      if (item.result) {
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
    ? (batchProgress || '正在批量重排…')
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
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = locked ? 'none' : 'copy'
      if (!locked) setDrop(true)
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
        <h2>一次上传 1～12 张贴纸图，自动识别并一一对应创意重排</h2>
        <p>支持套图整组拖入：整齐平铺图本机免费秒切打乱；错综叠放/主图保持人物不变，由 AI 自动随机重塑新颖有设计感的版式（银杏折扇、花环、新月、云朵、拱门、瀑布流等），批内不撞款。</p>
        <div className={css.actions}>
          <button className={css.primary} type="button" onClick={() => input.current?.click()} disabled={locked}>
            {loadingFiles ? <><LoaderCircle size={17} className={css.spin} />正在识别…</> : <><Upload size={17} />选择贴纸图片（可多选）</>}
          </button>
          <button type="button" disabled={locked} onClick={() => { void addFiles() }}>试用示例</button>
        </div>
        <div className={css.hint}>支持批量拖入或按 <kbd>Ctrl</kbd> + <kbd>V</kbd> 粘贴 · PNG / JPG / WebP · 每次最多 {MAX_BATCH} 张</div>
        <div className={css.localNote}><ShieldCheck size={15} />整齐网格/多行平铺图本机免费无损打乱；错综叠放图建议使用顶部 GPT 生图模型（自动静默清理促销角标）</div>
        {error ? <p className={css.error} role="alert">{error}</p> : null}
      </div>
    ) : (
      <div className={css.layout}>
        {/* 左侧：批量上传队列 + 自动分类标记 + 精简重排控制 */}
        <aside className={css.form} aria-label="贴纸批量队列与设置">
          <div className={css.section}>
            <div className={css.heading}>
              <h3><Layers size={16}/>已传原图（{items.length}/{MAX_BATCH}）</h3>
              <div className={css.headBtns}>
                <button type="button" className={css.addBtn} disabled={locked || items.length >= MAX_BATCH} onClick={() => input.current?.click()}>
                  <Plus size={14}/>添加图片
                </button>
                <button type="button" className={css.quiet} disabled={locked} onClick={reset} title="清空当前队列重新上传">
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
                return <div key={item.id} className={css.queueCard} data-queue-item={orderNum} data-queue-mode={item.mode}>
                  <div className={css.queueTop}>
                    <div className={css.thumbWrap}>
                      <span className={css.orderTag}>#{orderNum}</span>
                      <img src={item.sheet.url} alt={`原图 ${orderNum}`} data-reorder-original="" onClick={() => inspectAll(item.id, true)} />
                      <button type="button" className={css.thumbRemove} disabled={locked}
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
                          <button type="button" className={css.miniBtn} disabled={locked}
                            onClick={() => switchItemMode(item, item.sheet.rowSheet.confident ? 'local-rows' : 'local-grid')}>
                            <Grid2X2 size={12}/>改用本机切块
                          </button>
                        ) : (
                          <>
                            <button type="button" className={css.miniBtn} disabled={locked}
                              onClick={() => switchItemMode(item, 'ai')}>
                              <Sparkles size={12}/>改用 AI 重排
                            </button>
                            {item.mode === 'local-grid' && (
                              <button type="button" className={css.miniBtn} aria-pressed={item.editingGrid} disabled={locked}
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
                              move={next => updateItemGrid(item.id, next)} disabled={locked}
                              pixels={axis === 'x' ? item.sheet.width : item.sheet.height} />))}
                        </div>
                      </div>
                      <div className={css.gridControls}>
                        {(['y', 'x'] as const).map(axis => <label key={axis} className={css.axisPick}>
                          <select aria-label={axis === 'y' ? '行数' : '列数'} value={item.grid[axis].length + 1} disabled={locked}
                            onChange={event => changeItemAxis(item, axis, Number(event.currentTarget.value))}>
                            {Array.from({ length: Math.min(MAX_DIVISIONS, axis === 'y' ? item.sheet.height : item.sheet.width) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                          </select>{axis === 'y' ? '行' : '列'}
                        </label>)}
                        <button type="button" className={css.quiet} disabled={locked || cellTotal < 2}
                          onClick={() => updateItemGrid(item.id, { x: evenCuts(cols), y: evenCuts(rows) })}>等分</button>
                        <button type="button" className={css.quiet} disabled={locked}
                          onClick={() => {
                            const init = item.sheet.initial
                            updateItemGrid(item.id, init)
                            if (init.confident) void processSingle(item.id, init, 'local-grid')
                          }}><RotateCcw size={12}/>自动识别</button>
                        <button type="button" className={css.applyGridBtn} disabled={locked || cellTotal < 2}
                          onClick={() => { void processSingle(item.id, item.grid, 'local-grid') }}>按分格重排</button>
                      </div>
                    </div>
                  )}
                </div>
              })}
            </div>

            {items.length < MAX_BATCH && (
              <button type="button" className={css.uploadBox} disabled={locked} onClick={() => input.current?.click()}>
                <ImagePlus size={16}/><span>继续添加图片（支持多选 / 拖入 / Ctrl+V）</span>
              </button>
            )}
          </div>

          {aiItems.length > 0 && (
            <div className={css.section}>
              <div className={css.heading}>
                <h3><Sparkles size={16}/>AI 创意随机排版</h3>
                <small>自动随机 · 批内不撞款</small>
              </div>
              <small className={css.tip}>
                人物与画风保持原样，每次自动从 12 种创意版式（银杏折扇、中空花环、新月弧形、蓬松云朵、复古拱门、斜向瀑布、星芒发散、蝴蝶结、心形等）中随机重塑构图；填写下方要求时则严格按你的要求排版。
              </small>
              <label className={css.notesBox}>
                <span>补充要求（可选）</span>
                <input
                  aria-label="贴纸排版补充要求"
                  maxLength={240}
                  disabled={locked}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="留空自动创意随机；可指定如：银杏叶扇形展开、不要手、排成复古拱门"
                />
              </label>
            </div>
          )}

          <div className={css.dock}>
            {error ? <p className={css.error} role="alert">{error}</p> : null}
            <div className={css.summaryLine}>
              <span>本批共 <strong>{items.length}</strong> 张</span>
              <small>{localCount} 张本机免费 · {aiItems.length} 张 AI 重排</small>
            </div>
            <button type="button" className={css.primary} data-reorder-batch-run="" disabled={locked}
              onClick={() => { void runBatch(pendingAiCount === 0) }}>
              {batchRunning
                ? <><LoaderCircle size={16} className={css.spin}/>{primaryLabel}</>
                : pendingAiCount > 0
                  ? <><Sparkles size={16}/>{primaryLabel}</>
                  : <><Shuffle size={16}/>{primaryLabel}</>}
            </button>
            <small className={css.dockHint}>
              {aiItems.length > 0
                ? '进几张出几张、顺序一一对应 · 叠放图建议在顶部选用 GPT 生图模型（自动去除促销角标）'
                : '本机像素级切块重排，零失真、零额度消耗 · 点左栏「新创作」可随时开启下一组'}
            </small>
          </div>
        </aside>

        {/* 右侧：与左列严格 1 对 1 顺序对应的重排结果画廊 */}
        <article className={css.card}>
          <div className={css.header}>
            <h3>重排结果（{readyItems.length} / {items.length} 张）</h3>
            {batchRunning && batchProgress && <span className={css.progressPill}><LoaderCircle size={13} className={css.spin}/>{batchProgress}</span>}
            <div className={css.headerRight}>
              <button type="button" className={css.downloadBtn} disabled={!readyItems.length || locked} onClick={() => { void downloadAll() }}>
                <Download size={14}/>{saving ? '正在打包…' : readyItems.length > 1 ? `全部下载（${readyItems.length} 张）` : '下载图片'}
              </button>
            </div>
          </div>

          <div className={items.length === 1 ? css.singleGrid : css.resultGrid} data-reorder-results="">
            {items.map((item, idx) => {
              const orderNum = idx + 1
              const shown = item.compareOriginal ? item.sheet.url : item.result?.url
              const isAi = item.mode === 'ai'
              return <section key={item.id} className={css.resultItem} data-result-item={orderNum}>
                <div className={css.resultItemHead}>
                  <span className={css.resultOrder}>#{orderNum}</span>
                  <strong title={item.sheet.file.name}>{item.sheet.file.name}</strong>
                  <span className={item.result?.engine === 'ai' || (isAi && !item.result) ? css.modeAi : css.modeLocal}>
                    {item.result
                      ? (item.result.engine === 'ai'
                        ? (item.result.customLayout ? 'AI · 自定义排版' : `AI · ${item.result.layout ? layoutLabels[item.result.layout] : '已重排'}`)
                        : `本机已打乱 · ${item.result.count} 贴`)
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

                <div className={items.length === 1 ? css.stageSingle : css.stageTile}>
                  {item.status === 'running' ? (
                    <div className={css.wait} role="status">
                      <LoaderCircle className={css.spin} size={24}/>
                      <strong>{isAi ? '正在用 AI 创意重排…' : '正在本机切块打乱…'}</strong>
                      <span>{isAi
                        ? (notes.trim()
                          ? '人物不变，按你的补充要求重塑整体版式'
                          : `人物不变，按「${item.activeLayout ? layoutLabels[item.activeLayout] : '创意随机'}」重塑构图与层次`)
                        : '原像素无损换位中'}</span>
                    </div>
                  ) : item.status === 'error' ? (
                    <div className={css.wait} role="alert">
                      <p className={css.error}>{item.error || '这张图片重排未成功'}</p>
                      <button type="button" className={css.ghostBtn} disabled={locked} onClick={() => { void processSingle(item.id) }}>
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
                        <button type="button" className={css.ghostBtn} disabled={locked} onClick={() => { void processSingle(item.id) }}>
                          <Sparkles size={13}/>仅重排此张
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className={css.resultItemFoot}>
                  <small className={css.metaText} title={item.result?.metadata ? metadataHint(item.result.metadata) : undefined}>
                    {item.result
                      ? item.result.engine === 'ai' && item.result.metadata
                        ? metadataLabel(item.result.metadata)
                        : '本机无损 PNG · 无 AI 元数据'
                      : isAi ? '建议顶部选 GPT 生图' : '本机免费无损'}
                  </small>
                  <div className={css.btnRow}>
                    <button type="button" className={css.ghostBtn} disabled={locked || (item.mode === 'local-grid' && gridCount(item.grid) < 2)}
                      onClick={() => { void processSingle(item.id) }}>
                      <Shuffle size={13}/>{item.result ? (isAi ? '换个版式' : '重排此张') : '开始此张'}
                    </button>
                    <button type="button" className={css.ghostBtn} disabled={!item.result || locked} onClick={() => { void copyOne(item) }}>
                      {copiedId === item.id ? <><Check size={13}/>已复制</> : <><Copy size={13}/>复制</>}
                    </button>
                    <button type="button" className={css.downloadSm} disabled={!item.result || locked} onClick={() => { void downloadOne(item, orderNum) }}>
                      <Download size={13}/>下载
                    </button>
                  </div>
                </div>
              </section>
            })}
          </div>
        </article>
      </div>
    )}

    {props.active && preview && <CreationImageViewer images={preview.images} index={preview.index} onIndex={index => setPreview({ ...preview, index })} onClose={() => setPreview(undefined)} />}
  </section>
}
