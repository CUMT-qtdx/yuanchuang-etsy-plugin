import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, ArrowRight, Check, Copy, Download, Expand, FileImage, Grid2X2, ImagePlus,
  Layers, Layers3, LayoutGrid, LoaderCircle, Pin, RotateCcw, ShieldCheck, Shuffle, Sparkles, Upload, X,
} from 'lucide-react'
import { StickerComposer, type Composition } from '../etsy/reorder/collage.ts'
import {
  coverPlan, detectStack, isCover, layoutLabels,
  type CoverShape, type Density, type HeroPolicy, type StickerLayout,
} from '../etsy/reorder/layout.ts'
import { detectGrid, evenCuts, gridCount, MAX_DIVISIONS, type Grid } from '../etsy/reorder/grid.ts'
import {
  exampleFile, exampleUrl, nearestRatio, openSheet, readSubject, sortSheet, type ReorderSheet, type SortedSheet,
} from '../etsy/reorder/sheet.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import type { ReorderStudioProps } from './creative-studio.ts'
import { CreationImageViewer, type CreationPreviewImage } from './CreationImageViewer.tsx'
import { copyImageUrl } from './image-clipboard.ts'
import css from './reorder-studio.module.css'

type Axis = keyof Grid
type Preview = { images: CreationPreviewImage[]; index: number }
type AiImage = ReorderStudioProps['history'][number]['images'][number]
const exampleBefore = exampleUrl(), exampleAfter = exampleUrl(true)
const message = (error: unknown): string => error instanceof Error ? error.message : '图片处理失败，请重试。'
const titleOf = (file: File): string => file.name.replace(/\.[^.]+$/, '').slice(0, 100) || '贴纸合图'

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

const palette = ['#84b59e', '#e89780', '#e7bb5d', '#a299c6', '#6497af', '#e59dba']
const coverChoices: readonly CoverShape[] = ['heart', 'square', 'circle', 'scatter']
const sheetChoices = ['grid', 'stagger'] as const
const densityOptions: ReadonlyArray<{ id: Density; label: string }> = [
  { id: 'loose', label: '轻叠' },
  { id: 'normal', label: '适中' },
  { id: 'dense', label: '紧密' },
]
const heroOptions: ReadonlyArray<{ id: HeroPolicy; label: string }> = [
  { id: 'keep', label: '保留原主角' },
  { id: 'change', label: '换新主角' },
  { id: 'none', label: '无大主角' },
]
type Draft = { layout: StickerLayout; density: Density; columns: number; pinned?: number }
type Local = SortedSheet & Partial<Pick<Composition, 'hero' | 'count' | 'order' | 'layout'>>

/** 按排版算法实际位置绘制缩略示意，不把示意图混入下载或模型参考。 */
function LayoutIcon({ layout }: { layout: StickerLayout }): React.JSX.Element {
  const cover = isCover(layout)
  const points = cover ? coverPlan(layout === 'scatter' ? 16 : 25, layout, 'normal', layout === 'scatter' ? undefined : 2, () => .5)
    : Array.from({ length: 9 }, (_, i) => ({
      index: i,
      x: .5 + ((i % 3) - 1) * .31 + (layout === 'stagger' ? (Math.floor(i / 3) % 2 ? .043 : -.043) : 0),
      y: .19 + Math.floor(i / 3) * .31,
      span: .265,
      hero: false,
    }))
  return <svg aria-hidden="true" viewBox="0 0 100 100" className={css.layoutIcon}>
    {points.map((p, i) => <g key={i} transform={`translate(${p.x * 100} ${p.y * 100}) rotate(${cover ? (i % 2 ? -10 : 12) : 0})`}>
      <rect x={-p.span * 51} y={-p.span * 48} width={p.span * 102} height={p.span * 96}
        rx={p.span * (p.index % 3 === 0 ? 46 : 29)} fill={p.hero ? '#166854' : palette[(p.index * 7 + i * 4) % palette.length]} stroke="white" strokeWidth={2.5} />
      {p.hero && <path d="M-9 -4 Q-5 -11 0 -5 Q5 -11 9 -4 Q10 1 0 9 Q-10 1 -9 -4" fill="white" />}
    </g>)}
  </svg>
}

