import { memo, useEffect, useRef, useState } from 'react'
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, Expand, ImagePlus, Layers, LoaderCircle,
  Minus, PencilLine, Plus, RotateCcw, SlidersHorizontal, Sparkles, SwatchBook, Upload, Wand2, X,
} from 'lucide-react'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import {
  defaultHoopSettings, hoopAccents, hoopBows, hoopCrops, hoopDisplays, hoopFabrics, hoopMaterials,
  hoopScenesForDisplay, hoopShapes, hoopSizeModes, hoopStyles, isHoopSceneAllowedForDisplay,
  normalizeHoopSettings, type HoopSettings,
} from '../etsy/hoop/options.ts'
import { BowSwatch, FabricSwatch, HoopPreview } from '../etsy/hoop/preview.tsx'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { BatchModeBar, CreativeListingPanel, CreativeSlotStrip, StudioFavoriteBar } from './CreativeExtras.tsx'
import { StudioProgressBar, stageToProgressPhase } from './StudioProgressBar.tsx'
import type { CreativeStudioProps } from './creative-studio.ts'
import { copyImageUrl } from './image-clipboard.ts'
import { SCENE_THUMBS } from './scene-thumbs.ts'
import css from './hoop-studio.module.css'

type RecordItem = CreativeStudioProps['history'][number]
type Place = 'subject' | 'craft'
type References = Partial<Record<Place, string>>
const Sample = memo(HoopPreview)
const newDesign = '__new_hoop__'
const fileTypes = ['image/jpeg', 'image/png', 'image/webp']
const failure = (error: unknown): string => error instanceof Error ? error.message : '处理失败，请重试'
const MAX_MULTI_SUBJECTS = 9
const quickRevisions = ['蝴蝶结压低遮住金属环', '针毡再平实柔和些', '多框大小错落更自然', '背景光线更自然']

/** 多框组合时，将 2～9 张主体图拼成一张高清白底编号参考板（#1..#N），保证任何上游模型都能 100% 完整看清全部主体。 */
async function composeMultiSubjectSheet(sources: string[]): Promise<string> {
  const images = await Promise.all(sources.map(src => new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('部分主体图无法解码，请重新选择'))
    img.src = src
  })))
  const n = images.length
  const cols = n <= 2 ? 2 : n <= 4 ? 2 : 3
  const rows = Math.ceil(n / cols)
  const cell = n <= 4 ? 760 : 620
  const pad = 26
  const header = 42
  const canvas = document.createElement('canvas')
  canvas.width = cols * cell
  canvas.height = rows * cell
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器画布不可用，无法合并多主体参考图')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  images.forEach((img, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const x0 = col * cell
    const y0 = row * cell
    ctx.strokeStyle = '#e5e0d6'
    ctx.lineWidth = 2
    ctx.strokeRect(x0 + 6, y0 + 6, cell - 12, cell - 12)
    const boxW = cell - pad * 2
    const boxH = cell - pad * 2 - header
    const ratio = Math.min(boxW / Math.max(1, img.naturalWidth), boxH / Math.max(1, img.naturalHeight))
    const drawW = Math.round(img.naturalWidth * ratio)
    const drawH = Math.round(img.naturalHeight * ratio)
    const dx = x0 + Math.round((cell - drawW) / 2)
    const dy = y0 + header + pad + Math.round((boxH - drawH) / 2)
    ctx.drawImage(img, dx, dy, drawW, drawH)
    ctx.fillStyle = '#1d4d3e'
    ctx.fillRect(x0 + 16, y0 + 14, 54, 28)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 18px "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`#${idx + 1}`, x0 + 43, y0 + 29)
  })
  return canvas.toDataURL('image/jpeg', 0.92)
}

function readPhoto(blob: Blob): Promise<string> {
  if (!fileTypes.includes(blob.type) || !blob.size || blob.size > 10 * 1024 * 1024) {
    throw new Error('请选择 10 MiB 以内的 JPG、PNG 或 WebP 图片')
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reader.onabort = () => reject(new Error('图片读取失败，请重新选择'))
    reader.readAsDataURL(blob)
  })
}

// 仅在再次生成或精修时回读本机归档，浏览历史时不重复转大字符串。
async function draftPhoto(url?: string): Promise<string | undefined> {
  if (!url || url.startsWith('data:image/')) return url
  const source = new URL(url, window.location.href)
  if (source.origin !== window.location.origin) throw new Error('请重新选择本机参考图')
  const response = await fetch(source)
  if (!response.ok) throw new Error('历史参考图暂时无法读取，请重新选择')
  return readPhoto(await response.blob())
}

