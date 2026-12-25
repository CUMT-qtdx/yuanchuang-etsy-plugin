import { useEffect, useRef, useState } from 'react'
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, Expand, ImagePlus, Layers,
  LoaderCircle, Minus, Palette, PencilLine, Plus, RotateCcw, Sparkles, Stamp, Upload, Wand2, X,
} from 'lucide-react'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import {
  defaultLeatherSettings, leatherBlankStyles, leatherColors, leatherDisplays, leatherEngraveTones,
  leatherMaterials, leatherModes, leatherProducts, leatherScenes, normalizeLeatherSettings, type LeatherSettings,
} from '../etsy/leather/options.ts'
import { LeatherBlankGlyph, LeatherBlueprintPreview } from '../etsy/leather/preview.tsx'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { BatchModeBar, CreativeListingPanel, CreativeSlotStrip, StudioFavoriteBar } from './CreativeExtras.tsx'
import { copyImageUrl } from './image-clipboard.ts'
import { SCENE_THUMBS } from './scene-thumbs.ts'
import { StudioProgressBar, stageToProgressPhase } from './StudioProgressBar.tsx'
import type { LeatherStudioProps, StudioRecord as RecordItem } from './creative-studio.ts'
import css from './leather-studio.module.css'

type SlotKind = 'base' | 'pattern'
interface References { base?: string; pattern?: string }

const newDesign = '__new__'
const fileTypes = ['image/jpeg', 'image/png', 'image/webp']
const quickRevisions = ['改为同色微凹无黑棕焦色', '礼盒扶正成左竖右正排布', '图案居中放大一点', '背景光线更温暖自然'] as const

const failure = (caught: unknown): string => caught instanceof Error && caught.message ? caught.message : '操作失败，请稍后重试'

function readPhoto(file: File): Promise<string> {
  if (!fileTypes.includes(file.type) || file.size > 10 * 1024 * 1024) return Promise.reject(new Error('请使用 10 MiB 以内的 JPG、PNG 或 WebP 图片'))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请换一张试试'))
    reader.readAsDataURL(file)
  })
}

async function draftPhoto(source?: string): Promise<string | undefined> {
  if (!source) return
  if (source.startsWith('data:')) return source
  const response = await fetch(source)
  if (!response.ok) throw new Error('无法读取参考图，请重新选择')
  const blob = await response.blob()
  if (blob.size > 10 * 1024 * 1024) throw new Error('参考图超过 10 MiB，请压缩后再试')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('参考图读取失败，请重新选择'))
    reader.readAsDataURL(blob)
  })
}

function LeatherReferenceSlot(props: {
  kind: SlotKind
  mode: LeatherSettings['mode']
  src?: string
  disabled: boolean
  onFiles: (files: File[]) => void
  onRemove: () => void
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const isBase = props.kind === 'base'
  const label = isBase
    ? (props.mode === 'redesign' ? '参考图' : '素皮胚原图')
    : '雕刻图案 / Logo'
  const subHint = isBase
    ? (props.mode === 'redesign' ? '传对标爆款图做改款' : '可选，不传则按下方固定款')
    : '自动去白底 · 纯激光烧灼'
  return <div className={css.slot} data-kind={props.kind} data-drag={drag} data-filled={!!props.src}
    onDragOver={event => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault(); event.stopPropagation()
      if (!props.disabled) setDrag(true)
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrag(false)
    }}
    onDrop={event => {
      event.preventDefault(); event.stopPropagation(); setDrag(false)
      if (!props.disabled) props.onFiles([...event.dataTransfer.files])
    }}>
    <input type="file" hidden ref={input} aria-label={label} accept={fileTypes.join(',')} disabled={props.disabled}
      onChange={event => { props.onFiles([...event.target.files ?? []]); event.target.value = '' }} />
    <button type="button" className={css.upload} disabled={props.disabled} onClick={() => input.current?.click()}
      title={isBase ? '支持全工作区直接拖入 / 点击 / Ctrl+V' : '上传黑白线稿、徽章、花体字母或 Logo 图'}>
      {props.src ? <img src={props.src} alt={label} /> : isBase ? <ImagePlus size={20} /> : <Stamp size={19} />}
      <span>
        <strong>{props.src ? '更换' : ''}{label}{!props.src && (props.mode === 'blank' || !isBase) && <small> · 可选</small>}</strong>
        <small>{subHint}</small>
      </span>
    </button>
    {props.src && (
      <button type="button" className={css.remove} aria-label={'移除' + label} title={'移除' + label}
        disabled={props.disabled} onClick={props.onRemove}>
        <X size={13} strokeWidth={2.5} />
      </button>
    )}
  </div>
}