export function ReorderStudio(props: ReorderStudioProps): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null), extraInput = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLElement>(null), operation = useRef(0), opened = useRef<{ id: string }>()
  const [composer] = useState(() => new StickerComposer())
  const [original, setOriginal] = useState<ReorderSheet>(), [extra, setExtra] = useState<ReorderSheet>()
  const [sourceShape, setSourceShape] = useState<CoverShape>()
  const [manual, setManual] = useState(false)
  const sheet = extra ?? original
  const stacked = !!sourceShape && !extra && !manual
  const [grid, setGrid] = useState<Grid>({ x: [], y: [] })
  const [lines, setLines] = useState(false), [changed, setChanged] = useState(false)
  const [local, setLocal] = useState<Local>()
  const [aiImages, setAiImages] = useState<AiImage[]>([]), [aiIndex, setAiIndex] = useState(0)
  const [useAI, setUseAI] = useState(false), [compareOriginal, setCompareOriginal] = useState(false)
  const [historyView, setHistoryView] = useState<{ title: string; source?: string; images: AiImage[] }>()
  const [working, setWorking] = useState<'opening' | 'sorting' | 'ai' | 'saving'>()
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(''), [drop, setDrop] = useState(false)
  const [preview, setPreview] = useState<Preview>()
  // 默认面向高频「商品主图」，上传独立 5×5 内容图时自动切入内容图并秒出结果。
  const [draft, setDraft] = useState<Draft>({ layout: 'heart', density: 'normal', columns: 5 })
  const [heroPolicy, setHeroPolicy] = useState<HeroPolicy>('keep')
  const [removeBadges, setRemoveBadges] = useState(true)
  const [notes, setNotes] = useState('')
  const [batchCount, setBatchCount] = useState(1)
  const [explicit, setExplicit] = useState(false)

  const busy = !!working, cover = isCover(draft.layout)
  const rows = grid.y.length + 1, columns = grid.x.length + 1, count = gridCount(grid)
  const aiTooLarge = !!sheet && sheet.file.size > 10 * 1024 * 1024
  const activeAiList = historyView ? historyView.images : aiImages
  const activeAi = activeAiList[aiIndex] ?? activeAiList[0]
  const result = historyView ? activeAi?.url : useAI ? activeAi?.url : local?.url
  const compareSource = historyView ? historyView.source : sheet?.url
  const shownUrl = compareOriginal && compareSource ? compareSource : result
  const name = historyView
    ? historyView.title + '_' + (aiIndex + 1)
    : sheet
      ? titleOf(sheet.file) + (useAI ? '_AI重排_' + (aiIndex + 1) : draft.layout === 'grid' ? '_重新排序' : '_' + layoutLabels[draft.layout])
      : '贴纸排版'

  useEffect(() => () => { operation.current++; composer.clear() }, [composer])
  useEffect(() => () => { if (original) URL.revokeObjectURL(original.url) }, [original])
  useEffect(() => () => { if (extra) URL.revokeObjectURL(extra.url) }, [extra])
  useEffect(() => () => { if (local) URL.revokeObjectURL(local.url) }, [local])
  useEffect(() => { if (!props.active) { setPreview(undefined); setDrop(false) } }, [props.active])

  // 支持点击最左栏「AI 排版记录」回看历史 AI 结果。
  useEffect(() => {
    const command = props.openRecord
    if (!props.active || busy || !command || opened.current === command) return
    opened.current = command
    if (!command.id) { reset(); return }
    const item = props.history.find(entry => entry.id === command.id)
    if (!item || !item.images.length) return
    setHistoryView({ title: item.title || 'AI 重排', source: item.subject, images: item.images })
    setAiIndex(0); setCompareOriginal(false); setError('')
  }, [props.active, props.openRecord, props.history, busy])

  function reset(): void {
    operation.current++; composer.clear()
    setOriginal(undefined); setSourceShape(undefined); setExtra(undefined); setManual(false)
    setLocal(undefined); setAiImages([]); setAiIndex(0); setUseAI(false); setHistoryView(undefined)
    setCompareOriginal(false); setError(''); setWorking(undefined); setPreview(undefined); setDrop(false)
    setExplicit(false); setDraft({ layout: 'heart', density: 'normal', columns: 5 })
    setHeroPolicy('keep'); setRemoveBadges(true); setNotes(''); setBatchCount(1)
  }

  async function arrange(source: ReorderSheet, cells: Grid, next: Draft, previous?: Local): Promise<void> {
    const token = ++operation.current
    setWorking('sorting'); setError(''); setHistoryView(undefined); setCompareOriginal(false)
    try {
      const frame: Local = next.layout === 'grid'
        ? await sortSheet(source, cells, previous?.tiles)
        : await composer.make(source, cells, next.layout, next.density, next.columns, next.pinned, previous?.hero)
      if (token !== operation.current) { URL.revokeObjectURL(frame.url); return }
      setLocal(frame); setUseAI(false); setChanged(false)
    } catch (caught) {
      if (token === operation.current) { setLocal(undefined); setError(message(caught)) }
    } finally { if (token === operation.current) setWorking(undefined) }
  }

  function configure(patch: Partial<Draft>, forceSheet = false): void {
    if (busy) return
    const next = { ...draft, ...patch }
    setExplicit(!sheet); setDraft(next); setLocal(undefined); setUseAI(false); setAiImages([]); setAiIndex(0)
    setHistoryView(undefined); setCompareOriginal(false); setError('')
    if (!sheet) return
    if (forceSheet && stacked) { setManual(true); setLines(true); setChanged(true); return }
    if (stacked || count < 2 || changed) return
    void arrange(sheet, grid, next, local)
  }

  function useDetected(source: ReorderSheet, asExtra: boolean): void {
    const initial = source.initial
    const shape = !asExtra && !initial.confident ? detectStack(source.raster) : undefined
    // 1688 叠放主图自动推荐心形/方形重排；独立平铺图在未手动指定主图时直接走零失真内容图换序。
    const output: StickerLayout = shape
      ? (explicit && cover ? draft.layout : shape === 'heart' ? 'square' : 'heart')
      : asExtra ? (cover ? draft.layout : 'heart') : explicit ? draft.layout : 'grid'
    const next: Draft = { layout: output, density: draft.density, columns: initial.x.length + 1 }
    composer.clear()
    if (asExtra) setExtra(source)
    else { setOriginal(source); setExtra(undefined); setSourceShape(shape); setHeroPolicy('keep') }
    setPreview(undefined); setAiImages([]); setAiIndex(0); setLocal(undefined); setUseAI(false)
    setHistoryView(undefined); setCompareOriginal(false); setManual(false)
    setGrid(initial); setLines(!shape && !initial.confident); setChanged(false); setDraft(next); setExplicit(false)
    if (initial.confident) void arrange(source, initial, next)
  }

  async function load(files?: File[], asExtra = false): Promise<void> {
    if (busy || !props.active) return
    if (files && files.length !== 1) { setError('每次请选择一张贴纸合图。'); return }
    const token = ++operation.current
    setWorking('opening'); setError(''); setDrop(false); setHistoryView(undefined)
    try {
      const source = await openSheet(files?.[0] ?? await exampleFile())
      if (token !== operation.current) { URL.revokeObjectURL(source.url); return }
      if (asExtra && !source.initial.confident) {
        URL.revokeObjectURL(source.url)
        throw new Error('这张补充图没有清晰分格，请用同款贴纸的独立平铺内容图。')
      }
      useDetected(source, asExtra)
    } catch (caught) {
      if (token === operation.current) setError(message(caught))
    } finally { if (token === operation.current) setWorking(undefined) }
  }

  useEffect(() => {
    if (!props.active || busy || preview) return
    const paste = (event: ClipboardEvent): void => {
      if (event.defaultPrevented || !root.current?.getClientRects().length) return
      const node = event.target
      if (node instanceof Element && node.closest('input,textarea,[contenteditable="true"],[role="dialog"]')) return
      const transfer = event.clipboardData
      if (!transfer) return
      const files = Array.from(transfer.files).filter(file => file.type.startsWith('image/'))
      if (!files.length) return
      event.preventDefault(); event.stopPropagation()
      void load(files)
    }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [props.active, busy, preview])

  function amend(next: Grid): void {
    setGrid(next); setLines(true); setLocal(undefined); setChanged(true); setError(''); setUseAI(false); setAiImages([])
    setDraft(prev => ({ ...prev, pinned: undefined, columns: next.x.length + 1 }))
  }
  function changeCount(axis: Axis, amount: number): void {
    if (!sheet) return
    const adjusted = detectGrid(sheet.raster, { rows: axis === 'y' ? amount : rows, columns: axis === 'x' ? amount : columns })
    amend({ ...grid, [axis]: adjusted[axis] })
  }

  async function askAI(): Promise<void> {
    if (!sheet || busy || props.busy || aiTooLarge) return
    const token = ++operation.current
    setWorking('ai'); setError(''); setHistoryView(undefined); setCompareOriginal(false)
    try {
      const subject = await readSubject(sheet.file)
      if (token !== operation.current) return
      const record = await props.generate({
        subject,
        ratio: cover ? '1:1' : nearestRatio(sheet.width, sheet.height),
        batchCount,
        layout: {
          source: stacked ? 'stack' : 'sheet',
          layout: draft.layout,
          density: draft.density,
          hero: heroPolicy,
          removeBadges,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          ...(!stacked && count > 1 && !changed ? { count, columns, heroIndex: cover ? draft.pinned : undefined } : {}),
        },
      })
      if (!record.images.length) throw new Error(record.error || '模型未返回图片。')
      if (token === operation.current) { setAiImages(record.images); setAiIndex(0); setUseAI(true) }
    } catch (caught) {
      if (token === operation.current) setError(message(caught))
    } finally { if (token === operation.current) setWorking(undefined) }
  }

  async function save(): Promise<void> {
    if (!result || busy) return
    setError(''); setWorking('saving')
    try { await props.download(result, name + '.png') }
    catch (caught) { setError(message(caught)) }
    finally { setWorking(undefined) }
  }
  async function saveAll(): Promise<void> {
    if (!activeAiList.length || busy) return
    setError(''); setWorking('saving')
    try {
      const baseTitle = historyView ? historyView.title : sheet ? titleOf(sheet.file) + '_AI重排' : '贴纸排版'
      const items = activeAiList.map((img, i) => ({ url: img.url, name: `${baseTitle}_${i + 1}.png` }))
      if (props.downloadBatch) await props.downloadBatch(items)
      else for (const item of items) await props.download(item.url, item.name)
    } catch (caught) { setError(message(caught)) }
    finally { setWorking(undefined) }
  }
  async function copyResult(): Promise<void> {
    if (!shownUrl) return
    setError('')
    try {
      await copyImageUrl(shownUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch (caught) { setError(message(caught)) }
  }

  function inspect(index: number): void {
    const images: CreationPreviewImage[] = []
    if (compareSource) images.push({ id: 'before', src: compareSource, title: '原始合图', downloadName: sheet?.file.name || '原始合图.png' })
    if (historyView || useAI) {
      activeAiList.forEach((img, i) => images.push({ id: 'ai-' + i, src: img.url, title: `AI 重排结果 · ${i + 1}`, downloadName: `${name}_${i + 1}.png` }))
    } else if (local) {
      images.push({ id: 'after', src: local.url, title: '本机排版结果', downloadName: name + '.png' })
    }
    if (!images.length) return
    setPreview({ images, index: Math.min(index, images.length - 1) })
  }

  const toggleRoom = (asCover: boolean): void => {
    setHistoryView(undefined)
    if (asCover === cover && sheet && !manual) return
    if (asCover && manual && original && sourceShape && !extra) {
      setExplicit(false); setManual(false); setGrid(original.initial); setChanged(false); setLines(false)
      setDraft({ layout: sourceShape === 'heart' ? 'square' : 'heart', density: draft.density, columns: 5 })
      setLocal(undefined); setAiImages([]); setUseAI(false); setError(''); return
    }
    configure({ layout: asCover ? 'heart' : 'grid', pinned: undefined }, !asCover)
  }

  const actionLabel = draft.layout === 'grid'
    ? (local ? (count === 2 ? '两格已互换' : '再打乱一次') : '按分格重排')
    : (local ? '本机再排一版' : cover ? '本机生成主图' : '本机重新平铺')

  const showWorkspace = !!sheet || !!historyView

  return <section ref={root} className={css.studio} data-reorder-studio="" data-dragging={drop}
    onDragOver={event => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
      if (!busy) setDrop(true)
    }}
    onDragLeave={event => { if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrop(false) }}
    onDrop={event => { event.preventDefault(); event.stopPropagation(); setDrop(false); void load(Array.from(event.dataTransfer.files)) }}>
    <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="上传合图" data-reorder-input=""
      onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; if (files.length) void load(files) }} />
    <input ref={extraInput} hidden type="file" accept="image/png,image/jpeg,image/webp" aria-label="补充同款内容图"
      onChange={event => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ''; if (files.length) void load(files, true) }} />

    {!showWorkspace ? (
      <div className={css.empty}>
        <div className={css.emptyTop}>
          <div className={css.modeSwitch} role="group" aria-label="图片用途">
            <button type="button" aria-pressed={cover} disabled={busy} onClick={() => toggleRoom(true)}><Layers3 size={16}/>商品主图</button>
            <button type="button" aria-pressed={!cover} disabled={busy} onClick={() => toggleRoom(false)}><LayoutGrid size={16}/>内容图</button>
          </div>
        </div>
        <div className={css.art} aria-hidden="true">
          <img src={exampleBefore} alt="" />
          <span><ArrowRight size={22} /></span>
          {cover ? <div className={css.coverArt}><LayoutIcon layout="heart" /></div> : <img src={exampleAfter} alt="" />}
        </div>
        <h2>{cover ? '上传 1688 贴纸主图或 5×5 内容图，一键重排主图' : '上传 5×5 等独立平铺内容图，零失真秒换顺序'}</h2>
        <p>{cover
          ? '1688 叠放主图可自动去「超值特惠」红标并重组为心形 / 方形 / 圆形 / 散铺（建议顶部选 GPT 生图）；传平铺图也能本机免费拼主图。'
          : '自动识别行列，本机直接像素级换位或错落平铺，英文文字与轮廓 100% 清晰不变形。'}</p>
        <div className={css.actions}>
          <button className={css.primary} type="button" onClick={() => input.current?.click()} disabled={busy}>
            {busy ? <><LoaderCircle size={17} className={css.spin} />正在识别…</> : <><Upload size={17} />选择贴纸图片</>}
          </button>
          <button type="button" disabled={busy} onClick={() => { void load() }}>试用示例</button>
        </div>
        <div className={css.hint}>支持拖入或按 <kbd>Ctrl</kbd> + <kbd>V</kbd> 粘贴 · PNG / JPG / WebP · 20 MiB 以内</div>
        <div className={css.localNote}><ShieldCheck size={15} />独立内容图本机换序免费；1688 叠放主图点「AI 重新排版」才会消耗额度</div>
        {error ? <p className={css.error} role="alert">{error}</p> : null}
      </div>
    ) : (
      <div className={css.layout}>
        {/* 左侧控制面板：图片用途 + 原图/分格 + 版式与参数 + 生成栏 */}
        <aside className={css.form} aria-label="贴纸排版设置">
          <div className={css.section}>
            <div className={css.heading}>
              <h3><Layers3 size={16}/>排版用途</h3>
              <div className={css.modeSwitch} role="group" aria-label="图片用途">
                <button type="button" aria-pressed={cover} disabled={busy} onClick={() => toggleRoom(true)}>商品主图</button>
                <button type="button" aria-pressed={!cover} disabled={busy} onClick={() => toggleRoom(false)}>内容图</button>
              </div>
            </div>

            {sheet ? (
              <div className={css.sourceCard}>
                <div className={css.sourceMeta}>
                  <FileImage size={15} />
                  <strong title={sheet.file.name}>{sheet.file.name}</strong>
                  <span className={css.dim}>{sheet.width}×{sheet.height}</span>
                  <button type="button" className={css.quiet} disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={14}/>换图</button>
                  <button type="button" className={css.icon} disabled={busy} aria-label="移除合图" title="移除合图" onClick={reset}><X size={15}/></button>
                </div>
                <div className={css.sourceStage}>
                  <div className={css.paper} style={{ width: `min(100%, ${100 * sheet.width / sheet.height}cqh)`, aspectRatio: `${sheet.width}/${sheet.height}` }}>
                    <img alt="原始合图" draggable={false} src={sheet.url} data-reorder-original="" />
                    {cover && !stacked && count > 1 && !lines && <div className={css.picks} style={{
                      gridTemplateColumns: [...grid.x, 1].map((v, i) => (v - (grid.x[i - 1] ?? 0)) + 'fr').join(' '),
                      gridTemplateRows: [...grid.y, 1].map((v, i) => (v - (grid.y[i - 1] ?? 0)) + 'fr').join(' '),
                    }}>
                      {Array.from({ length: count }, (_, i) => <button type="button" key={i} aria-label={'将第 ' + (i + 1) + ' 张设为主角'}
                        title={'点选第 ' + (i + 1) + ' 张作为主角'} disabled={busy} aria-pressed={draft.pinned === i}
                        onClick={() => configure({ pinned: draft.pinned === i ? undefined : i })}>{draft.pinned === i && <span><Pin size={11}/>主角</span>}</button>)}
                    </div>}
                    {lines && !stacked && (['x', 'y'] as const).map(axis => grid[axis].map((_, index) =>
                      <Divider key={axis + index} axis={axis} index={index} grid={grid} move={amend} disabled={busy} pixels={axis === 'x' ? sheet.width : sheet.height} />))}
                  </div>
                </div>
                <div className={css.sourceFoot}>
                  {stacked ? (
                    <>
                      <span className={css.badge}>已识别：1688 叠放主图</span>
                      <button type="button" className={css.quiet} disabled={busy} onClick={() => extraInput.current?.click()}>
                        <ImagePlus size={13}/>补充同款内容图本机拼图
                      </button>
                    </>
                  ) : (
                    <div className={css.gridControls}>
                      <label className={css.check}><input type="checkbox" checked={lines} onChange={event => setLines(event.currentTarget.checked)} />分格线</label>
                      {(['y', 'x'] as const).map(axis => <label key={axis} className={css.axisPick}>
                        <select aria-label={axis === 'y' ? '行数' : '列数'} value={grid[axis].length + 1} disabled={busy} onChange={event => changeCount(axis, Number(event.currentTarget.value))}>
                          {Array.from({ length: Math.min(MAX_DIVISIONS, axis === 'y' ? sheet.height : sheet.width) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                        </select>{axis === 'y' ? '行' : '列'}
                      </label>)}
                      <button className={css.quiet} type="button" disabled={busy || count < 2} onClick={() => amend({ x: evenCuts(columns), y: evenCuts(rows) })}>等分</button>
                      <button className={css.quiet} type="button" disabled={busy} onClick={() => {
                        const initial = sheet.initial
                        setGrid(initial); setLines(true); setChanged(false); setLocal(undefined); setUseAI(false); setError(''); setAiImages([])
                        const next = { ...draft, pinned: undefined, columns: initial.x.length + 1 }
                        setDraft(next)
                        if (initial.confident) void arrange(sheet, initial, next)
                      }}><RotateCcw size={12}/>自动识别</button>
                      {extra && original && <button type="button" className={css.quiet} disabled={busy} onClick={() => { setExplicit(false); useDetected(original, false) }}><ArrowLeft size={12}/>回原主图</button>}
                    </div>
                  )}
                </div>
                {cover && !stacked && !lines && <small className={css.tip}>点击上方某张贴纸可指定 C 位主角{draft.pinned !== undefined ? `（已选第 ${draft.pinned + 1} 张）` : '（当前随机）'}</small>}
                {lines && !stacked && count > 1 && <small className={css.tip}>拖动绿色分格线让每格包含一张完整贴纸，下载时不含绿线。</small>}
              </div>
            ) : (
              <button type="button" className={css.uploadBox} disabled={busy} onClick={() => input.current?.click()}>
                <Upload size={18}/><span>上传新贴纸原图开始排版</span>
              </button>
            )}
          </div>

          {sheet && (
            <div className={css.section}>
              <div className={css.heading}><h3><LayoutGrid size={16}/>{cover ? '主图版式与细节' : '内容图排布'}</h3></div>
              <div className={cover ? css.layoutGrid : css.layoutPair} role="group" aria-label="选择版式">
                {(cover ? coverChoices : sheetChoices).map(style => (
                  <button key={style} type="button" disabled={busy} aria-pressed={draft.layout === style}
                    onClick={() => configure({ layout: style })}>
                    <LayoutIcon layout={style} />
                    <span>{layoutLabels[style]}</span>
                  </button>
                ))}
              </div>

              {cover ? (
                <div className={css.paramList}>
                  <div className={css.paramBlock}>
                    <div className={css.paramHead}><strong>叠放密度</strong></div>
                    <div className={css.seg} role="group" aria-label="叠放密度">
                      {densityOptions.map(opt => (
                        <button key={opt.id} type="button" disabled={busy} aria-pressed={draft.density === opt.id}
                          onClick={() => configure({ density: opt.id })}>{opt.label}</button>
                      ))}
                    </div>
                  </div>

                  {stacked ? (
                    <div className={css.paramBlock}>
                      <div className={css.paramHead}><strong>C 位主角</strong><small>默认保留原清晰主角防变形</small></div>
                      <div className={css.seg} role="group" aria-label="中心贴纸">
                        {heroOptions.map(opt => (
                          <button key={opt.id} type="button" disabled={busy} aria-pressed={heroPolicy === opt.id}
                            onClick={() => { setHeroPolicy(opt.id); setAiImages([]); setUseAI(false) }}>{opt.label}</button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className={css.paramRow}>
                      <span>主角贴纸</span>
                      <button type="button" className={css.quiet} disabled={busy || draft.pinned === undefined}
                        onClick={() => configure({ pinned: undefined })}>
                        <Pin size={13}/>{draft.pinned === undefined ? '随机选取（可在原图点选）' : `已锁定第 ${draft.pinned + 1} 张 · 取消`}
                      </button>
                    </div>
                  )}

                  <label className={css.toggleRow}>
                    <input type="checkbox" checked={removeBadges} disabled={busy} onChange={e => setRemoveBadges(e.currentTarget.checked)} />
                    <span>自动清除 1688 红色「超值特惠」促销角标与水印</span>
                  </label>

                  <label className={css.notesBox}>
                    <span>补充要求（可选 · 用于 AI 重排）</span>
                    <input
                      aria-label="贴纸排版补充要求"
                      maxLength={240}
                      disabled={busy}
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="例如：把戴蝴蝶结那张放中间，四角留白更干净"
                    />
                  </label>
                </div>
              ) : draft.layout === 'stagger' && count > 1 ? (
                <div className={css.paramRow}>
                  <label>每行最多
                    <select aria-label="每行贴纸数" disabled={busy} value={draft.columns}
                      onChange={e => configure({ columns: Number(e.currentTarget.value) })}>
                      {Array.from({ length: Math.min(MAX_DIVISIONS, count) }, (_, i) => <option value={i + 1} key={i}>{i + 1} 张</option>)}
                    </select>
                  </label>
                </div>
              ) : (
                <small className={css.tip}>本机整格换位，100% 保留原始像素、英文文字与白边模切细节。</small>
              )}
            </div>
          )}

          {sheet && (
            <div className={css.dock}>
              {error ? <p className={css.error} role="alert">{error}</p> : null}
              {stacked ? (
                <>
                  <label className={css.countSlider}>
                    <span>AI 生成数量 <strong>{batchCount} 张</strong></span>
                    <input aria-label="AI 贴纸生成数量" type="range" min={1} max={4} step={1} disabled={busy}
                      value={batchCount} onChange={e => setBatchCount(Number(e.target.value))} />
                    <span className={css.ticks}><small>1张</small><small>4张</small></span>
                  </label>
                  <button type="button" className={css.primary} data-stack-generate="" disabled={busy || props.busy || aiTooLarge} onClick={() => { void askAI() }}>
                    {props.busy || working === 'ai'
                      ? <><LoaderCircle size={16} className={css.spin}/>AI 重排中…</>
                      : <><Sparkles size={16}/>AI 重新排版 · {batchCount} 张</>}
                  </button>
                  <small className={css.dockHint}>
                    {aiTooLarge ? '原图超过 10 MiB，请压缩后再用 AI 重排。' : '贴纸主图重排建议在顶部选用 GPT 生图模型，自动去 1688 角标并保持原画风。'}
                  </small>
                </>
              ) : (
                <>
                  <button type="button" className={css.primary}
                    disabled={busy || count < 2 || (draft.layout === 'grid' && !!local && count === 2)}
                    onClick={() => { void arrange(sheet, grid, draft, local) }}>
                    <Shuffle size={16}/>{actionLabel}
                  </button>
                  <div className={css.aiSubBar}>
                    <div>
                      <strong>需要更立体阴影 / 换构图？</strong>
                      <small>{aiTooLarge ? '超过 10 MiB 不可用 AI' : '可交由 AI（建议 GPT 生图）重排'}</small>
                    </div>
                    <button type="button" className={css.aiSubBtn}
                      disabled={busy || props.busy || aiTooLarge || (!!sourceShape && manual && !extra)}
                      onClick={() => { void askAI() }}>
                      <Sparkles size={14}/>{props.busy || working === 'ai' ? 'AI 处理中…' : 'AI 重排 1 张'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </aside>

        {/* 右侧主展示舞台：结果大图 + 对比原图 + 多图选稿 + 一键复制/下载 */}
        <article className={css.card}>
          <div className={css.header}>
            <h3>{historyView ? historyView.title : cover ? '商品主图结果' : '内容图排序结果'}</h3>
            {!historyView && aiImages.length > 0 && local && (
              <div className={css.tabs}>
                <button type="button" aria-pressed={!useAI} onClick={() => { setUseAI(false); setCompareOriginal(false) }}>本机无损</button>
                <button type="button" aria-pressed={useAI} onClick={() => { setUseAI(true); setCompareOriginal(false) }}>AI 重排</button>
              </div>
            )}
            {result && !(aiImages.length > 0 && local && !historyView) && (
              <span className={css.success} role="status">
                <Check size={14}/>{historyView || useAI ? `AI 重排 · ${activeAiList.length} 张` : draft.layout === 'grid' ? `本机已换位 ${count} 格` : `本机无损 · ${local?.count} 张`}
              </span>
            )}
            <div className={css.headerRight}>
              {result && compareSource && (
                <button type="button" className={css.chipBtn} aria-pressed={compareOriginal} onClick={() => setCompareOriginal(v => !v)}>
                  <Layers size={13}/>{compareOriginal ? '看结果' : '对比原图'}
                </button>
              )}
              {result && <button className={css.icon} type="button" aria-label="放大排序结果" title="放大排序结果" onClick={() => inspect(compareSource ? 1 + (useAI || historyView ? aiIndex : 0) : 0)}><Expand size={15}/></button>}
            </div>
          </div>

          <div className={css.stage}>
            {working === 'sorting' || working === 'ai' ? (
              <div className={css.wait} role="status">
                <LoaderCircle className={css.spin} size={26}/>
                <strong>{working === 'sorting' ? '正在本机重排贴纸…' : '正在用 AI 重新排版…'}</strong>
                <span>{working === 'ai' ? '保持原画风与白边模切质感，自动清理促销角标' : '原像素无损搬运，请稍候'}</span>
              </div>
            ) : shownUrl ? (
              <button className={css.result} type="button" onClick={() => inspect(compareOriginal ? 0 : (compareSource ? 1 + (useAI || historyView ? aiIndex : 0) : 0))} aria-label="查看排序大图">
                <img src={shownUrl} alt="排序结果" data-reorder-result="" />
                {compareOriginal && <span className={css.compareBadge}>原始原图</span>}
              </button>
            ) : stacked ? (
              <div className={css.composition} data-stack-guide="">
                <LayoutIcon layout={draft.layout} />
                <strong>{layoutLabels[draft.layout]} · 目标版式预览</strong>
                <span>左侧选好版式、密度与主角策略后，点击「AI 重新排版」即可生成全新主图（自动去除 1688 促销红标）。</span>
              </div>
            ) : (
              <div className={css.wait} role="status">
                <Grid2X2 size={26} />
                <strong>{changed ? '确认分格后即可重排' : '请先确认左侧分格线'}</strong>
                <span>{changed ? '拖动绿线微调后，点击左侧主按钮重排。' : sheet?.initial.warning ?? '调整行列数后再试一次。'}</span>
              </div>
            )}
          </div>

          <div className={css.resultFoot}>
            {(historyView || useAI) && activeAiList.length > 1 && (
              <div className={css.thumbs}>
                {activeAiList.map((img, i) => (
                  <button key={img.url} type="button" aria-label={`查看第 ${i + 1} 张排版结果`} aria-pressed={i === aiIndex && !compareOriginal}
                    onClick={() => { setAiIndex(i); setCompareOriginal(false) }}>
                    <img src={img.url} alt="" />
                  </button>
                ))}
              </div>
            )}
            <div className={css.resultActions}>
              <small className={css.metaText} title={activeAi?.metadata ? metadataHint(activeAi.metadata) : undefined}>
                {result
                  ? (historyView || useAI) && activeAi?.metadata
                    ? metadataLabel(activeAi.metadata)
                    : '本机无损 PNG · 无 AI 元数据'
                  : '支持在最左栏「AI 排版记录」随时回看历史结果'}
              </small>
              <div className={css.btnRow}>
                <button type="button" className={css.ghostBtn} disabled={!result || busy} onClick={() => { void copyResult() }}>
                  {copied ? <><Check size={14}/>已复制</> : <><Copy size={14}/>复制</>}
                </button>
                <button type="button" className={css.downloadBtn} disabled={!result || busy} onClick={() => { void save() }}>
                  <Download size={14}/>{working === 'saving' ? '正在保存…' : '下载图片'}
                </button>
                {(historyView || useAI) && activeAiList.length > 1 && (
                  <button type="button" className={css.ghostBtn} disabled={busy} onClick={() => { void saveAll() }}>
                    全部下载
                  </button>
                )}
              </div>
            </div>
          </div>
        </article>
      </div>
    )}

    {props.active && preview && <CreationImageViewer images={preview.images} index={preview.index} onIndex={index => setPreview({ ...preview, index })} onClose={() => setPreview(undefined)} />}
  </section>
}
