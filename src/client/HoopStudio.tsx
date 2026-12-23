import { memo, useEffect, useRef, useState } from 'react'
import {
  Check, Copy, Download, Expand, ImagePlus, Layers, LoaderCircle, Plus, RotateCcw,
  SlidersHorizontal, Sparkles, SwatchBook, Wand2, X,
} from 'lucide-react'
import {
  defaultHoopSettings, hoopAccents, hoopBows, hoopCrops, hoopFabrics, hoopMaterials, hoopScenes,
  hoopShapes, hoopStyles, normalizeHoopSettings, type HoopSettings,
} from '../etsy/hoop/options.ts'
import { BowSwatch, FabricSwatch, HoopPreview } from '../etsy/hoop/preview.tsx'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { StudioProgressBar, stageToProgressPhase } from './StudioProgressBar.tsx'
import type { CreativeStudioProps } from './creative-studio.ts'
import { copyImageUrl } from './image-clipboard.ts'
import css from './hoop-studio.module.css'

type RecordItem = CreativeStudioProps['history'][number]
type Place = 'subject' | 'craft'
type References = Partial<Record<Place, string>>
const Sample = memo(HoopPreview)
const newDesign = '__new_hoop__'
const fileTypes = ['image/jpeg', 'image/png', 'image/webp']
const failure = (error: unknown): string => error instanceof Error ? error.message : '处理失败，请重试'
const quickRevisions = ['蝴蝶结压低遮住金属环', '针毡再平实柔和些', '绣字再细更自然', '背景光线更自然']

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
      {props.src ? <img src={props.src} alt={label}/> : isSubject ? <ImagePlus size={22} /> : <Plus size={21} />}
      <span><strong>{props.src ? '更换' : ''}{label}{!props.src && !isSubject && <small> · 可选</small>}</strong>
        <small>{isSubject ? '宠物照片或商品图' : '只参考针毡质感'}</small></span>
    </button>
    {props.src && <button type="button" className={css.remove} aria-label={'移除' + label} disabled={props.disabled} onClick={props.onRemove}><X size={13}/></button>}
  </div>
}

