import { useEffect, useRef, useState } from 'react'
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, Expand, Gem, ImagePlus, Layers, LoaderCircle,
  Minus, PencilLine, Plus, RotateCcw, Sparkles, Sun, Upload, Wand2, X,
} from 'lucide-react'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import {
  charmLightings, charmMaterials, charmScenes, defaultCharmSettings, normalizeCharmSettings,
  type CharmSettings,
} from '../etsy/charm/options.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { BatchModeBar, CreativeListingPanel, CreativeSlotStrip, StudioFavoriteBar } from './CreativeExtras.tsx'
import { StudioProgressBar, stageToProgressPhase } from './StudioProgressBar.tsx'
import type { CharmStudioProps } from './creative-studio.ts'
import { copyImageUrl } from './image-clipboard.ts'
import { SCENE_THUMBS } from './scene-thumbs.ts'
import css from './charm-studio.module.css'

type RecordItem = CharmStudioProps['history'][number]
type SlotKind = 'subject' | 'detail'
type References = Partial<Record<SlotKind, string>>

const newDesign = '__new_charm__'
const fileTypes = ['image/jpeg', 'image/png', 'image/webp']
const failure = (error: unknown): string => error instanceof Error ? error.message : '处理失败，请重试'
const quickRevisions = ['链条再自然垂顺些', '宝石和珠子更通透有光泽', '背景再简洁明亮些', '把挂饰正面转得更清楚']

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

async function draftPhoto(url?: string): Promise<string | undefined> {
  if (!url || url.startsWith('data:image/')) return url
  const source = new URL(url, window.location.href)
  if (source.origin !== window.location.origin) throw new Error('请重新选择本机参考图')
  const response = await fetch(source)
  if (!response.ok) throw new Error('历史参考图暂时无法读取，请重新选择')
  return readPhoto(await response.blob())
}

