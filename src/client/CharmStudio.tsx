import { useEffect, useRef, useState } from 'react'
import {
  Check, Copy, Download, Expand, Gem, ImagePlus, Layers, LoaderCircle, Plus, RotateCcw,
  Sparkles, Sun, Wand2, X,
} from 'lucide-react'
import {
  charmLightings, charmMaterials, charmScenes, defaultCharmSettings, normalizeCharmSettings,
  type CharmSettings,
} from '../etsy/charm/options.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { StudioProgressBar, stageToProgressPhase } from './StudioProgressBar.tsx'
import type { CharmStudioProps } from './creative-studio.ts'
import { copyImageUrl } from './image-clipboard.ts'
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
      {props.src ? <img src={props.src} alt={label}/> : isSubject ? <ImagePlus size={22} /> : <Plus size={20} />}
      <span>
        <strong>{props.src ? '更换' : ''}{label}{!props.src && !isSubject && <small> · 可选</small>}</strong>
        <small>{isSubject ? '桌面随手拍即可，自动去杂留零件' : '用于确认扣件 / 宝石细节'}</small>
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

  const operation = useRef(0), touched = useRef(false), generating = useRef(false)
  const opened = useRef<{ id: string }>()
  const material = charmMaterials(settings), latest = props.history[0]
  const record = selected === newDesign ? undefined : props.history.find(item => item.id === selected) ?? (finished?.id === selected ? finished : latest)
  const pic = record?.images[index] ?? record?.images[0]
  const compareSource = beforeUrl ?? record?.subject ?? refs.subject
  const displayedUrl = compareBefore && compareSource ? compareSource : pic?.url
  const actual = dimensions && displayedUrl === dimensions.url ? dimensions : undefined
  const pendingRecord = props.history.find(item => item.pending)
  const pending = !!pendingRecord || submitting || revising
  const livePhase = pendingRecord?.progress ? stageToProgressPhase(pendingRecord.progress.phase) : 'submitted'
  const liveTotal = pendingRecord?.progress?.total ?? (revising ? 1 : settings.count)
  const liveDone = pendingRecord?.progress?.done ?? 0
  const busy = props.busy || submitting || revising || reading
  const canSubmit = !!refs.subject && !busy && !pending
  const canRevise = !!pic && !!reviseText.trim() && !busy && !pending
  const previews = record?.images.map((image, i) => ({
    id: record.id + '_' + i, src: image.url, title: record.title + ' · ' + (i + 1), downloadName: `挂饰-${record.id}-${i + 1}`,
  })) ?? []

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
  useEffect(() => { if (!props.active) setLightbox(false) }, [props.active])

  const change = (patch: Partial<CharmSettings>): void => {
    touched.current = true
    setSettings(previous => ({ ...previous, ...patch, ratio: '1:1' }))
    setError('')
  }

  const load = async (kind: SlotKind, files: File[]): Promise<void> => {
    if (!files.length || busy) return
    if (files.length > 1) { setError('请分别上传一张实物原图和一张细节补充图'); return }
    touched.current = true
    const token = ++operation.current
    setReading(true); setError('')
    try {
      const url = await readPhoto(files[0])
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
    try { await props.download(pic.url, previews[index]?.downloadName || '挂饰主图') }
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
    props.onSelectRecord?.('')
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

  return <section className={css.studio} data-charm-studio="" aria-label="挂饰工作台">
    <div className={css.layout}>
      <fieldset className={css.form} aria-label="挂饰主图设置" disabled={submitting || revising}>
        <div className={css.section}>
          <div className={css.heading}>
            <h3><ImagePlus size={17}/>挂饰实物照片</h3>
            <button className={css.textButton} type="button" onClick={reset} disabled={submitting || revising}><RotateCcw size={13}/>清空重来</button>
          </div>
          <div className={css.pair}>
            {(['subject', 'detail'] as const).map(kind => (
              <CharmReferenceSlot key={kind} kind={kind} src={refs[kind]} disabled={busy}
                onFiles={files => { void load(kind, files) }}
                onRemove={() => { setRefs(prev => ({ ...prev, [kind]: undefined })); setError('') }} />
            ))}
          </div>
          <small className={css.note}>
            {reading ? '正在读取图片…' : '上传组装好的挂饰实拍图（自动严格锁定每个扣件、珠子、链条与网兜原石，彻底去除原杂乱桌面/皱布）。'}
          </small>
        </div>

        <div className={css.section}>
          <div className={css.heading}>
            <h3><Gem size={16}/>拍摄场景</h3>
            <small>对标 Bellabit / thecharmatelierbyvs 极简风格</small>
          </div>
          <div className={css.sceneGrid} role="group" aria-label="挂饰拍摄场景">
            {charmScenes.map(scene => (
              <button key={scene.id} type="button" className={css.sceneCard}
                aria-pressed={settings.scene === scene.id}
                onClick={() => change({ scene: scene.id })}>
                <span className={css.swatch} data-charm-scene={scene.id}>
                  <span className={css.sceneTag}>{scene.badge}</span>
                </span>
                <span className={css.sceneText}>
                  <strong>{scene.label}</strong>
                  <small>{scene.hint}</small>
                </span>
                {settings.scene === scene.id && <i className={css.tick}><Check size={11} strokeWidth={3}/></i>}
              </button>
            ))}
          </div>

          <div className={css.subBlock}>
            <div className={css.label}><strong><Sun size={14}/>光线氛围</strong><span>{material.lighting.hint}</span></div>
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

      <div className={css.side}>
        <div className={css.stage}>
          <div className={css.heading}>
            <h3><Sparkles size={16}/>{pic ? `生成成品 · ${record?.images.length ?? 1} 张` : '成图预览区'}</h3>
            <div className={css.stageActions}>
              {pic && compareSource && (
                <button type="button" className={css.chipButton} aria-pressed={compareBefore} onClick={() => setCompareBefore(v => !v)}>
                  <Layers size={13}/>{compareBefore ? '看成品' : beforeUrl ? '对比修改前' : '对比原图'}
                </button>
              )}
              {pic && <button type="button" onClick={() => setLightbox(true)} className={css.textButton}><Expand size={14}/>看大图</button>}
            </div>
          </div>

          {pending && !pic ? (
            <div className={css.progressStage}>
              <StudioProgressBar
                mode="direct"
                variant="card"
                phase={livePhase}
                runKey={pendingRecord?.id ?? `charm-submit-${operation.current}`}
                startedAt={pendingRecord?.progress?.startedAt}
                badge={liveTotal > 1 ? `已完成 ${liveDone} / ${liveTotal} 张` : material.scene.label}
                model={pendingRecord?.progress?.model}
                done={liveDone}
                total={liveTotal}
                stages={pendingRecord?.progress?.stages}
              />
            </div>
          ) : pic && record ? (
            <>
              {pending && (
                <div className={css.progressBanner}>
                  <StudioProgressBar
                    mode="direct"
                    variant="banner"
                    phase={livePhase}
                    runKey={pendingRecord?.id ?? `charm-revise-${operation.current}`}
                    startedAt={pendingRecord?.progress?.startedAt}
                    badge={revising ? '局部精修' : `已完成 ${liveDone} / ${liveTotal} 张`}
                    model={pendingRecord?.progress?.model}
                    done={liveDone}
                    total={liveTotal}
                    stages={pendingRecord?.progress?.stages}
                  />
                </div>
              )}
              <button type="button" className={css.result} onClick={() => setLightbox(true)} aria-label="预览挂饰成品大图">
                <img key={displayedUrl} src={displayedUrl} alt={record.title + '，第 ' + (index + 1) + ' 张'}
                  onLoad={event => setDimensions({ url: displayedUrl!, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />
                {compareBefore && compareSource && <span className={css.compareBadge}>{beforeUrl ? '修改前成品' : '实物原图'}</span>}
              </button>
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
                  <Gem size={30} strokeWidth={1.6}/>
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

          {pic && record && (
            <div className={css.resultFooter}>
              <div className={css.resultBar}>
                <div className={css.thumbs}>
                  {record.images.map((image, i) => (
                    <button key={image.url} type="button" aria-label={`查看第 ${i + 1} 张挂饰`} aria-pressed={i === index && !compareBefore}
                      onClick={() => { setCompareBefore(false); setIndex(i) }}>
                      <img src={image.url} alt="" />
                    </button>
                  ))}
                </div>
                <div className={css.resultBtns}>
                  <button type="button" className={css.ghostBtn} onClick={() => { void copyCurrent() }} disabled={busy}>
                    {copied ? <><Check size={14}/>已复制</> : <><Copy size={14}/>复制</>}
                  </button>
                  <button type="button" className={css.download} disabled={downloading} onClick={() => { void download() }}>
                    <Download size={14}/>{downloading ? '下载中' : '下载'}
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
                {actual && <small data-charm-actual-size="">实际尺寸 {actual.width} × {actual.height}</small>}
              </div>
            </div>
          )}
        </div>

        {pic && (
          <section className={css.reviseCard} aria-label="继续修改当前成品">
            <div className={css.heading}>
              <h3><Wand2 size={16}/>继续修改当前成品</h3>
              <small>只改你说的细节，挂饰零件与原图自动保留</small>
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
                {revising ? <><LoaderCircle size={14} className={css.spin}/>修改中…</> : '修改这张图'}
              </button>
            </div>
          </section>
        )}

        <div className={css.generateDock}>
          {error || record?.error ? <div className={css.alert} role="alert">{error || record?.error}</div> : null}
          <label className={css.countSlider}>
            <span>生成数量 <strong>{settings.count} 张</strong></span>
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
            <span className={css.sliderTicks}><small>1张</small><small>4张</small></span>
          </label>
          <button type="button" className={css.primary} data-charm-generate="" onClick={() => { void submit() }} disabled={!canSubmit}>
            {pending ? <><LoaderCircle size={17} className={css.spin}/>{revising ? '正在修改挂饰…' : '正在生成挂饰主图…'}</> : <><Sparkles size={17}/>生成挂饰主图 · {settings.count} 张</>}
          </button>
          <small className={css.hint}>
            {!refs.subject && !pending
              ? '先在左侧上传组装好的挂饰实物照片（建议使用顶部香蕉 3 / Gemini 生图）'
              : '默认标准方图输出 · 点最左栏「新创作」可随时开始下一款挂饰'}
          </small>
        </div>
      </div>
    </div>

    {props.active && lightbox && previews.length > 0 && (
      <CreationImageViewer images={previews} index={index} onIndex={setIndex} onClose={() => setLightbox(false)} />
    )}
  </section>
}