export function LeatherStudio(props: LeatherStudioProps): React.JSX.Element {
  const [settings, setSettings] = useState<LeatherSettings>(defaultLeatherSettings)
  const [refs, setRefs] = useState<References>({})
  const [selected, setSelected] = useState(''), [index, setIndex] = useState(0)
  const [lightbox, setLightbox] = useState(false)
  const [reading, setReading] = useState(false), [submitting, setSubmitting] = useState(false), [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reviseText, setReviseText] = useState(''), [revising, setRevising] = useState(false)
  const [compareBefore, setCompareBefore] = useState(false), [beforeUrl, setBeforeUrl] = useState<string>()
  const [error, setError] = useState(''), [finished, setFinished] = useState<RecordItem>()
  const [dimensions, setDimensions] = useState<{ url: string; width: number; height: number }>()
  const [roomDrag, setRoomDrag] = useState(false)
  const [batchMode, setBatchMode] = useState<CreativeBatchMode>('standard')
  const [suiteScenes, setSuiteScenes] = useState<string[]>(['rustic_wood', 'warm_stone', 'suitcase', 'flat_map'])
  const [skuColors, setSkuColors] = useState<string[]>(['caramel', 'forest', 'burgundy', 'charcoal'])
  const [compareModelA, setCompareModelA] = useState<{ channelId: string; model: string } | undefined>(() => {
    if (props.currentModel?.model) return props.currentModel
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    return flat[0]
  })
  const [compareModel, setCompareModel] = useState<{ channelId: string; model: string } | undefined>(() => {
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    const a = props.currentModel?.model ? props.currentModel : flat[0]
    return flat.find(item => !(item.channelId === a?.channelId && item.model === a?.model)) ?? flat[1] ?? flat[0]
  })
  const [retryingId, setRetryingId] = useState('')
  const [listingBusy, setListingBusy] = useState(false)
  const [listingError, setListingError] = useState('')
  const [showBlueprint, setShowBlueprint] = useState(false)

  useEffect(() => {
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    if (!flat.length) return
    const nextA = props.currentModel?.model && flat.some(item => item.channelId === props.currentModel!.channelId && item.model === props.currentModel!.model)
      ? props.currentModel
      : (compareModelA?.model ? compareModelA : flat[0])
    if (nextA && (!compareModelA?.model || (props.currentModel?.model && (props.currentModel.model !== compareModelA.model || props.currentModel.channelId !== compareModelA.channelId)))) {
      setCompareModelA(nextA)
    }
    if (!compareModel?.model || (nextA && compareModel.channelId === nextA.channelId && compareModel.model === nextA.model)) {
      const alt = flat.find(item => !(item.channelId === nextA?.channelId && item.model === nextA?.model)) ?? flat[1] ?? flat[0]
      if (alt) setCompareModel(alt)
    }
  }, [props.channels, props.currentModel?.channelId, props.currentModel?.model])

  const operation = useRef(0), touched = useRef(false), generating = useRef(false)
  const opened = useRef<{ id: string }>()
  const material = leatherMaterials(settings), latest = props.history[0]
  const record = selected === newDesign ? undefined : props.history.find(item => item.id === selected) ?? (finished?.id === selected ? finished : latest)
  const allSlots = record?.slots?.length
    ? record.slots
    : (record?.images ?? []).map((img, i) => ({
        id: img.id ?? `${record?.id ?? 'leather'}-${i}`,
        index: i,
        status: 'completed' as const,
        url: img.url,
        label: img.label,
        model: img.model,
        quality: img.quality,
        durationMs: img.durationMs,
        metadata: img.metadata,
      }))
  const selectedSlot = allSlots[index] ?? allSlots[0]
  const pic = selectedSlot?.url
    ? { id: selectedSlot.id, url: selectedSlot.url, label: selectedSlot.label, model: selectedSlot.model, quality: selectedSlot.quality, durationMs: selectedSlot.durationMs, metadata: selectedSlot.metadata }
    : (record?.images[index] ?? record?.images[0])
  const compareSource = beforeUrl ?? record?.subject ?? refs.base
  const displayedUrl = compareBefore && compareSource ? compareSource : pic?.url
  const actual = dimensions && displayedUrl === dimensions.url ? dimensions : undefined

  const activePending = record?.pending ? record : undefined
  const pending = !!activePending || submitting || revising
  const livePhase = activePending?.progress ? stageToProgressPhase(activePending.progress.phase) : 'submitted'
  const liveTotal = activePending?.progress?.total ?? (revising ? 1 : batchMode === 'suite' ? suiteScenes.length : batchMode === 'multi-color-sku' ? skuColors.length : batchMode === 'ab-compare' ? 2 : settings.count)
  const liveDone = activePending?.progress?.done ?? 0
  const liveQueuePos = activePending?.progress?.queuePosition
  const busy = props.busy || submitting || revising || reading
  const needsBaseForRedesign = settings.mode === 'redesign' && !refs.base
  const canSubmit = !needsBaseForRedesign && !busy && !pending
  const canRevise = !!pic && !!reviseText.trim() && !busy && !pending
  const cleanPart = (s: string): string => s.replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 14)
  const previews = record?.images.map((image, i) => ({
    id: record.id + '_' + i,
    src: image.url,
    title: [record.title, image.label || `第 ${i + 1} 张`].filter(Boolean).join(' · '),
    downloadName: ['皮革', cleanPart(material.product.label), cleanPart(image.label || material.color.label), cleanPart(material.scene.label), String(i + 1)].filter(Boolean).join('-'),
  })) ?? []
  const activeCopy = pic && record?.creativeCopies ? record.creativeCopies[pic.id] : undefined

  function reuse(item: RecordItem): void {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(item.id); setSettings(normalizeLeatherSettings({ ...item.leatherSettings, ratio: '1:1' }))
    setRefs({ base: item.subject, pattern: item.craft }); setIndex(0); setError('')
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    props.onSelectRecord?.(item.id)
  }

  useEffect(() => {
    if (props.active && !props.openRecord && latest && !touched.current) reuse(latest)
  }, [props.active, props.openRecord, latest])
  useEffect(() => () => { operation.current++ }, [])
  useEffect(() => { if (!props.active) { setLightbox(false); setRoomDrag(false) } }, [props.active])

  const change = (patch: Partial<LeatherSettings>): void => {
    touched.current = true
    setSettings(previous => ({ ...previous, ...patch, ratio: '1:1' }))
    setError('')
  }

  const load = async (kind: SlotKind, files: File[]): Promise<void> => {
    const photos = files.filter(file => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name))
    if (!photos.length || busy) return
    touched.current = true
    const token = ++operation.current
    setReading(true); setError('')
    try {
      // 全区同时拖入 2 张图时自动分配：第 1 张入素胚/参考图，第 2 张入雕刻图案/Logo
      if (photos.length >= 2) {
        const [u1, u2] = await Promise.all([readPhoto(photos[0]), readPhoto(photos[1])])
        await Promise.all([u1, u2].map(url => new Promise<void>((res, rej) => {
          const img = new Image(); img.onload = () => res(); img.onerror = () => rej(new DOMException('decode')); img.src = url
        })))
        if (operation.current !== token) return
        setRefs({ base: u1, pattern: u2 })
        setSettings(prev => ({
          ...prev,
          blankStyle: prev.mode === 'blank' ? 'follow_upload' : prev.blankStyle,
          color: 'keep',
        }))
        return
      }
      const url = await readPhoto(photos[0])
      const picture = new Image()
      picture.src = url
      await picture.decode()
      if (operation.current !== token) return
      setRefs(previous => ({ ...previous, [kind]: url }))
      // 上传素胚原图或参考图时，默认智能锁定原图皮色（素胚模式同步选「按上传素胚原样」）
      if (kind === 'base') {
        setSettings(prev => ({
          ...prev,
          blankStyle: prev.mode === 'blank' ? 'follow_upload' : prev.blankStyle,
          color: 'keep',
        }))
      }
    } catch (caught) {
      if (operation.current === token) setError(caught instanceof DOMException ? '无法打开这张图片，请换一张试试' : failure(caught))
    } finally { if (operation.current === token) setReading(false) }
  }

  // 全工作区智能拖放目标：若素胚/参考图为空先落主槽，主槽已有且图案为空则自动落图案槽
  const autoDropKind: SlotKind = !refs.base ? 'base' : !refs.pattern ? 'pattern' : 'base'
  const autoDropLabel = autoDropKind === 'base'
    ? (settings.mode === 'redesign' ? '参考图' : '素皮胚原图')
    : '雕刻图案 / Logo'

  useEffect(() => {
    if (!props.active || lightbox || busy) return
    const paste = (event: ClipboardEvent): void => {
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : undefined
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return
      const photos = [...event.clipboardData?.files ?? []].filter(file => file.type.startsWith('image/'))
      if (!photos.length) return
      event.preventDefault(); event.stopPropagation()
      const kind: SlotKind = target?.closest('[data-kind="pattern"]') ? 'pattern' : autoDropKind
      void load(kind, photos)
    }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [props.active, lightbox, busy, autoDropKind])

  const submit = async (): Promise<void> => {
    if (generating.current || !canSubmit) return
    generating.current = true; touched.current = true
    setSubmitting(true); setError(''); setIndex(0); setSelected(newDesign); setFinished(undefined)
    setBeforeUrl(undefined); setCompareBefore(false)
    try {
      const [base, pattern] = await Promise.all([draftPhoto(refs.base), draftPhoto(refs.pattern)])
      const result = await props.generate({
        settings: normalizeLeatherSettings({ ...settings, ratio: '1:1' }),
        batchMode,
        ...(batchMode === 'suite' ? { suiteScenes } : {}),
        ...(batchMode === 'multi-color-sku' ? { skuColors } : {}),
        ...(batchMode === 'ab-compare' && compareModelA ? { compareModelA } : {}),
        ...(batchMode === 'ab-compare' && compareModel ? { compareModel } : {}),
        ...(base ? { subject: base } : {}),
        ...(pattern ? { craft: pattern } : {}),
      })
      setFinished(result); setSelected(result.id); setShowBlueprint(false)
    } catch (caught) {
      setError(failure(caught))
    } finally {
      generating.current = false; setSubmitting(false)
    }
  }

  const revise = async (): Promise<void> => {
    if (generating.current || !canRevise || !pic) return
    const instruction = reviseText.trim()
    const baseUrl = pic.url
    generating.current = true; touched.current = true
    setRevising(true); setError('')
    try {
      const baseDataUrl = await draftPhoto(baseUrl)
      if (!baseDataUrl) throw new Error('无法读取当前成品图，请重新选择')
      const result = await props.generate({
        settings: normalizeLeatherSettings({ ...settings, ratio: '1:1', count: 1 }),
        subject: baseDataUrl,
        reviseInstruction: instruction,
      })
      setBeforeUrl(baseUrl); setCompareBefore(false)
      setFinished(result); setSelected(result.id); setIndex(0); setReviseText('')
    } catch (caught) {
      setError(failure(caught))
    } finally {
      generating.current = false; setRevising(false)
    }
  }

  const download = async (): Promise<void> => {
    if (!pic || downloading) return
    setDownloading(true); setError('')
    try { await props.download(pic.url, previews[index]?.downloadName || '皮革雕刻') }
    catch (caught) { setError(failure(caught)) }
    finally { setDownloading(false) }
  }

  const downloadAll = async (): Promise<void> => {
    if (!previews.length || downloading) return
    setDownloading(true); setError('')
    try {
      if (props.downloadBatch) await props.downloadBatch(previews.map(item => ({ url: item.src, name: item.downloadName })))
      else for (const item of previews) await props.download(item.src, item.downloadName)
    } catch (caught) { setError(failure(caught)) }
    finally { setDownloading(false) }
  }

  const copyCurrent = async (): Promise<void> => {
    if (!displayedUrl) return
    setError('')
    try {
      await copyImageUrl(displayedUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch (caught) { setError(failure(caught)) }
  }

  const reset = (): void => {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(newDesign); setFinished(undefined)
    setSettings(defaultLeatherSettings); setRefs({}); setError(''); setIndex(0)
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    setBatchMode('standard'); setListingError(''); setShowBlueprint(false)
    props.onSelectRecord?.('')
  }

  const handleRetrySlot = async (imageId: string): Promise<void> => {
    if (!record || !props.retrySlot || retryingId) return
    setRetryingId(imageId); setError('')
    try {
      const next = await props.retrySlot(record.id, imageId)
      setFinished(next)
    } catch (caught) { setError(failure(caught)) }
    finally { setRetryingId('') }
  }

  const handleGenerateListing = async (): Promise<void> => {
    if (!record || !pic || !props.generateListing || listingBusy) return
    setListingBusy(true); setListingError('')
    try {
      const next = await props.generateListing(record.id, pic.id)
      setFinished(next)
    } catch (caught) { setListingError(failure(caught)) }
    finally { setListingBusy(false) }
  }

  useEffect(() => {
    const command = props.openRecord
    if (!props.active || submitting || revising || !command || opened.current === command) return
    if (command.id && !props.history.some(item => item.id === command.id)) return
    opened.current = command
    if (command.id) {
      const item = props.history.find(entry => entry.id === command.id)
      if (item) reuse(item)
    } else reset()
  }, [props.active, props.openRecord, props.history, submitting, revising])

  const totalPics = record?.images.length ?? 0
  const stepImage = (delta: -1 | 1): void => {
    if (totalPics < 2) return
    setCompareBefore(false)
    setIndex(cur => (cur + delta + totalPics) % totalPics)
  }

  return <section
    className={css.studio}
    data-leather-studio=""
    data-file-drag={roomDrag ? 'true' : undefined}
    aria-label="皮革雕刻工作台"
    onDragOver={event => {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return
      event.preventDefault(); event.stopPropagation()
      event.dataTransfer.dropEffect = busy ? 'none' : 'copy'
      if (!busy) setRoomDrag(true)
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setRoomDrag(false)
    }}
    onDrop={event => {
      event.preventDefault(); event.stopPropagation(); setRoomDrag(false)
      if (!busy) void load(autoDropKind, [...event.dataTransfer.files])
    }}
  >
    {roomDrag && (
      <div className={css.dropOverlay} aria-hidden="true">
        <div className={css.dropOverlayCard}>
          <Upload size={26} />
          <strong>松开鼠标导入到「{autoDropLabel}」</strong>
          <span>一次拖 2 张自动分入素胚与图案 · 拖到右侧指定槽位可单独替换</span>
        </div>
      </div>
    )}

    <div className={css.layout}>
      {/* 中央聚焦主画布舞台 */}
      <div className={css.stageCol}>
        <div className={css.stage}>
          <div className={css.stageTop}>
            <div className={css.stageTitleGroup}>
              <span className={css.breadcrumb}>皮革雕刻 / 我的皮革雕刻</span>
              <h2 className={css.stageTitle}>{record?.title || '新建皮革激光雕刻'}</h2>
            </div>
            <div className={css.stageActions}>
              {pic && (
                <button type="button" className={css.chipButton} aria-pressed={showBlueprint} onClick={() => setShowBlueprint(v => !v)}>
                  {showBlueprint ? '看成品图' : '素胚示意'}
                </button>
              )}
              {pic && compareSource && (
                <button type="button" className={css.chipButton} aria-pressed={compareBefore} onClick={() => setCompareBefore(v => !v)}>
                  <Layers size={13} />{compareBefore ? '看成品' : beforeUrl ? '对比修改前' : '对比原图'}
                </button>
              )}
              {pic && <button type="button" onClick={() => setLightbox(true)} className={css.ghostBtn}><Expand size={14} />看大图</button>}
              {pic && (
                <button type="button" className={css.ghostBtn} onClick={() => { void copyCurrent() }} disabled={busy}>
                  {copied ? <><Check size={14} />已复制</> : <><Copy size={14} />复制</>}
                </button>
              )}
              {pic && (
                <button type="button" className={css.download} disabled={downloading} onClick={() => { void download() }}>
                  <Download size={14} />{downloading ? '下载中' : '下载'}
                </button>
              )}
              {previews.length > 1 && (
                <button type="button" className={css.ghostBtn} disabled={downloading} onClick={() => { void downloadAll() }}>
                  全部下载
                </button>
              )}
            </div>
          </div>

          {pending && !pic ? (
            <div className={css.progressStage}>
              <StudioProgressBar
                theme="leather"
                mode="direct"
                variant="card"
                phase={livePhase}
                runKey={activePending?.id ?? `leather-submit-${operation.current}`}
                startedAt={activePending?.progress?.startedAt}
                badge={liveTotal > 1 ? `已完成 ${liveDone} / ${liveTotal} 张` : `${material.product.label} · ${material.scene.label}`}
                model={activePending?.progress?.model}
                done={liveDone}
                total={liveTotal}
                queuePosition={liveQueuePos}
                stages={activePending?.progress?.stages}
              />
            </div>
          ) : pic && record && !showBlueprint ? (
            <>
              {pending && (
                <div className={css.progressBanner}>
                  <StudioProgressBar
                    theme="leather"
                    mode="direct"
                    variant="banner"
                    phase={livePhase}
                    runKey={activePending?.id ?? `leather-revise-${operation.current}`}
                    startedAt={activePending?.progress?.startedAt}
                    badge={revising ? '局部精修' : `已完成 ${liveDone} / ${liveTotal} 张`}
                    model={activePending?.progress?.model}
                    done={liveDone}
                    total={liveTotal}
                    queuePosition={liveQueuePos}
                    stages={activePending?.progress?.stages}
                  />
                </div>
              )}
              <div className={css.canvasWrap}>
                {totalPics > 1 && (
                  <button type="button" className={`${css.navArrow} ${css.navPrev}`} aria-label="上一张皮革成品" onClick={() => stepImage(-1)}>
                    <ChevronLeft size={18} />
                  </button>
                )}
                <button type="button" className={css.result} onClick={() => setLightbox(true)} aria-label="预览皮革成品大图">
                  <img key={displayedUrl} src={displayedUrl} alt={record.title + '，第 ' + (index + 1) + ' 张'}
                    onLoad={event => setDimensions({ url: displayedUrl!, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
                  {compareBefore && compareSource && <span className={css.compareBadge}>{beforeUrl ? '修改前成品' : '原始图片'}</span>}
                </button>
                {totalPics > 1 && (
                  <button type="button" className={`${css.navArrow} ${css.navNext}`} aria-label="下一张皮革成品" onClick={() => stepImage(1)}>
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className={css.placeholder}>
              {refs.base || refs.pattern ? (
                <>
                  <div className={css.previewRow}>
                    {refs.base && (
                      <figure className={css.previewFig}>
                        <img className={css.previewRef} src={refs.base} alt={settings.mode === 'redesign' ? '已上传参考图' : '已上传素皮胚原图'} />
                        <figcaption>{settings.mode === 'redesign' ? '参考图' : '素皮胚原图'}</figcaption>
                      </figure>
                    )}
                    {refs.pattern && (
                      <figure className={css.previewFig}>
                        <img className={css.previewRef} src={refs.pattern} alt="已上传雕刻图案" />
                        <figcaption>雕刻图案 / Logo</figcaption>
                      </figure>
                    )}
                  </div>
                  <strong>图片已就绪 · 选好款式与场景即可出图</strong>
                  <span>全系列纯激光深色烧灼雕刻（禁用烫金/烫银），直接拖入任意位置即可更换图片</span>
                </>
              ) : (
                <>
                  <LeatherBlueprintPreview settings={settings} />
                  <strong>直接拖入素皮胚 / 参考图或图案 Logo，一键生成 Etsy 激光雕刻主图</strong>
                  <span>上方示意实时对应所选素胚款式、皮色与礼盒结构（款 A/B/C/D 一目了然）</span>
                </>
              )}
              <div className={css.pills}>
                <span>{material.mode.label}</span>
                <span>{material.product.label}</span>
                <span>{material.display.label}</span>
                <span>{material.scene.label}</span>
                <span>纯激光烧灼 · 无烫金</span>
              </div>
            </div>
          )}

          {record && allSlots.length > 0 && (
            <CreativeSlotStrip
              slots={allSlots}
              selectedSlotIndex={Math.min(index, Math.max(0, allSlots.length - 1))}
              itemNoun="皮革成品"
              onSelect={i => { setCompareBefore(false); setShowBlueprint(false); setIndex(i) }}
              onRetrySlot={props.retrySlot ? id => { void handleRetrySlot(id) } : undefined}
              retryingId={retryingId}
              metaExtra={
                <>
                  {pic ? <small title={metadataHint(pic.metadata)}>{metadataLabel(pic.metadata)}</small> : null}
                  {actual ? <small data-leather-actual-size="">实际尺寸 {actual.width} × {actual.height}</small> : null}
                </>
              }
            />
          )}
        </div>

        {pic && record && props.generateListing && (
          <CreativeListingPanel
            copy={activeCopy}
            loading={listingBusy}
            error={listingError}
            disabled={busy || pending}
            onGenerate={() => { void handleGenerateListing() }}
          />
        )}

        {pic && (
          <section className={css.reviseCard} aria-label="继续修改当前成品">
            <div className={css.heading}>
              <h3><Wand2 size={16} />继续修改当前成品</h3>
            </div>
            <div className={css.quickChips}>
              {quickRevisions.map(text => (
                <button key={text} type="button" disabled={busy} onClick={() => setReviseText(prev => prev ? `${prev}，${text}` : text)}>
                  + {text}
                </button>
              ))}
            </div>
            <div className={css.reviseRow}>
              <input
                aria-label="皮革修改要求"
                value={reviseText}
                maxLength={400}
                disabled={busy}
                onChange={event => setReviseText(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && canRevise) void revise() }}
                placeholder="例如：把刻痕再加深一点、换成森林墨绿皮料，或把右侧文字居中对齐"
              />
              <button type="button" className={css.reviseBtn} disabled={!canRevise} onClick={() => { void revise() }}>
                {revising ? <><LoaderCircle size={14} className={css.spin} />修改中…</> : '修改这张图'}
              </button>
            </div>
          </section>
        )}
      </div>

      {/* 右侧创作设置面板 + 底部固定模型/清晰度/数量/暖橙主按钮区 */}
      <aside className={css.panelCol} aria-label="皮革雕刻创作设置">
        <div className={css.panelHeader}>
          <h3>创作设置</h3>
          <button className={css.textButton} type="button" onClick={reset} disabled={submitting || revising}>
            <RotateCcw size={13} />清空重来
          </button>
        </div>

        <div className={css.formScroll}>
          <fieldset className={css.form} aria-label="皮革雕刻设置" disabled={submitting || revising}>
            {/* 1. 工作模式 */}
            <div className={css.section}>
              <div className={css.modeTabs} role="group" aria-label="皮革创作模式">
                {leatherModes.map(mode => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={settings.mode === mode.id}
                    title={mode.hint}
                    onClick={() => change({
                      mode: mode.id,
                      ...(mode.id === 'blank' && refs.base ? { blankStyle: 'follow_upload' } : {}),
                    })}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. 图片与雕刻文字 */}
            <div className={css.section}>
              <div className={css.heading}>
                <h4><ImagePlus size={15} />素材与图案（支持整页拖入）</h4>
              </div>
              <div className={css.pair}>
                {(['base', 'pattern'] as const).map(kind => (
                  <LeatherReferenceSlot
                    key={kind}
                    kind={kind}
                    mode={settings.mode}
                    src={refs[kind]}
                    disabled={busy}
                    onFiles={files => { void load(kind, files) }}
                    onRemove={() => { setRefs(prev => ({ ...prev, [kind]: undefined })); setError('') }}
                  />
                ))}
              </div>
              {reading ? <small className={css.note}>正在读取图片…</small> : null}
              <StudioFavoriteBar
                scope="leather"
                disabled={busy}
                slots={[
                  { key: 'base', label: settings.mode === 'redesign' ? '参考图' : '素皮胚', src: refs.base },
                  { key: 'pattern', label: '图案Logo', src: refs.pattern },
                ]}
                onApply={(slotKey, dataUrl) => {
                  touched.current = true
                  setRefs(prev => ({ ...prev, [slotKey]: dataUrl }))
                  if (slotKey === 'base') {
                    setSettings(prev => ({ ...prev, blankStyle: prev.mode === 'blank' ? 'follow_upload' : prev.blankStyle, color: 'keep' }))
                  }
                }}
              />
              <label className={css.field}>
                <span>激光雕刻文字（可选）</span>
                <input
                  aria-label="激光雕刻文字"
                  maxLength={80}
                  value={settings.engravingText}
                  placeholder="例如：NORTHLINE、J.D、Emma（不填则按上传图案雕刻）"
                  onChange={event => change({ engravingText: event.target.value })}
                />
              </label>
            </div>

            {/* 3. 产品款式、素胚结构与展示方式 */}
            <div className={css.section}>
              <div className={css.heading}>
                <h4><Stamp size={15} />款式与展示</h4>
              </div>
              <div className={css.choice3} role="group" aria-label="皮革产品款式">
                {leatherProducts.map(item => (
                  <button key={item.id} type="button" aria-pressed={settings.product === item.id}
                    title={item.hint}
                    onClick={() => change({
                      product: item.id,
                      ...(item.id === 'travel_set' && settings.scene === 'rustic_wood' ? { scene: 'oak_giftbox' } : {}),
                    })}>
                    {item.label}
                  </button>
                ))}
              </div>

              <div className={css.subBlock}>
                <div className={css.label}><strong>展示方式</strong></div>
                <div className={css.choice2} role="group" aria-label="皮革展示方式">
                  {leatherDisplays.map(item => (
                    <button key={item.id} type="button" aria-pressed={settings.display === item.id}
                      title={item.hint}
                      onClick={() => change({ display: item.id })}>
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={css.subBlock}>
                <div className={css.label}><strong>刻痕色调</strong><small>{material.engraveTone.label}</small></div>
                <div className={css.choice3} role="group" aria-label="激光刻痕色调">
                  {leatherEngraveTones.map(item => (
                    <button key={item.id} type="button" aria-pressed={settings.engraveTone === item.id}
                      title={item.hint}
                      onClick={() => change({ engraveTone: item.id })}>
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className={css.subBlock}>
                <div className={css.label}><strong>素胚款式</strong><small>{material.blankStyle.short}</small></div>
                <div className={css.blankGrid} role="group" aria-label="素胚固定结构">
                  {leatherBlankStyles.map(style => (
                    <button
                      key={style.id}
                      type="button"
                      className={css.blankBtn}
                      aria-pressed={settings.blankStyle === style.id}
                      title={style.hint}
                      onClick={() => change({ blankStyle: style.id })}
                    >
                      <span className={css.blankIcon}><LeatherBlankGlyph id={style.id} /></span>
                      <span>{style.short}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. 皮料颜色 */}
            <div className={css.section}>
              <div className={css.heading}>
                <h4><Palette size={15} />皮料颜色</h4>
                <small>{settings.display === 'multi_color' ? `主推：${material.color.label}` : material.color.label}</small>
              </div>
              <div className={css.colorGrid} role="group" aria-label="皮料颜色">
                {leatherColors.map(color => (
                  <button
                    key={color.id}
                    type="button"
                    className={css.colorChip}
                    aria-pressed={settings.color === color.id}
                    onClick={() => change({ color: color.id })}
                  >
                    {color.swatch
                      ? <i className={css.colorDot} style={{ background: color.swatch }} aria-hidden="true" />
                      : <i className={css.colorAuto} aria-hidden="true" />}
                    <span>{color.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 5. 拍摄场景 */}
            <div className={css.section}>
              <div className={css.heading}>
                <h4>拍摄场景</h4>
                <small>{material.scene.label}</small>
              </div>
              <div className={css.sceneGrid} role="group" aria-label="皮革拍摄场景">
                {leatherScenes.map(scene => (
                  <button key={scene.id} type="button" className={css.sceneCard}
                    aria-pressed={settings.scene === scene.id}
                    onClick={() => change({ scene: scene.id })}>
                    <span className={css.swatch} data-leather-scene={scene.id}>
                      <img src={SCENE_THUMBS.leather[scene.id]} alt="" className={css.sceneImg} />
                      <span className={css.sceneTag}>{scene.badge}</span>
                    </span>
                    <span className={css.sceneText}>
                      <strong>{scene.label}</strong>
                      <small>{scene.hint}</small>
                    </span>
                    {settings.scene === scene.id && <i className={css.tick}><Check size={10} strokeWidth={3} /></i>}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={css.customSceneBtn}
                aria-pressed={settings.scene === 'custom'}
                onClick={() => change({ scene: 'custom' })}
              >
                <PencilLine size={12} />自定义背景（自由填写拍摄环境）
              </button>
              {settings.scene === 'custom' && (
                <textarea
                  aria-label="皮革自定义背景"
                  maxLength={300}
                  rows={2}
                  value={settings.customScene ?? ''}
                  disabled={submitting || revising}
                  placeholder="例如：平铺在深绿绒布礼盒旁，搭配复古车票与暖黄台灯侧光"
                  onChange={event => change({ customScene: event.target.value })}
                />
              )}

              <label className={css.field}>
                <span>补充要求（可选）</span>
                <textarea
                  aria-label="皮革补充要求"
                  maxLength={400}
                  rows={2}
                  value={settings.notes}
                  disabled={submitting || revising}
                  placeholder="例如：多色平铺配焦糖棕+墨绿+酒红+深蓝；或图案缩小放在右下角"
                  onChange={event => change({ notes: event.target.value })}
                />
              </label>
            </div>
          </fieldset>
        </div>

        <div className={css.generateDock}>
          {error || record?.error ? <div className={css.alert} role="alert">{error || record?.error}</div> : null}
          {props.modelDock ? <div className={css.modelSlot}>{props.modelDock}</div> : null}
          <BatchModeBar
            mode={batchMode}
            onModeChange={setBatchMode}
            suiteOptions={leatherScenes}
            suiteScenes={suiteScenes}
            onSuiteScenesChange={setSuiteScenes}
            allowMultiColor
            skuColors={skuColors}
            onSkuColorsChange={setSkuColors}
            channels={props.channels}
            compareModelA={compareModelA}
            onCompareModelAChange={setCompareModelA}
            compareModel={compareModel}
            onCompareModelChange={setCompareModel}
            disabled={submitting || revising}
          />
          {batchMode === 'standard' && (
          <div className={css.countBlock}>
            <div className={css.countHeader}>
              <span>生成数量</span>
              <div className={css.stepper}>
                <button type="button" aria-label="减少皮革数量" disabled={submitting || revising || settings.count <= 1}
                  onClick={() => change({ count: Math.max(1, settings.count - 1) })}>
                  <Minus size={12} />
                </button>
                <strong>{settings.count} 张</strong>
                <button type="button" aria-label="增加皮革数量" disabled={submitting || revising || settings.count >= 4}
                  onClick={() => change({ count: Math.min(4, settings.count + 1) })}>
                  <Plus size={12} />
                </button>
              </div>
            </div>
            <input
              aria-label="皮革生成数量"
              type="range"
              min={1}
              max={4}
              step={1}
              disabled={submitting || revising}
              value={settings.count}
              onChange={event => change({ count: Number(event.target.value) })}
            />
          </div>
          )}
          <button type="button" className={css.primary} data-leather-generate="" onClick={() => { void submit() }} disabled={!canSubmit}>
            {pending
              ? <><LoaderCircle size={17} className={css.spin} />{revising ? '正在修改皮革图…' : '正在激光雕刻生图…'}</>
              : needsBaseForRedesign
                ? <><ImagePlus size={16} />请先拖入一张参考图</>
                : batchMode === 'suite'
                  ? <><Sparkles size={17} />一键出 {suiteScenes.length} 场景套图</>
                  : batchMode === 'multi-color-sku'
                    ? <><Sparkles size={17} />批量生成 {skuColors.length} 色 SKU</>
                    : batchMode === 'ab-compare'
                      ? <><Sparkles size={17} />双模型 A/B 对比 · 2 张</>
                      : <><Sparkles size={17} />生成皮革雕刻 · {settings.count} 张</>}
          </button>
        </div>
      </aside>
    </div>

    {props.active && lightbox && previews.length > 0 && (
      <CreationImageViewer images={previews} index={index} onIndex={setIndex} onClose={() => setLightbox(false)} />
    )}
  </section>
}