function CharmReferenceSlot(props: {
  kind: SlotKind; src?: string; disabled: boolean; onRemove: () => void; onFiles: (files: File[]) => void
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const isSubject = props.kind === 'subject'
  const label = isSubject ? '挂饰实物原图' : '细节补充图'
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
      title={isSubject ? '上传组装好的挂饰实拍图（点击 / 拖入 / Ctrl+V）' : '可选：补充近景细节或石材角度'}>
      {props.src ? <img src={props.src} alt={label} /> : isSubject ? <ImagePlus size={20} /> : <Plus size={19} />}
      <span>
        <strong>{props.src ? '更换' : ''}{label}{!props.src && !isSubject && <small> · 可选</small>}</strong>
        <small>{isSubject ? '随手拍即可，自动去杂留零件' : '确认扣件 / 宝石细节'}</small>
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

export function CharmStudio(props: CharmStudioProps): React.JSX.Element {
  const [settings, setSettings] = useState<CharmSettings>(defaultCharmSettings)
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
  const [suiteScenes, setSuiteScenes] = useState<string[]>(['bag-black', 'hand-hold', 'white-flat', 'plate-flat'])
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
  const material = charmMaterials(settings), latest = props.history[0]
  const record = selected === newDesign ? undefined : props.history.find(item => item.id === selected) ?? (finished?.id === selected ? finished : latest)
  const allSlots = record?.slots?.length
    ? record.slots
    : (record?.images ?? []).map((img, i) => ({
        id: img.id ?? `${record?.id ?? 'charm'}-${i}`,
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
  const compareSource = beforeUrl ?? record?.subject ?? refs.subject
  const displayedUrl = compareBefore && compareSource ? compareSource : pic?.url
  const actual = dimensions && displayedUrl === dimensions.url ? dimensions : undefined

  // 只锁定当前正在查看的这一条未完成记录；切到「+ 新创作」时立刻释放，支持同时并发多任务。
  const activePending = record?.pending ? record : undefined
  const pending = !!activePending || submitting || revising
  const livePhase = activePending?.progress ? stageToProgressPhase(activePending.progress.phase) : 'submitted'
  const liveTotal = activePending?.progress?.total ?? (revising ? 1 : batchMode === 'suite' ? suiteScenes.length : batchMode === 'ab-compare' ? 2 : settings.count)
  const liveDone = activePending?.progress?.done ?? 0
  const liveQueuePos = activePending?.progress?.queuePosition
  const busy = props.busy || submitting || revising || reading
  const canSubmit = !!refs.subject && !busy && !pending
  const canRevise = !!pic && !!reviseText.trim() && !busy && !pending
  const cleanPart = (s: string): string => s.replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 14)
  const previews = record?.images.map((image, i) => ({
    id: image.id ?? `${record.id}-${i}`,
    src: image.url,
    title: [record.title, image.label || `第 ${i + 1} 张`].filter(Boolean).join(' · '),
    downloadName: ['挂饰', cleanPart(image.label || material.scene.label), String(i + 1)].filter(Boolean).join('-'),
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
    setLightbox(false); setSelected(item.id); setSettings(normalizeCharmSettings({ ...item.charmSettings, ratio: '1:1' }))
    setRefs({ subject: item.subject, detail: item.craft }); setIndex(0); setError('')
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    props.onSelectRecord?.(item.id)
  }

  useEffect(() => {
    if (props.active && !props.openRecord && latest && !touched.current) reuse(latest)
  }, [props.active, props.openRecord, latest])
  useEffect(() => () => { operation.current++ }, [])
  useEffect(() => { if (!props.active) { setLightbox(false); setRoomDrag(false) } }, [props.active])

  const change = (patch: Partial<CharmSettings>): void => {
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
      // 全工作区一次拖入 2 张图时自动分入「挂饰实物原图」和「细节补充图」
      if (photos.length >= 2) {
        const [u1, u2] = await Promise.all([readPhoto(photos[0]), readPhoto(photos[1])])
        await Promise.all([u1, u2].map(url => new Promise<void>((res, rej) => {
          const pic = new Image(); pic.onload = () => res(); pic.onerror = () => rej(new DOMException('decode')); pic.src = url
        })))
        if (operation.current !== token) return
        setRefs({ subject: u1, detail: u2 })
        return
      }
      const url = await readPhoto(photos[0])
      const picture = new Image()
      picture.src = url
      await picture.decode()
      if (operation.current !== token) return
      setRefs(previous => ({ ...previous, [kind]: url }))
    } catch (caught) {
      if (operation.current === token) setError(caught instanceof DOMException ? '无法打开这张图片，请换一张试试' : failure(caught))
    } finally { if (operation.current === token) setReading(false) }
  }

  useEffect(() => {
    if (!props.active || lightbox || busy) return
    const paste = (event: ClipboardEvent): void => {
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : undefined
      if (target?.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return
      const photos = [...event.clipboardData?.files ?? []].filter(file => file.type.startsWith('image/'))
      if (!photos.length) return
      event.preventDefault(); event.stopPropagation()
      void load(target?.closest('[data-kind="detail"]') ? 'detail' : 'subject', photos)
    }
    window.addEventListener('paste', paste, true)
    return () => window.removeEventListener('paste', paste, true)
  }, [props.active, lightbox, busy])

  const submit = async (): Promise<void> => {
    if (generating.current || !canSubmit || !refs.subject) return
    generating.current = true; touched.current = true
    setSubmitting(true); setError(''); setIndex(0); setSelected(newDesign); setFinished(undefined)
    setBeforeUrl(undefined); setCompareBefore(false)
    try {
      const [subject, detail] = await Promise.all([draftPhoto(refs.subject), draftPhoto(refs.detail)])
      if (!subject) throw new Error('请先上传组装好的挂饰实物照片')
      const result = await props.generate({
        settings: normalizeCharmSettings({ ...settings, ratio: '1:1' }),
        batchMode,
        ...(batchMode === 'suite' ? { suiteScenes } : {}),
        ...(batchMode === 'ab-compare' && compareModelA ? { compareModelA } : {}),
        ...(batchMode === 'ab-compare' && compareModel ? { compareModel } : {}),
        subject,
        ...(detail ? { craft: detail } : {}),
      })
      setFinished(result); setSelected(result.id)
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
        settings: normalizeCharmSettings({ ...settings, ratio: '1:1', count: 1 }),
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
    try {
      const targetPreview = activePreviewIndex >= 0 ? previews[activePreviewIndex] : undefined
      await props.download(pic.url, targetPreview?.downloadName || '挂饰主图')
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
    } catch (caught) { setError(failure(caught)) }
  }

  const reset = (): void => {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(newDesign); setFinished(undefined)
    setSettings(defaultCharmSettings); setRefs({}); setError(''); setIndex(0)
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    setBatchMode('standard'); setListingError('')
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
    data-charm-studio=""
    data-file-drag={roomDrag ? 'true' : undefined}
    aria-label="挂饰工作台"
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
          <strong>松开鼠标导入到「挂饰实物原图」</strong>
          <span>一次拖 2 张自动分入原图与细节图 · 拖到右侧细节框可单独替换</span>
        </div>
      </div>
    )}
    <div className={css.layout}>
      {/* 中央聚焦主画布舞台 */}
      <div className={css.stageCol}>
        <div className={css.stage}>
          <div className={css.stageTop}>
            <div className={css.stageTitleGroup}>
              <span className={css.breadcrumb}>挂饰 / 我的挂饰</span>
              <h2 className={css.stageTitle}>{record?.title || '新建挂饰主图'}</h2>
            </div>
            <div className={css.stageActions}>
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
                theme="charm"
                mode="direct"
                variant="card"
                phase={livePhase}
                runKey={activePending?.id ?? `charm-submit-${operation.current}`}
                startedAt={activePending?.progress?.startedAt}
                badge={liveTotal > 1 ? `已完成 ${liveDone} / ${liveTotal} 张` : material.scene.label}
                model={activePending?.progress?.model}
                done={liveDone}
                total={liveTotal}
                queuePosition={liveQueuePos}
                stages={activePending?.progress?.stages}
              />
            </div>
          ) : pic && record ? (
            <>
              {pending && (
                <div className={css.progressBanner}>
                  <StudioProgressBar
                    theme="charm"
                    mode="direct"
                    variant="banner"
                    phase={livePhase}
                    runKey={activePending?.id ?? `charm-revise-${operation.current}`}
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
                  <button type="button" className={`${css.navArrow} ${css.navPrev}`} aria-label="上一张挂饰" onClick={() => stepImage(-1)}>
                    <ChevronLeft size={18} />
                  </button>
                )}
                <button type="button" className={css.result} onClick={() => setLightbox(true)} aria-label="预览挂饰成品大图">
                  <img key={displayedUrl} src={displayedUrl} alt={record.title + '，第 ' + (index + 1) + ' 张'}
                    onLoad={event => setDimensions({ url: displayedUrl!, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
                  {compareBefore && compareSource && <span className={css.compareBadge}>{beforeUrl ? '修改前成品' : '实物原图'}</span>}
                </button>
                {totalPics > 1 && (
                  <button type="button" className={`${css.navArrow} ${css.navNext}`} aria-label="下一张挂饰" onClick={() => stepImage(1)}>
                    <ChevronRight size={18} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <div className={css.placeholder}>
              {refs.subject ? (
                <>
                  <img className={css.previewRef} src={refs.subject} alt="已上传的挂饰原图" />
                  <strong>已载入挂饰原图 · 选好场景即可出图</strong>
                  <span>当前搭配：{material.scene.label} · {material.lighting.label}</span>
                </>
              ) : (
                <>
                  <Gem size={30} strokeWidth={1.6} />
                  <strong>上传组装好的挂饰照片，一键出 Etsy 极简主图</strong>
                  <span>支持「黑皮包挂拍」「指尖轻提悬垂」「炭灰布包」「极简白底平铺」等 6 种干净大方场景，100% 保留金属零件与宝石质感。</span>
                </>
              )}
              <div className={css.pills}>
                <span>{material.scene.label}</span>
                <span>{material.lighting.label}</span>
                <span>1:1 电商方图</span>
              </div>
            </div>
          )}

          {record && allSlots.length > 0 && (
            <CreativeSlotStrip
              slots={allSlots}
              selectedSlotIndex={Math.min(index, Math.max(0, allSlots.length - 1))}
              itemNoun="挂饰"
              onSelect={i => { setCompareBefore(false); setIndex(i) }}
              onRetrySlot={props.retrySlot ? id => { void handleRetrySlot(id) } : undefined}
              onRedownloadSlot={props.redownloadSlot ? id => { void handleRedownloadSlot(id) } : undefined}
              retryingId={retryingId}
              redownloadingId={redownloadingId}
              metaExtra={
                <>
                  {pic ? <small title={metadataHint(pic.metadata)}>{metadataLabel(pic.metadata)}</small> : null}
                  {actual ? <small data-charm-actual-size="">实际尺寸 {actual.width} × {actual.height}</small> : null}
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
                aria-label="挂饰修改要求"
                value={reviseText}
                maxLength={400}
                disabled={busy}
                onChange={event => setReviseText(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && canRevise) void revise() }}
                placeholder="例如：把包包换成浅米色，或把最左边那条链子再拉直一点"
              />
              <button type="button" className={css.reviseBtn} disabled={!canRevise} onClick={() => { void revise() }}>
                {revising ? <><LoaderCircle size={14} className={css.spin} />修改中…</> : '修改这张图'}
              </button>
            </div>
          </section>
        )}
      </div>

      {/* 右侧创作设置面板 + 底部固定模型/数量/暖橙主按钮区 */}
      <aside className={css.panelCol} aria-label="挂饰创作设置">
        <div className={css.panelHeader}>
          <h3>创作设置</h3>
          <button className={css.textButton} type="button" onClick={reset} disabled={submitting || revising}>
            <RotateCcw size={13} />清空重来
          </button>
        </div>

        <div className={css.formScroll}>
        <fieldset className={css.form} aria-label="挂饰主图设置" disabled={submitting || revising}>
          <div className={css.section}>
            <div className={css.heading}>
              <h4><ImagePlus size={15} />挂饰实物照片</h4>
            </div>
            <div className={css.pair}>
              {(['subject', 'detail'] as const).map(kind => (
                <CharmReferenceSlot key={kind} kind={kind} src={refs[kind]} disabled={busy}
                  onFiles={files => { void load(kind, files) }}
                  onRemove={() => { setRefs(prev => ({ ...prev, [kind]: undefined })); setError('') }} />
              ))}
            </div>
            {reading ? <small className={css.note}>正在读取图片…</small> : null}
            <StudioFavoriteBar
              scope="charm"
              disabled={busy}
              slots={[
                { key: 'subject', label: '挂饰原图', src: refs.subject },
                { key: 'detail', label: '细节图', src: refs.detail },
              ]}
              onApply={(slotKey, dataUrl) => { touched.current = true; setRefs(prev => ({ ...prev, [slotKey]: dataUrl })) }}
            />
          </div>

          <div className={css.section}>
            <div className={css.heading}>
              <h4><Gem size={15} />拍摄场景</h4>
            </div>
            <div className={css.sceneGrid} role="group" aria-label="挂饰拍摄场景">
              {charmScenes.map(scene => (
                <button key={scene.id} type="button" className={css.sceneCard}
                  aria-pressed={settings.scene === scene.id}
                  onClick={() => change({ scene: scene.id })}>
                  <span className={css.swatch} data-charm-scene={scene.id}>
                    <img src={SCENE_THUMBS.charm[scene.id]} alt="" className={css.sceneImg} />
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
                className={css.customSceneInput}
                aria-label="挂饰自定义背景"
                maxLength={300}
                rows={2}
                value={settings.customScene ?? ''}
                disabled={submitting || revising}
                placeholder="例如：挂在焦糖棕麂皮托特包侧面，站在明亮玻璃橱窗前，干净无杂物"
                onChange={event => change({ customScene: event.target.value })}
              />
            )}

            <div className={css.subBlock}>
              <div className={css.label}><strong><Sun size={14} />光线氛围</strong></div>
              <div className={css.choice} role="group" aria-label="挂饰光线氛围">
                {charmLightings.map(light => (
                  <button key={light.id} type="button" aria-pressed={settings.lighting === light.id}
                    onClick={() => change({ lighting: light.id })}>
                    {light.label}
                  </button>
                ))}
              </div>
            </div>

            <label className={css.notesField}>
              <span>补充要求（可选）</span>
              <textarea
                aria-label="挂饰补充要求"
                maxLength={400}
                rows={2}
                value={settings.notes}
                disabled={submitting || revising}
                placeholder="例如：让蓝色蛋白石转到正面、链条舒展垂落不要重叠、包包换成米灰色"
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
            suiteOptions={charmScenes}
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
                <button type="button" aria-label="减少挂饰数量" disabled={submitting || revising || settings.count <= 1}
                  onClick={() => change({ count: Math.max(1, settings.count - 1) })}>
                  <Minus size={12} />
                </button>
                <strong>{settings.count} 张</strong>
                <button type="button" aria-label="增加挂饰数量" disabled={submitting || revising || settings.count >= 4}
                  onClick={() => change({ count: Math.min(4, settings.count + 1) })}>
                  <Plus size={12} />
                </button>
              </div>
            </div>
            <input
              aria-label="挂饰生成数量"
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
          <button type="button" className={css.primary} data-charm-generate="" onClick={() => { void submit() }} disabled={!canSubmit}>
            {pending
              ? <><LoaderCircle size={17} className={css.spin} />{revising ? '正在修改挂饰…' : '正在生成挂饰主图…'}</>
              : batchMode === 'suite'
                ? <><Sparkles size={17} />一键出 {suiteScenes.length} 场景套图</>
                : batchMode === 'ab-compare'
                  ? <><Sparkles size={17} />双模型 A/B 对比 · 2 张</>
                  : <><Sparkles size={17} />生成挂饰主图 · {settings.count} 张</>}
          </button>
        </div>
      </aside>
    </div>

    {props.active && lightbox && previews.length > 0 && activePreviewIndex >= 0 && (
      <CreationImageViewer images={previews} index={activePreviewIndex} onIndex={handleLightboxIndex} onClose={() => setLightbox(false)} />
    )}
  </section>
}