function ShapeGlyph({ id }: { id: string }): React.JSX.Element {
  if (id === 'octagonal') {
    return <svg width="12" height="15" viewBox="0 0 12 15" fill="none" aria-hidden="true">
      <polygon points="3.5,1 8.5,1 11,3.5 11,11.5 8.5,14 3.5,14 1,11.5 1,3.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  }
  return <i data-shape={id} aria-hidden="true"/>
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
  const [selected, setSelected] = useState(''), [index, setIndex] = useState(0)
  const [showSample, setShowSample] = useState(false), [lightbox, setLightbox] = useState(false)
  const [reading, setReading] = useState(false), [submitting, setSubmitting] = useState(false), [downloading, setDownloading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reviseText, setReviseText] = useState(''), [revising, setRevising] = useState(false)
  const [beforeUrl, setBeforeUrl] = useState<string>(), [compareBefore, setCompareBefore] = useState(false)
  const [error, setError] = useState(''), [finished, setFinished] = useState<RecordItem>()
  const operation = useRef(0), touched = useRef(false), generating = useRef(false)
  const opened = useRef<{ id: string }>()
  const material = hoopMaterials(settings), latest = props.history[0]
  const record = selected === newDesign ? undefined : props.history.find(item => item.id === selected) ?? (finished?.id === selected ? finished : latest)
  const pic = record?.images[index] ?? record?.images[0]
  const displayedUrl = compareBefore && beforeUrl ? beforeUrl : pic?.url
  const [dimensions, setDimensions] = useState<{ url: string; width: number; height: number }>()
  const actual = dimensions && displayedUrl === dimensions.url ? dimensions : undefined
  const pendingRecord = props.history.find(item => item.pending)
  const pending = !!pendingRecord || submitting || revising
  const livePhase = pendingRecord?.progress ? stageToProgressPhase(pendingRecord.progress.phase) : 'submitted'
  const liveTotal = pendingRecord?.progress?.total ?? (revising ? 1 : settings.count)
  const liveDone = pendingRecord?.progress?.done ?? 0
  const busy = props.busy || submitting || revising || reading
  const canSubmit = !!(refs.subject || settings.notes.trim()) && !busy && !pending
  const canRevise = !!pic && !!reviseText.trim() && !busy && !pending
  const usingSample = showSample || !pic || !record
  const previews = record?.images.map((image, i) => ({
    id: record.id + '_' + i, src: image.url, title: record.title + ' · ' + (i + 1), downloadName: `绣绷-${record.id}-${i + 1}`,
  })) ?? []

  function reuse(item: RecordItem): void {
    operation.current++; touched.current = true; setReading(false)
    setLightbox(false); setSelected(item.id); setSettings(normalizeHoopSettings({ ...item.settings, ratio: '1:1' }))
    setRefs({ subject: item.subject, craft: item.craft }); setIndex(0); setShowSample(false); setError('')
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    props.onSelectRecord?.(item.id)
  }
  useEffect(() => {
    if (props.active && !props.openRecord && latest && !touched.current) reuse(latest)
  }, [props.active, props.openRecord, latest])
  useEffect(() => () => { operation.current++ }, [])
  useEffect(() => { if (!props.active) setLightbox(false) }, [props.active])

  const change = (patch: Partial<HoopSettings>, switchToTemplate = true): void => {
    touched.current = true; setSettings(previous => ({ ...previous, ...patch, ratio: '1:1' }))
    if (switchToTemplate) setShowSample(true)
    setError('')
  }
  const load = async (kind: Place, files: File[]): Promise<void> => {
    if (!files.length || busy) return
    if (files.length > 1) { setError('请分别上传一张主体图和一张工艺样图'); return }
    touched.current = true
    const token = ++operation.current
    setReading(true); setError('')
    try {
      const url = await readPhoto(files[0])
      const picture = new Image()
      picture.src = url
      await picture.decode()
      if (operation.current !== token) return
      setRefs(previous => ({ ...previous, [kind]: url })); setShowSample(true)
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
      void load(target?.closest('[data-kind="craft"]') ? 'craft' : 'subject', photos)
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
      const [subject, craft] = await Promise.all([draftPhoto(refs.subject), draftPhoto(refs.craft)])
      const result = await props.generate({ settings: normalizeHoopSettings({ ...settings, ratio: '1:1' }), subject, craft })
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
    try { await props.download(pic.url, previews[index].downloadName) }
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
    setSettings(defaultHoopSettings); setRefs({}); setError(''); setShowSample(true); setIndex(0)
    setBeforeUrl(undefined); setCompareBefore(false); setReviseText('')
    props.onSelectRecord?.('')
  }
  const selectHistory = (id: string): void => {
    const item = props.history.find(entry => entry.id === id)
    if (item) reuse(item)
  }
  // 左栏可重复点击同一条记录。只消费一次指令，避免自动轮询把正在修改的选材重置。
  useEffect(() => {
    const command = props.openRecord
    if (!props.active || submitting || revising || !command || opened.current === command) return
    if (command.id && !props.history.some(item => item.id === command.id)) return
    opened.current = command
    if (command.id) selectHistory(command.id)
    else reset()
  }, [props.active, props.openRecord, props.history, submitting, revising])

  const fabricNum = hoopFabrics.indexOf(material.fabric) + 1
  return <section className={css.studio} data-hoop-studio="" aria-label="绣绷工作台">
    <div className={css.layout}>
      <fieldset className={css.form} aria-label="绣绷设计" disabled={submitting || revising}>
        <div className={css.section}>
          <div className={css.heading}>
            <h3><ImagePlus size={17} />图案来源</h3>
            <button className={css.textButton} type="button" onClick={reset} disabled={submitting || revising}><RotateCcw size={13}/>重新设计</button>
          </div>
          <div className={css.pair}>
            {(['subject', 'craft'] as const).map(kind => <ReferenceSlot key={kind} kind={kind} src={refs[kind]} disabled={busy}
              onFiles={files => { void load(kind, files) }}
              onRemove={() => { setRefs(previous => ({ ...previous, [kind]: undefined })); change({}) }} />)}
          </div>
          <small className={css.note}>{reading ? '正在读取图片…' : '写实宠物可传宠物照（可选加成品工艺样图）；卡通款传图案或写描述即可。'}</small>
          <textarea aria-label="绣绷图案描述" maxLength={400} rows={2} value={settings.notes} disabled={submitting || revising}
            placeholder="例如：一只侧身浅黄小鸭，小黑点眼，橙色小脚；或补充宠物姿势与毛色细节"
            onChange={event => change({ notes: event.target.value })} />
          <div className={css.pair}>
            <Choice label="绣绷形状" value={settings.shape} options={hoopShapes} shape onChange={shape => change({ shape })} />
            <Choice label="图案风格" value={settings.style} options={hoopStyles} onChange={style => change({ style })} />
          </div>
        </div>

        <div className={css.section}>
          <div className={css.heading}><h3><SwatchBook size={17}/>面料与装饰</h3><small>复古压花仿木纹框 · 古铜挂环</small></div>
          <div className={css.label}><strong>底布</strong><span>{fabricNum} 号 · {material.fabric.label}</span></div>
          <div className={css.tiles} role="group" aria-label="绣绷底布">
            {hoopFabrics.map((fabric, i) => <button type="button" key={fabric.id} className={css.tile}
              aria-label={`${i + 1} 号 ${fabric.label}`} aria-pressed={settings.fabric === fabric.id} onClick={() => change({ fabric: fabric.id })}>
              <span className={css.weave}><FabricSwatch fabric={fabric} /></span>
              <span className={css.tileName}><b>{i + 1}</b>{fabric.label}</span>
              {settings.fabric === fabric.id && <i className={css.tick}><Check size={11} strokeWidth={3}/></i>}
            </button>)}
          </div>
          <div className={css.label}><strong>顶部蝴蝶结</strong><span>{settings.bow === 'none' ? '不带蝴蝶结 · 裸露古铜挂环' : `${material.bow.code} 款 · 绑在顶部挂环上`}</span></div>
          <div className={css.bowTiles} role="group" aria-label="顶部蝴蝶结">
            {hoopBows.map(bow => <button type="button" key={bow.id} className={css.tile} aria-pressed={settings.bow === bow.id}
              aria-label={bow.id === 'none' ? bow.label : bow.code + ' 款 ' + bow.label} onClick={() => change({ bow: bow.id })}>
              <span className={css.ribbon} data-bow={bow.id}><BowSwatch bow={bow.id}/></span>
              <span className={css.tileName}>{bow.id !== 'none' && <b>{bow.code}</b>}{bow.label}</span>
              {settings.bow === bow.id && <i className={css.tick}><Check size={11} strokeWidth={3}/></i>}
            </button>)}
          </div>
          <div className={css.label}><strong>拍摄背景</strong></div>
          <div className={css.tiles} role="group" aria-label="绣绷拍摄背景">
            {hoopScenes.map(scene => <button type="button" key={scene.id} className={css.tile} aria-pressed={settings.scene === scene.id} onClick={() => change({ scene: scene.id })}>
              <span className={css.scene} data-scene={scene.id} />
              <span className={css.tileName}>{scene.label}</span>
              {settings.scene === scene.id && <i className={css.tick}><Check size={11} strokeWidth={3}/></i>}
            </button>)}
          </div>
        </div>

        <div className={css.section}>
          <div className={css.heading}><h3><SlidersHorizontal size={16}/>细节定制</h3><small>按需调整，默认已适配常用爆款</small></div>
          <div className={css.detailBlock}>
            <div className={css.label}><strong>图案范围</strong><span>决定画头肩肖像还是完整全身</span></div>
            <Choice label="图案范围" value={settings.crop} options={hoopCrops} onChange={crop => change({ crop }, false)} />
          </div>
          <div className={css.detailRow}>
            <label>刺绣点缀
              <select aria-label="刺绣点缀" value={settings.accent} onChange={event => change({ accent: event.target.value as HoopSettings['accent'] })}>
                {hoopAccents.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </label>
            <label>绣字
              <input aria-label="绣字" value={settings.name} maxLength={30} onChange={event => change({ name: event.target.value })} placeholder="名字（留空不绣字）" />
            </label>
          </div>
        </div>
      </fieldset>

      <div className={css.side}>
        <div className={css.stage}>
          <div className={css.heading}>
            <div className={css.stageTabs}>
              <button type="button" onClick={() => setShowSample(true)} aria-pressed={usingSample}>选材模板</button>
              <button type="button" onClick={() => setShowSample(false)} aria-pressed={!usingSample} disabled={!pic}>生成结果{record?.images.length ? ' · ' + record.images.length : ''}</button>
            </div>
            <div className={css.stageActions}>
              {!usingSample && beforeUrl && (
                <button type="button" className={css.chipButton} aria-pressed={compareBefore} onClick={() => setCompareBefore(v => !v)}>
                  <Layers size={13} />{compareBefore ? '看修改后' : '对比修改前'}
                </button>
              )}
              {!usingSample && <button type="button" onClick={() => setLightbox(true)} className={css.textButton}><Expand size={14}/>看大图</button>}
              {usingSample && <small>{pending && !pic ? '正在生成绣绷' : '实时空模预览'}</small>}
            </div>
          </div>

          {pending && !pic ? (
            <div className={css.progressStage}>
              <StudioProgressBar
                mode="direct"
                variant="card"
                phase={livePhase}
                runKey={pendingRecord?.id ?? `hoop-submit-${operation.current}`}
                startedAt={pendingRecord?.progress?.startedAt}
                badge={liveTotal > 1 ? `已完成 ${liveDone} / ${liveTotal} 张` : `${material.shape.label} · ${material.style.label}`}
                model={pendingRecord?.progress?.model}
                done={liveDone}
                total={liveTotal}
                stages={pendingRecord?.progress?.stages}
              />
            </div>
          ) : usingSample || !record ? <div className={css.sample} data-scene={settings.scene}><Sample settings={settings}/></div>
            : <>
              {pending && (
                <div className={css.progressBanner}>
                  <StudioProgressBar
                    mode="direct"
                    variant="banner"
                    phase={livePhase}
                    runKey={pendingRecord?.id ?? `hoop-revise-${operation.current}`}
                    startedAt={pendingRecord?.progress?.startedAt}
                    badge={revising ? '局部精修' : `已完成 ${liveDone} / ${liveTotal} 张`}
                    model={pendingRecord?.progress?.model}
                    done={liveDone}
                    total={liveTotal}
                    stages={pendingRecord?.progress?.stages}
                  />
                </div>
              )}
              <button type="button" className={css.result} onClick={() => setLightbox(true)} aria-label="预览绣绷成品大图">
                <img key={displayedUrl} src={displayedUrl} alt={record.title + '，第 ' + (index + 1) + ' 张'}
                  onLoad={event => setDimensions({ url: displayedUrl!, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
                {compareBefore && beforeUrl && <span className={css.compareBadge}>修改前原图</span>}
              </button>
            </>}

          {usingSample || !record || !pic ? (
            <div className={css.pills}>
              <span>{material.shape.label}</span>
              <span>{fabricNum}号 {material.fabric.label}</span>
              <span>{settings.bow === 'none' ? '不带蝴蝶结' : `${material.bow.code}款 ${material.bow.label}`}</span>
              <span>{material.scene.label}</span>
              <span>{material.style.label}</span>
            </div>
          ) : (
            <div className={css.resultFooter}>
              <div className={css.resultBar}>
                <div className={css.thumbs}>
                  {record.images.map((image, i) => <button key={image.url} type="button" aria-label={`查看第 ${i + 1} 张绣绷`} aria-pressed={i === index && !compareBefore}
                    onClick={() => { setCompareBefore(false); setIndex(i) }}><img src={image.url} alt=""/></button>)}
                </div>
                <div className={css.resultBtns}>
                  <button type="button" className={css.ghostBtn} onClick={() => { void copyCurrent() }} disabled={busy}>
                    {copied ? <><Check size={14}/>已复制</> : <><Copy size={14}/>复制</>}
                  </button>
                  <button type="button" className={css.download} disabled={downloading} onClick={() => { void download() }}>
                    <Download size={14} />{downloading ? '下载中' : '下载'}
                  </button>
                  {previews.length > 1 && (
                    <button type="button" className={css.ghostBtn} disabled={downloading} onClick={() => { void downloadAll() }}>
                      全部下载
                    </button>
                  )}
                </div>
              </div>
              <div className={css.metaLine}>
                <small title={metadataHint(pic.metadata)}>{metadataLabel(pic.metadata)}</small>
                {actual && <small data-actual-size="">实际尺寸 {actual.width} × {actual.height}</small>}
              </div>
            </div>
          )}
        </div>

        {pic && (
          <section className={css.reviseCard} aria-label="继续修改当前成品">
            <div className={css.heading}>
              <h3><Wand2 size={16}/>继续修改当前成品</h3>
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
                {revising ? <><LoaderCircle size={14} className={css.spin}/>修改中…</> : '修改这张图'}
              </button>
            </div>
          </section>
        )}

        <div className={css.generateDock}>
          {error || (record?.error && !showSample) ? <div className={css.alert} role="alert">{error || record?.error}</div> : null}
          <label className={css.countSlider}>
            <span>生成数量 <strong>{settings.count} 张</strong></span>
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
            <span className={css.sliderTicks}><small>1张</small><small>4张</small></span>
          </label>
          <button type="button" className={css.primary} data-hoop-generate="" onClick={() => { void submit() }} disabled={!canSubmit}>
            {pending ? <><LoaderCircle size={17} className={css.spin}/>{revising ? '正在修改绣绷…' : '正在生成绣绷…'}</> : <><Sparkles size={17}/>生成绣绷 · {settings.count} 张</>}
          </button>
          <small className={css.hint}>
            {!refs.subject && !settings.notes.trim() && !pending
              ? '上传主体图或填写图案描述后即可生成'
              : '默认标准方图输出 · 历史作品可在最左栏「我的绣绷」随时复用'}
          </small>
        </div>
      </div>
    </div>
    {props.active && lightbox && previews.length > 0 && <CreationImageViewer images={previews} index={index} onIndex={setIndex} onClose={() => setLightbox(false)} />}
  </section>
}