function ReferenceSlot(props: {
  kind: Place; src?: string; disabled: boolean; onRemove: () => void; onFiles: (files: File[]) => void
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const isSubject = props.kind === 'subject', label = isSubject ? '主体图' : '工艺样图'
  return <div className={css.slot} data-kind={props.kind} data-drag={drag} data-filled={!!props.src}
    onDragOver={event => { event.preventDefault(); event.stopPropagation(); if (!props.disabled) setDrag(true) }}
    onDragLeave={() => setDrag(false)}
    onDrop={event => {
      event.preventDefault(); event.stopPropagation(); setDrag(false)
      if (!props.disabled) props.onFiles([...event.dataTransfer.files])
    }}>
    <input type="file" hidden ref={input} aria-label={label} accept={fileTypes.join(',')} disabled={props.disabled}
      onChange={event => { props.onFiles([...event.target.files ?? []]); event.target.value = '' }} />
    <button type="button" className={css.upload} disabled={props.disabled} onClick={() => input.current?.click()}
      title={isSubject ? '点击上传、拖入或粘贴宠物照片或商品图' : '只参考羊毛的厚度、质感与收边'}>
      {props.src ? <img src={props.src} alt={label} /> : isSubject ? <ImagePlus size={20} /> : <Plus size={19} />}
      <span>
        <strong>{props.src ? '更换' : ''}{label}{!props.src && !isSubject && <small> · 可选</small>}</strong>
        <small>{isSubject ? '宠物照片或商品图' : '只参考针毡质感'}</small>
      </span>
    </button>
    {props.src && <button type="button" className={css.remove} aria-label={'移除' + label} disabled={props.disabled} onClick={props.onRemove}><X size={13} /></button>}
  </div>
}

function ShapeGlyph({ id }: { id: string }): React.JSX.Element {
  if (id === 'octagonal') {
    return <svg width="12" height="15" viewBox="0 0 12 15" fill="none" aria-hidden="true">
      <polygon points="3.5,1 8.5,1 11,3.5 11,11.5 8.5,14 3.5,14 1,11.5 1,3.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  }
  return <i data-shape={id} aria-hidden="true" />
}

function Choice<T extends string>({ label, value, options, onChange, shape }: {
  label: string; value: T; options: ReadonlyArray<{ id: T; label: string }>; onChange: (next: T) => void; shape?: boolean
}): React.JSX.Element {
  return <div role="group" aria-label={label} className={css.choice}>{options.map(item =>
    <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}>
      {shape && <ShapeGlyph id={item.id} />}{item.label}
    </button>)}</div>
}

export function HoopStudio(props: CreativeStudioProps): React.JSX.Element {
  const [settings, setSettings] = useState<HoopSettings>(defaultHoopSettings)
  const [refs, setRefs] = useState<References>({})
  const [multiSubjects, setMultiSubjects] = useState<string[]>([])
  const [savedMultiSheet, setSavedMultiSheet] = useState<string>()
  const singlePrefsRef = useRef<{ bow: HoopSettings['bow']; scene: HoopSettings['scene'] }>({
    bow: defaultHoopSettings.bow,
    scene: defaultHoopSettings.scene,
  })
  const multiInputRef = useRef<HTMLInputElement>(null)
  const [selected, setSelected] = useState(''), [index, setIndex] = useState(0)
  const [showSample, setShowSample] = useState(false), [lightbox, setLightbox] = useState(false)
  const [reading, setReading] = useState(false), [submitting, setSubmitting] = useState(false), [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reviseText, setReviseText] = useState(''), [revising, setRevising] = useState(false)
  const [beforeUrl, setBeforeUrl] = useState<string>(), [compareBefore, setCompareBefore] = useState(false)
  const [error, setError] = useState(''), [finished, setFinished] = useState<RecordItem>()
  const [roomDrag, setRoomDrag] = useState(false)
  const [batchMode, setBatchMode] = useState<CreativeBatchMode>('standard')
  const [suiteScenes, setSuiteScenes] = useState<string[]>(['wood', 'panel', 'linen', 'hand'])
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
  const [redownloadingId, setRedownloadingId] = useState('')
  const [listingBusy, setListingBusy] = useState(false)
  const [listingError, setListingError] = useState('')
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
  const material = hoopMaterials(settings), latest = props.history[0]
  const record = selected === newDesign ? undefined : props.history.find(item => item.id === selected) ?? (finished?.id === selected ? finished : latest)
  const allSlots = record?.slots?.length
    ? record.slots
    : (record?.images ?? []).map((img, i) => ({
        id: img.id ?? `${record?.id ?? 'hoop'}-${i}`,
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
  const firstReadySlot = allSlots.find(slot => !!slot.url)
  const activeSlot = selectedSlot?.url ? selectedSlot : firstReadySlot
  const pic = activeSlot?.url
    ? { id: activeSlot.id, url: activeSlot.url, label: activeSlot.label, model: activeSlot.model, quality: activeSlot.quality, durationMs: activeSlot.durationMs, metadata: activeSlot.metadata }
    : (record?.images[0] ? { ...record.images[0], id: record.images[0].id ?? `${record.id}-0` } : undefined)
  const displayedUrl = compareBefore && beforeUrl ? beforeUrl : pic?.url
  const [dimensions, setDimensions] = useState<{ url: string; width: number; height: number }>()
  const actual = dimensions && displayedUrl === dimensions.url ? dimensions : undefined

  // 只锁定当前正在查看的这一条未完成记录；切到「+ 新创作」时立刻释放，支持同时并发多任务。
  const activePending = record?.pending ? record : undefined
  const pending = !!activePending || submitting || revising
  const livePhase = activePending?.progress ? stageToProgressPhase(activePending.progress.phase) : 'submitted'
  const liveTotal = activePending?.progress?.total ?? (revising ? 1 : batchMode === 'suite' ? suiteScenes.length : batchMode === 'ab-compare' ? 2 : settings.count)
  const liveDone = activePending?.progress?.done ?? 0
  const liveQueuePos = activePending?.progress?.queuePosition
  const busy = props.busy || submitting || revising || reading
  const isMulti = settings.display === 'multi'
  const visibleScenes = hoopScenesForDisplay(settings.display)
  const effectiveMultiCount = multiSubjects.length >= 2 ? multiSubjects.length : settings.hoopCount
  const needsMoreMultiSubjects = isMulti && multiSubjects.length === 1 && !savedMultiSheet
  const hasAnySubject = isMulti ? (multiSubjects.length >= 2 || !!savedMultiSheet || !!refs.subject) : !!refs.subject
  const canSubmit = !needsMoreMultiSubjects && !!(hasAnySubject || settings.notes.trim()) && !busy && !pending
  const canRevise = !!pic && !!reviseText.trim() && !busy && !pending
  const usingSample = showSample || !pic || !record
  const cleanPart = (s: string): string => s.replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 14)
  const previews = record?.images.map((image, i) => ({
    id: image.id ?? `${record.id}-${i}`,
    src: image.url,
    title: [record.title, image.label || `第 ${i + 1} 张`].filter(Boolean).join(' · '),
    downloadName: ['绣绷', cleanPart(material.shape.label), cleanPart(material.fabric.label), cleanPart(image.label || material.scene.label), String(i + 1)].filter(Boolean).join('-'),
  })) ?? []
  const activePreviewIndex = pic
    ? (() => {
        const byId = previews.findIndex(p => p.id === pic.id)
        return byId >= 0 ? byId : previews.findIndex(p => p.src === pic.url)
      })()
    : -1
  const activeCopy = pic && record?.creativeCopies ? record.creativeCopies[pic.id] : undefined

  function reuse(item: RecordItem): void {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(item.id)
    const restored = normalizeHoopSettings({ ...item.settings, ratio: '1:1' })
    setSettings(restored)
    setRefs({ subject: item.subject, craft: item.craft })
    setMultiSubjects([])
    setSavedMultiSheet(restored.display === 'multi' ? item.subject : undefined)
    if (restored.display === 'multi') {
      const allowedIds = new Set(hoopScenesForDisplay('multi').map(s => s.id))
      setSuiteScenes(prev => {
        const filtered = prev.filter(id => allowedIds.has(id as typeof hoopScenesForDisplay extends (...args: never[]) => ReadonlyArray<infer U> ? U extends { id: infer K } ? K : never : never))
        return filtered.length >= 2 ? filtered : ['panel', 'nursery-wall', 'wood', 'linen']
      })
    }
    setIndex(0); setShowSample(false); setError('')
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    props.onSelectRecord?.(item.id)
  }
  useEffect(() => {
    if (props.active && !props.openRecord && latest && !touched.current) reuse(latest)
  }, [props.active, props.openRecord, latest])
  useEffect(() => () => { operation.current++ }, [])
  useEffect(() => { if (!props.active) { setLightbox(false); setRoomDrag(false) } }, [props.active])

  const change = (patch: Partial<HoopSettings>, switchToTemplate = true): void => {
    touched.current = true; setSettings(previous => ({ ...previous, ...patch, ratio: '1:1' }))
    if (switchToTemplate) setShowSample(true)
    setError('')
  }
  const switchDisplay = (nextDisplay: HoopSettings['display']): void => {
    if (nextDisplay === settings.display) return
    touched.current = true
    setShowSample(true)
    setError('')
    if (nextDisplay === 'multi') {
      singlePrefsRef.current = { bow: settings.bow, scene: settings.scene }
      const carried = multiSubjects.length ? multiSubjects : (refs.subject && !savedMultiSheet ? [refs.subject] : [])
      setMultiSubjects(carried)
      const nextScene: HoopSettings['scene'] = isHoopSceneAllowedForDisplay(settings.scene, 'multi') && settings.scene !== 'wood'
        ? settings.scene
        : 'panel'
      const allowedIds = new Set<string>(hoopScenesForDisplay('multi').map(s => s.id))
      setSuiteScenes(prev => {
        const filtered = prev.filter(id => allowedIds.has(id))
        return filtered.length >= 2 ? filtered : ['panel', 'nursery-wall', 'wood', 'linen']
      })
      setSettings(prev => ({
        ...prev,
        display: 'multi',
        fabricMix: true,
        hoopCount: Math.max(2, Math.min(MAX_MULTI_SUBJECTS, carried.length >= 2 ? carried.length : 4)),
        sizeMix: 'varied',
        bow: 'none',
        scene: nextScene,
        ratio: '1:1',
      }))
    } else {
      if (!refs.subject && multiSubjects[0]) {
        setRefs(prev => ({ ...prev, subject: multiSubjects[0] }))
      }
      setSavedMultiSheet(undefined)
      setSettings(prev => ({
        ...prev,
        display: 'single',
        fabricMix: false,
        hoopCount: 1,
        bow: singlePrefsRef.current.bow,
        scene: singlePrefsRef.current.scene,
        ratio: '1:1',
      }))
    }
  }

  const loadMultiSubjects = async (files: File[]): Promise<void> => {
    const photos = files.filter(file => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name))
    if (!photos.length || busy) return
    const remain = MAX_MULTI_SUBJECTS - multiSubjects.length
    if (remain <= 0) {
      setError(`多框组合最多支持上传 ${MAX_MULTI_SUBJECTS} 张主体图`)
      return
    }
    const batch = photos.slice(0, remain)
    touched.current = true
    const token = ++operation.current
    setReading(true); setError('')
    try {
      const urls = await Promise.all(batch.map(file => readPhoto(file)))
      await Promise.all(urls.map(url => new Promise<void>((res, rej) => {
        const pic = new Image(); pic.onload = () => res(); pic.onerror = () => rej(new DOMException('decode')); pic.src = url
      })))
      if (operation.current !== token) return
      setSavedMultiSheet(undefined)
      setMultiSubjects(prev => {
        const next = [...prev, ...urls].slice(0, MAX_MULTI_SUBJECTS)
        setSettings(cur => ({
          ...cur,
          display: 'multi',
          hoopCount: next.length >= 2 ? next.length : Math.max(2, cur.hoopCount),
        }))
        return next
      })
      setShowSample(true)
    } catch (caught) {
      if (operation.current === token) setError(caught instanceof DOMException ? '有图片无法打开，请换一张试试' : failure(caught))
    } finally { if (operation.current === token) setReading(false) }
  }

  const removeMultiSubject = (idx: number): void => {
    setMultiSubjects(prev => {
      const next = prev.filter((_, i) => i !== idx)
      setSettings(cur => ({
        ...cur,
        hoopCount: next.length >= 2 ? next.length : Math.max(2, cur.hoopCount),
      }))
      return next
    })
    setShowSample(true)
  }

  const load = async (kind: Place, files: File[]): Promise<void> => {
    if (isMulti && kind === 'subject') {
      await loadMultiSubjects(files)
      return
    }
    const photos = files.filter(file => file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name))
    if (!photos.length || busy) return
    touched.current = true
    const token = ++operation.current
    setReading(true); setError('')
    try {
      // 全工作区一次拖入 2 张图时自动分入「主体图」和「工艺样图」
      if (photos.length >= 2) {
        const [u1, u2] = await Promise.all([readPhoto(photos[0]), readPhoto(photos[1])])
        await Promise.all([u1, u2].map(url => new Promise<void>((res, rej) => {
          const pic = new Image(); pic.onload = () => res(); pic.onerror = () => rej(new DOMException('decode')); pic.src = url
        })))
        if (operation.current !== token) return
        setRefs({ subject: u1, craft: u2 }); setShowSample(true)
        return
      }
      const url = await readPhoto(photos[0])
      const picture = new Image()
      picture.src = url
      await picture.decode()
      if (operation.current !== token) return
      setRefs(previous => ({ ...previous, [kind]: url })); setShowSample(true)
    } catch (caught) {
      if (operation.current === token) setError(caught instanceof DOMException ? '无法打开这张图片，请换一张试试' : failure(caught))
    } finally { if (operation.current === token) setReading(false) }
  }
  const loadRef = useRef(load)
  loadRef.current = load
  useEffect(() => {
    if (!props.active || lightbox || busy) return
    const paste = (event: ClipboardEvent): void => {
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : undefined
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return
      const photos = [...event.clipboardData?.files ?? []].filter(file => file.type.startsWith('image/'))
      if (!photos.length) return
      event.preventDefault(); event.stopPropagation()
      void loadRef.current(target?.closest('[data-kind="craft"]') ? 'craft' : 'subject', photos)
    }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [props.active, lightbox, busy])

  const submit = async (): Promise<void> => {
    if (generating.current || !canSubmit) return
    generating.current = true; touched.current = true
    setSubmitting(true); setError(''); setShowSample(true); setIndex(0); setSelected(newDesign); setFinished(undefined)
    setBeforeUrl(undefined); setCompareBefore(false)
    try {
      let subject: string | undefined
      let submitHoopCount = settings.hoopCount
      if (isMulti && multiSubjects.length >= 2) {
        const readyList = (await Promise.all(multiSubjects.map(u => draftPhoto(u)))).filter((u): u is string => !!u)
        subject = await composeMultiSubjectSheet(readyList)
        submitHoopCount = readyList.length
      } else {
        subject = await draftPhoto(isMulti ? (multiSubjects[0] ?? savedMultiSheet ?? refs.subject) : refs.subject)
      }
      const craft = await draftPhoto(refs.craft)
      const result = await props.generate({
        settings: normalizeHoopSettings({ ...settings, hoopCount: isMulti ? Math.max(2, submitHoopCount) : 1, ratio: '1:1' }),
        batchMode,
        ...(batchMode === 'suite' ? { suiteScenes } : {}),
        ...(batchMode === 'ab-compare' && compareModelA ? { compareModelA } : {}),
        ...(batchMode === 'ab-compare' && compareModel ? { compareModel } : {}),
        subject,
        craft,
      })
      setFinished(result); setSelected(result.id); setShowSample(false)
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
        settings: normalizeHoopSettings({ ...settings, ratio: '1:1', count: 1 }),
        subject: baseDataUrl,
        reviseInstruction: instruction,
      })
      setBeforeUrl(baseUrl); setCompareBefore(false)
      setFinished(result); setSelected(result.id); setIndex(0); setShowSample(false); setReviseText('')
    } catch (caught) {
      setError(failure(caught))
    } finally {
      generating.current = false; setRevising(false)
    }
  }

  const download = async (): Promise<void> => {
    if (!pic || downloading) return
    setDownloading(true); setError('')
    try {
      const targetPreview = activePreviewIndex >= 0 ? previews[activePreviewIndex] : undefined
      await props.download(pic.url, targetPreview?.downloadName || '绣绷主图')
    }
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
    } catch (caught) {
      setError(failure(caught))
    }
  }

  const reset = (): void => {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(newDesign); setFinished(undefined)
    setSettings(defaultHoopSettings); setRefs({}); setMultiSubjects([]); setSavedMultiSheet(undefined); setError(''); setShowSample(true); setIndex(0)
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    setBatchMode('standard'); setSuiteScenes(['wood', 'panel', 'linen', 'hand']); setListingError('')
    props.onSelectRecord?.('')
  }
  const handleRetrySlot = async (imageId: string): Promise<void> => {
    if (!record || !props.retrySlot || retryingId || redownloadingId) return
    setRetryingId(imageId); setError('')
    try { setFinished(await props.retrySlot(record.id, imageId)) }
    catch (caught) { setError(failure(caught)) }
    finally { setRetryingId('') }
  }
  const handleRedownloadSlot = async (imageId: string): Promise<void> => {
    if (!record || !props.redownloadSlot || retryingId || redownloadingId) return
    setRedownloadingId(imageId); setError('')
    try { setFinished(await props.redownloadSlot(record.id, imageId)) }
    catch (caught) { setError(failure(caught)) }
    finally { setRedownloadingId('') }
  }
  const handleGenerateListing = async (): Promise<void> => {
    if (!record || !pic || !props.generateListing || listingBusy) return
    setListingBusy(true); setListingError('')
    try { setFinished(await props.generateListing(record.id, pic.id)) }
    catch (caught) { setListingError(failure(caught)) }
    finally { setListingBusy(false) }
  }
  const selectHistory = (id: string): void => {
    const item = props.history.find(entry => entry.id === id)
    if (item) reuse(item)
  }

  // 左栏随时可点「+ 新创作」开启并发新单，或切换到任意历史/运行中记录。
  useEffect(() => {
    const command = props.openRecord
    if (!props.active || submitting || revising || !command || opened.current === command) return
    if (command.id && !props.history.some(item => item.id === command.id)) return
    opened.current = command
    if (command.id) selectHistory(command.id)
    else reset()
  }, [props.active, props.openRecord, props.history, submitting, revising])

  const fabricNum = hoopFabrics.indexOf(material.fabric) + 1
  const readySlotIndices = allSlots.reduce<number[]>((acc, slot, i) => {
    if (slot.url) acc.push(i)
    return acc
  }, [])
  const totalPics = readySlotIndices.length
  const stepImage = (delta: -1 | 1): void => {
    if (readySlotIndices.length < 2) return
    setCompareBefore(false)
    setIndex(cur => {
      const pos = readySlotIndices.indexOf(cur)
      const basePos = pos >= 0 ? pos : 0
      return readySlotIndices[(basePos + delta + readySlotIndices.length) % readySlotIndices.length]
    })
  }
  const handleLightboxIndex = (nextPreviewIdx: number): void => {
    const target = previews[nextPreviewIdx]
    if (!target) return
    const slotIdx = allSlots.findIndex(slot => slot.id === target.id && !!slot.url)
    if (slotIdx >= 0) {
      setCompareBefore(false)
      setIndex(slotIdx)
      return
    }
    const byUrl = allSlots.findIndex(slot => slot.url === target.src)
    if (byUrl >= 0) {
      setCompareBefore(false)
      setIndex(byUrl)
    }
  }

  return <section
    className={css.studio}
    data-hoop-studio=""
    data-file-drag={roomDrag ? 'true' : undefined}
    aria-label="绣绷工作台"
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
      if (!busy) void load('subject', [...event.dataTransfer.files])
    }}
  >
    {roomDrag && (
      <div className={css.dropOverlay} aria-hidden="true">
        <div className={css.dropOverlayCard}>
          <Upload size={26} />
          <strong>{isMulti ? `松开鼠标追加到多框主体图（当前 ${multiSubjects.length}/${MAX_MULTI_SUBJECTS}）` : '松开鼠标导入到「主体图」'}</strong>
          <span>{isMulti ? '支持一次拖入多张主体图，上传几张就在一张图里生成几个绣绷' : '一次拖 2 张自动分入主体图与工艺样图 · 拖到右侧样图框可单独替换'}</span>
        </div>
      </div>
    )}
    <div className={css.layout}>
      {/* 中央聚焦主画布舞台 */}
      <div className={css.stageCol}>
        <div className={css.stage}>
          <div className={css.stageTop}>
            <div className={css.stageTitleGroup}>
              <span className={css.breadcrumb}>绣绷 / 我的绣绷</span>
              <h2 className={css.stageTitle}>{record?.title || '新建绣绷设计'}</h2>
            </div>
            <div className={css.stageActions}>
              {!usingSample && beforeUrl && (
                <button type="button" className={css.chipButton} aria-pressed={compareBefore} onClick={() => setCompareBefore(v => !v)}>
                  <Layers size={13} />{compareBefore ? '看修改后' : '对比修改前'}
                </button>
              )}
              {!usingSample && (
                <button type="button" onClick={() => setLightbox(true)} className={css.ghostBtn}><Expand size={14} />看大图</button>
              )}
              {!usingSample && pic && (
                <button type="button" className={css.ghostBtn} onClick={() => { void copyCurrent() }} disabled={busy}>
                  {copied ? <><Check size={14} />已复制</> : <><Copy size={14} />复制</>}
                </button>
              )}
              {!usingSample && pic && (
                <button type="button" className={css.download} disabled={downloading} onClick={() => { void download() }}>
                  <Download size={14} />{downloading ? '下载中' : '下载'}
                </button>
              )}
              {!usingSample && previews.length > 1 && (
                <button type="button" className={css.ghostBtn} disabled={downloading} onClick={() => { void downloadAll() }}>
                  全部下载
                </button>
              )}
            </div>
          </div>

          <div className={css.stageSubBar}>
            <div className={css.stageTabs}>
              <button type="button" onClick={() => setShowSample(true)} aria-pressed={usingSample}>选材模板</button>
              <button type="button" onClick={() => setShowSample(false)} aria-pressed={!usingSample} disabled={!pic}>
                生成结果{totalPics ? ' · ' + totalPics : ''}
              </button>
            </div>
            {usingSample && <small>{pending && !pic ? '正在生成绣绷' : '实时选材空模预览'}</small>}
          </div>

          {pending && !pic ? (
            <div className={css.progressStage}>
              <StudioProgressBar
                theme="embroidery"
                mode="direct"
                variant="card"
                phase={livePhase}
                runKey={activePending?.id ?? `hoop-submit-${operation.current}`}
                startedAt={activePending?.progress?.startedAt}
                badge={liveTotal > 1 ? `已完成 ${liveDone} / ${liveTotal} 张` : `${material.shape.label} · ${material.style.label}`}
                model={activePending?.progress?.model}
                done={liveDone}
                total={liveTotal}
                queuePosition={liveQueuePos}
                stages={activePending?.progress?.stages}
              />
            </div>
          ) : usingSample || !record ? (
            <div className={css.sample} data-scene={settings.scene}><Sample settings={isMulti ? { ...settings, hoopCount: effectiveMultiCount } : settings} /></div>
          ) : (
            <>
              {pending && (
                <div className={css.progressBanner}>
                  <StudioProgressBar
                    theme="embroidery"
                    mode="direct"
                    variant="banner"
                    phase={livePhase}
                    runKey={activePending?.id ?? `hoop-revise-${operation.current}`}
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
                  <button type="button" className={`${css.navArrow} ${css.navPrev}`} aria-label="上一张绣绷" onClick={() => stepImage(-1)}>
                    <ChevronLeft size={18} />
                  </button>
                )}
                <button type="button" className={css.result} onClick={() => setLightbox(true)} aria-label="预览绣绷成品大图">
                  <img key={displayedUrl} src={displayedUrl} alt={record.title + '，第 ' + (index + 1) + ' 张'}
                    onLoad={event => setDimensions({ url: displayedUrl!, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
                  {compareBefore && beforeUrl && <span className={css.compareBadge}>修改前原图</span>}
                </button>
                {totalPics > 1 && (
                  <button type="button" className={`${css.navArrow} ${css.navNext}`} aria-label="下一张绣绷" onClick={() => stepImage(1)}>
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>
            </>
          )}

          {usingSample || !record || allSlots.length === 0 ? (
            <div className={css.pills}>
              {isMulti && <span>多框组合 · {effectiveMultiCount} 个绣绷</span>}
              {isMulti && <span>{material.sizeMix.label}</span>}
              <span>{material.shape.label}</span>
              <span>{isMulti && settings.fabricMix ? '全部 12 款底布混搭' : `${fabricNum}号 ${material.fabric.label}`}</span>
              <span>{settings.bow === 'none' ? '不带蝴蝶结' : `${material.bow.code}款 ${material.bow.label}`}</span>
              <span>{material.scene.label}</span>
              <span>{material.style.label}</span>
            </div>
          ) : (
            <CreativeSlotStrip
              slots={allSlots}
              selectedSlotIndex={Math.min(index, Math.max(0, allSlots.length - 1))}
              itemNoun="绣绷"
              onSelect={i => { setCompareBefore(false); setIndex(i) }}
              onRetrySlot={props.retrySlot ? id => { void handleRetrySlot(id) } : undefined}
              onRedownloadSlot={props.redownloadSlot ? id => { void handleRedownloadSlot(id) } : undefined}
              retryingId={retryingId}
              redownloadingId={redownloadingId}
              metaExtra={
                <>
                  {pic ? <small title={metadataHint(pic.metadata)}>{metadataLabel(pic.metadata)}</small> : null}
                  {actual ? <small data-actual-size="">实际尺寸 {actual.width} × {actual.height}</small> : null}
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
              <small>只改你说的细节，原图自动保留</small>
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
                aria-label="绣绷修改要求"
                value={reviseText}
                maxLength={400}
                disabled={busy}
                onChange={event => setReviseText(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && canRevise) void revise() }}
                placeholder="例如：把耳朵做小一点，或把小花移到下方两侧"
              />
              <button type="button" className={css.reviseBtn} disabled={!canRevise} onClick={() => { void revise() }}>
                {revising ? <><LoaderCircle size={14} className={css.spin} />修改中…</> : '修改这张图'}
              </button>
            </div>
          </section>
        )}
      </div>

      {/* 右侧创作设置面板 + 底部固定模型/数量/暖橙主按钮区 */}
      <aside className={css.panelCol} aria-label="绣绷创作设置">
        <div className={css.panelHeader}>
          <h3>创作设置</h3>
          <button className={css.textButton} type="button" onClick={reset} disabled={submitting || revising}>
            <RotateCcw size={13} />重新设计
          </button>
        </div>

        <div className={css.formScroll}>
        <fieldset className={css.form} aria-label="绣绷设计" disabled={submitting || revising}>
          <div className={css.section}>
            <div className={css.heading}>
              <h4><Layers size={15} />展示方式</h4>
              <small>{isMulti ? `一张图 ${effectiveMultiCount} 个绣绷` : '单框特写'}</small>
            </div>
            <div className={css.displaySwitch} role="group" aria-label="绣绷展示方式">
              {hoopDisplays.map(item => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={settings.display === item.id}
                  title={item.hint}
                  onClick={() => switchDisplay(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {isMulti && (
              <div className={css.multiSubBar}>
                <div className={css.choiceBlock}>
                  <span className={css.subLabel}>框型尺码</span>
                  <Choice label="多框尺码" value={settings.sizeMix} options={hoopSizeModes} onChange={sizeMix => change({ sizeMix })} />
                </div>
                {multiSubjects.length < 2 && (
                  <div className={css.multiCountRow}>
                    <span className={css.subLabel}>框数（传 ≥2 张主体图自动同步）</span>
                    <div className={css.stepper}>
                      <button type="button" aria-label="减少绣绷个数" disabled={settings.hoopCount <= 2} onClick={() => change({ hoopCount: Math.max(2, settings.hoopCount - 1) })}>
                        <Minus size={12} />
                      </button>
                      <strong>{settings.hoopCount} 个</strong>
                      <button type="button" aria-label="增加绣绷个数" disabled={settings.hoopCount >= MAX_MULTI_SUBJECTS} onClick={() => change({ hoopCount: Math.min(MAX_MULTI_SUBJECTS, settings.hoopCount + 1) })}>
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={css.section}>
            <div className={css.heading}>
              <h4><ImagePlus size={15} />{isMulti ? `多主体图（传几张出几个 · ${multiSubjects.length}/${MAX_MULTI_SUBJECTS}）` : '图案来源'}</h4>
              {isMulti && (multiSubjects.length > 0 || savedMultiSheet) && (
                <button type="button" className={css.textButton} onClick={() => { setMultiSubjects([]); setSavedMultiSheet(undefined); setShowSample(true) }}>清空</button>
              )}
            </div>
            {isMulti ? (
              <div className={css.multiUploader}>
                <input
                  type="file"
                  hidden
                  multiple
                  ref={multiInputRef}
                  aria-label="多框绣绷主体图"
                  accept={fileTypes.join(',')}
                  disabled={busy}
                  onChange={event => { void loadMultiSubjects([...event.target.files ?? []]); event.target.value = '' }}
                />
                <div className={css.multiGrid}>
                  {multiSubjects.map((src, idx) => (
                    <div key={`${idx}-${src.slice(-16)}`} className={css.multiThumb}>
                      <img src={src} alt={`主体图 #${idx + 1}`} />
                      <em className={css.multiIdx}>#{idx + 1}</em>
                      <button
                        type="button"
                        className={css.remove}
                        aria-label={`移除第 ${idx + 1} 张主体图`}
                        disabled={busy}
                        onClick={() => removeMultiSubject(idx)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {multiSubjects.length < MAX_MULTI_SUBJECTS && (
                    <button
                      type="button"
                      className={css.multiAddBtn}
                      disabled={busy}
                      onClick={() => multiInputRef.current?.click()}
                    >
                      <Plus size={18} />
                      <span>{multiSubjects.length === 0 ? '批量添加主体图' : '继续添加'}</span>
                      <small>支持多选/整页拖入</small>
                    </button>
                  )}
                </div>
                <small className={css.multiHint}>
                  {multiSubjects.length >= 2
                    ? `已上传 ${multiSubjects.length} 张主体图 → 一张图里生成 ${multiSubjects.length} 个绣绷（一一对应）`
                    : multiSubjects.length === 1
                      ? '当前仅 1 张主体图，多框组合请至少再添加 1 张（≥2 张）或切回「单个绣绷」'
                      : savedMultiSheet
                        ? `当前复用上次多框参考板（${settings.hoopCount} 个绣绷）；重新添加图片将替换为新一组主体`
                        : '一次上传 2～9 张动物/角色图，系统自动拼成一张有大有小的多框组合墙面图'}
                </small>
                <ReferenceSlot kind="craft" src={refs.craft} disabled={busy}
                  onFiles={files => { void load('craft', files) }}
                  onRemove={() => { setRefs(previous => ({ ...previous, craft: undefined })); change({}) }} />
              </div>
            ) : (
              <div className={css.pair}>
                {(['subject', 'craft'] as const).map(kind => (
                  <ReferenceSlot key={kind} kind={kind} src={refs[kind]} disabled={busy}
                    onFiles={files => { void load(kind, files) }}
                    onRemove={() => { setRefs(previous => ({ ...previous, [kind]: undefined })); change({}) }} />
                ))}
              </div>
            )}
            {reading ? <small className={css.note}>正在读取图片…</small> : null}
            {!isMulti && (
              <StudioFavoriteBar
                scope="hoop"
                disabled={busy}
                slots={[
                  { key: 'subject', label: '主体图', src: refs.subject },
                  { key: 'craft', label: '工艺样图', src: refs.craft },
                ]}
                onApply={(slotKey, dataUrl) => { touched.current = true; setRefs(prev => ({ ...prev, [slotKey]: dataUrl })); setShowSample(true) }}
              />
            )}
            <textarea aria-label="绣绷图案描述" maxLength={400} rows={2} value={settings.notes} disabled={submitting || revising}
              placeholder={isMulti ? '可选：补充整体风格或各框细节（如森林童话小动物组合，整体温柔低饱和配色）' : '例如：一只侧身浅黄小鸭，小黑点眼，橙色小脚；或补充宠物姿势与毛色细节'}
              onChange={event => change({ notes: event.target.value })} />
            <div className={css.stackChoices}>
              <div className={css.choiceBlock}>
                <span className={css.subLabel}>绷框形状</span>
                <Choice label="绣绷形状" value={settings.shape} options={hoopShapes} shape onChange={shape => change({ shape })} />
              </div>
              <div className={css.choiceBlock}>
                <span className={css.subLabel}>图案风格</span>
                <Choice label="图案风格" value={settings.style} options={hoopStyles} onChange={style => change({ style })} />
              </div>
            </div>
          </div>

          <div className={css.section}>
            <div className={css.heading}><h4><SwatchBook size={15} />面料与装饰</h4><small>复古仿木纹框 · 古铜挂环</small></div>
            <div className={css.label}><strong>底布</strong><span>{isMulti && settings.fabricMix ? '全部 12 款底布随机混搭（尽量不重复）' : `${fabricNum} 号 · ${material.fabric.label}`}</span></div>
            {isMulti && (
              <button
                type="button"
                className={css.fabricMixBtn}
                aria-pressed={settings.fabricMix}
                onClick={() => change({ fabricMix: !settings.fabricMix })}
              >
                <Sparkles size={13} />
                {settings.fabricMix ? '✓ 已开启：全部 12 款底布随机混搭（一眼展示多款）' : '开启：全部 12 款底布随机混搭'}
              </button>
            )}
            <div className={css.tiles} role="group" aria-label="绣绷底布">
              {hoopFabrics.map((fabric, i) => {
                const activeTile = !(isMulti && settings.fabricMix) && settings.fabric === fabric.id
                return (
                  <button type="button" key={fabric.id} className={css.tile}
                    aria-label={`${i + 1} 号 ${fabric.label}`} aria-pressed={activeTile}
                    onClick={() => change({ fabric: fabric.id, ...(isMulti ? { fabricMix: false } : {}) })}>
                    <span className={css.weave}><FabricSwatch fabric={fabric} /></span>
                    <span className={css.tileName}><b>{i + 1}</b>{fabric.label}</span>
                    {activeTile && <i className={css.tick}><Check size={10} strokeWidth={3} /></i>}
                  </button>
                )
              })}
            </div>
            <div className={css.label}><strong>顶部蝴蝶结</strong><span>{settings.bow === 'none' ? '不带蝴蝶结 · 裸露古铜挂环' : `${material.bow.code} 款 · 绑在顶部挂环上`}</span></div>
            <div className={css.bowTiles} role="group" aria-label="顶部蝴蝶结">
              {hoopBows.map(bow => (
                <button type="button" key={bow.id} className={css.tile} aria-pressed={settings.bow === bow.id}
                  aria-label={bow.id === 'none' ? bow.label : bow.code + ' 款 ' + bow.label} onClick={() => change({ bow: bow.id })}>
                  <span className={css.ribbon} data-bow={bow.id}><BowSwatch bow={bow.id} /></span>
                  <span className={css.tileName}>{bow.id !== 'none' && <b>{bow.code}</b>}{bow.label}</span>
                  {settings.bow === bow.id && <i className={css.tick}><Check size={10} strokeWidth={3} /></i>}
                </button>
              ))}
            </div>
            <div className={css.label}><strong>拍摄背景</strong><span>{isMulti ? `${material.scene.label} · 仅展示多框适用背景` : material.scene.label}</span></div>
            <div className={css.sceneGrid} role="group" aria-label="绣绷拍摄背景">
              {visibleScenes.map(scene => (
                <button type="button" key={scene.id} className={css.sceneCard} aria-label={scene.label} aria-pressed={settings.scene === scene.id} onClick={() => change({ scene: scene.id })}>
                  <span className={css.sceneThumb}>
                    <img src={SCENE_THUMBS.hoop[scene.id]} alt="" />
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
              onClick={() => change({ scene: 'custom' }, false)}
            >
              <PencilLine size={12} />自定义背景（自由填写拍摄环境）
            </button>
            {settings.scene === 'custom' && (
              <textarea
                className={css.customSceneInput}
                aria-label="绣绷自定义背景"
                maxLength={300}
                rows={2}
                value={settings.customScene ?? ''}
                disabled={submitting || revising}
                placeholder="例如：挂在法式奶油色碎花壁纸儿童房墙上，柔和午后斜阳"
                onChange={event => change({ customScene: event.target.value }, false)}
              />
            )}
          </div>

          <div className={css.section}>
            <div className={css.heading}><h4><SlidersHorizontal size={15} />细节定制</h4></div>
            <div className={css.detailBlock}>
              <div className={css.label}><strong>图案范围</strong></div>
              <Choice label="图案范围" value={settings.crop} options={hoopCrops} onChange={crop => change({ crop }, false)} />
            </div>
            <div className={css.detailRow}>
              <label>刺绣点缀
                <select aria-label="刺绣点缀" value={settings.accent} onChange={event => change({ accent: event.target.value as HoopSettings['accent'] })}>
                  {hoopAccents.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </label>
              <label>{isMulti ? '主框绣字（多框建议留空）' : '绣字'}
                <input aria-label="绣字" value={settings.name} maxLength={30} onChange={event => change({ name: event.target.value })} placeholder={isMulti ? '留空不绣字（更简洁）' : '名字（留空不绣字）'} />
              </label>
            </div>
          </div>
        </fieldset>
        </div>

        <div className={css.generateDock}>
          {error || (record?.error && !showSample) ? <div className={css.alert} role="alert">{error || record?.error}</div> : null}
          {props.modelDock ? <div className={css.modelSlot}>{props.modelDock}</div> : null}
          <BatchModeBar
            mode={batchMode}
            onModeChange={setBatchMode}
            suiteOptions={visibleScenes}
            suiteScenes={suiteScenes}
            onSuiteScenesChange={setSuiteScenes}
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
                <button type="button" aria-label="减少绣绷数量" disabled={submitting || revising || settings.count <= 1}
                  onClick={() => change({ count: Math.max(1, settings.count - 1) }, false)}>
                  <Minus size={12} />
                </button>
                <strong>{settings.count} 张</strong>
                <button type="button" aria-label="增加绣绷数量" disabled={submitting || revising || settings.count >= 4}
                  onClick={() => change({ count: Math.min(4, settings.count + 1) }, false)}>
                  <Plus size={12} />
                </button>
              </div>
            </div>
            <input
              aria-label="绣绷生成数量"
              type="range"
              min={1}
              max={4}
              step={1}
              disabled={submitting || revising}
              value={settings.count}
              onChange={event => change({ count: Number(event.target.value) }, false)}
            />
          </div>
          )}
          <button type="button" className={css.primary} data-hoop-generate="" onClick={() => { void submit() }} disabled={!canSubmit}>
            {pending
              ? <><LoaderCircle size={17} className={css.spin} />{revising ? '正在修改绣绷…' : '正在生成绣绷…'}</>
              : needsMoreMultiSubjects
                ? <><ImagePlus size={16} />请再添加至少 1 张主体图（多框需 ≥2 张）</>
              : batchMode === 'suite'
                ? <><Sparkles size={17} />一键出 {suiteScenes.length} 场景套图</>
                : batchMode === 'ab-compare'
                  ? <><Sparkles size={17} />双模型 A/B 对比 · 2 张</>
                  : <><Sparkles size={17} />生成绣绷 · {settings.count} 张</>}
          </button>
        </div>
      </aside>
    </div>
    {props.active && lightbox && previews.length > 0 && activePreviewIndex >= 0 && (
      <CreationImageViewer images={previews} index={activePreviewIndex} onIndex={handleLightboxIndex} onClose={() => setLightbox(false)} />
    )}
  </section>
}
