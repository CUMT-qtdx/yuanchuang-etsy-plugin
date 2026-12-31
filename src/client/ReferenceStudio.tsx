import { downloadImageZip } from './metadata-download.ts'
import { ImageDownloadLink } from './ImageDownloadLink.tsx'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ChannelConfig, GenerateRequest } from '../protocol.ts'
import { ETSY_API, type CreationGroup, type EtsyCopy, type EtsyProduct, type ProductFacts, type ProductImage, type ProductType, type CreationTask, type CreativityMode, type QualityReport } from '../etsy/types.ts'
import { etsyCall, EtsyRouteError } from './etsy-api.ts'
import { readLocalNames, writeLocalName, clearLocalName, withLocalName } from './creation-names.ts'
import { useCopyEditor } from './useCopyEditor.ts'
import { listingText } from '../etsy/listing-text.ts'
import { preservationTaskHint } from '../etsy/design-preservation.ts'
import { creativityOptions, creativityMode, referenceGenerationPrompt } from '../etsy/design-strategy.ts'
import { DesignReferences, type ReferenceDraft } from './DesignReferences.tsx'
import { PhotographyControls } from './PhotographyControls.tsx'
import { REFERENCE_RESOLUTION_KEY, referenceResolution, referenceResolutions, referenceModelOnly1K, referenceResolutionIssue, type ReferenceResolution } from './reference-resolution.ts'
import { CURRENT_MATERIAL } from '../etsy/felt/material-v1-0-2.ts'
import { defaultPhotography, feltStyleTones, normalizePhotography, resolveStyleTone, type PhotographySettings } from '../etsy/felt/photography-options.ts'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import { BatchModeBar } from './CreativeExtras.tsx'
import { FinalDesignPanel } from './FinalDesignPanel.tsx'
import { creationTasks, viewAngles } from '../etsy/creation-flow.ts'
import { CreationHistory } from './CreationHistory.tsx'
import { CreationImageViewer, type CreationPreviewImage } from './CreationImageViewer.tsx'
import { AutoSizeTextarea } from './AutoSizeTextarea.tsx'
import { StudioModelPanel } from './StudioModelPanel.tsx'
import { StudioProgressBar, stageToProgressPhase, type StudioProgressPhase } from './StudioProgressBar.tsx'
import type { ModelPickerValue } from './ModelPicker.tsx'
import { imageCopyStage, productStages } from '../etsy/selected-copy.ts'
import { listingUsesEnglish } from '../etsy/copy-style.ts'
import css from './reference-studio.module.css'
import { Shapes, Smile, Palette, Shirt, Sparkles, Scissors, Layers, Heart, ChevronLeft, ChevronRight, Download, Expand, Minus, Plus, Upload } from 'lucide-react'
import { StudioNavigation, StudioShelf } from './StudioNavigation.tsx'
import { CharmStudio } from './CharmStudio.tsx'
import { HoopStudio } from './HoopStudio.tsx'
import { LeatherStudio } from './LeatherStudio.tsx'
import { ReorderStudio } from './ReorderStudio.tsx'
import { BearCharacter } from './easter-eggs/BearCharacter.tsx'
import { EasterEggDebugPanel } from './easter-eggs/EasterEggDebugPanel.tsx'
import { EasterEggProvider, useEasterEggs } from './easter-eggs/EasterEggManager.tsx'
import { GravityEffect } from './easter-eggs/GravityEffect.tsx'
import type { ProgressThemeId } from './generation-progress-themes.ts'
import { studioAsset, useCreativeStudio, type Workroom } from './creative-studio.ts'
import { readRoomOrder, resolveInitialRoom, writeRoomOrder, writeSessionRoom } from './studio-order.ts'
import { STUDIO_MODULES, type AuxiliaryWorkroomId, type WorkroomId } from '../studios/registry.ts'
import { readRoomModelPrefs, resolveRoomModelChoice, writeRoomModelPrefs, type RoomModelPrefs } from './studio-model-prefs.ts'
import { metadataHint, metadataLabel } from '../metadata/status.ts'
import shell from './studio-navigation.module.css'

const blank: ProductFacts = { name: '', type: 'unspecified', requirements: '', materials: '', dimensions: '', packaging: '', processing: '', delivery: '', personalization: '', confirmed: false, authenticityConfirmed: false }
const FELT_SUITE_SCENES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'natural-tabletop', label: '复古实木桌' },
  { id: 'whitewashed-wood', label: '浅白做旧木桌' },
  { id: 'soft-grey-felt', label: '浅灰毛呢纯底' },
  { id: 'home-lifestyle', label: '柔和窗景' },
  { id: 'white-studio', label: '纯白影棚' },
  { id: 'seasonal-lifestyle', label: '节日主题' },
  { id: 'hanging-display', label: '悬挂展示' },
  { id: 'flat-lay', label: '俯拍平铺' },
  { id: 'woodland-moss', label: '森林苔藓' },
  { id: 'hand-held', label: '掌心手持' },
]
function newFeltPhotography(task: CreationTask = 'redesign'): PhotographySettings {
  const base = defaultPhotography(task, false)
  return { ...base, subject_height_ratio: task === 'redesign' ? 0.5 : base.subject_height_ratio, style_tone: 'realistic' }
}
function feltImageTag(product: EtsyProduct | undefined, img: ProductImage | undefined): string {
  if (!product || !img) return ''
  const model = img.renderSettings?.model ?? img.slotRequest?.model ?? product.request.model
  const quality = img.renderSettings?.quality ?? img.slotRequest?.quality ?? product.request.quality
  const started = img.generation.startedAt
  const finished = img.generation.finishedAt
  const dur = started && finished && finished >= started ? `${Math.max(1, Math.round((finished - started) / 1000))}s` : ''
  return [model, quality && quality !== 'auto' ? quality.toUpperCase() : '', dur].filter(Boolean).join(' · ')
}
const directionIcons = [Shirt, Smile, Sparkles, Layers, Palette, Scissors, Shapes, Heart]
const newProjectKey = '__new__'
const stageText: Record<string, string> = { queued: '等待中', running: '生成中', completed: '已完成', failed: '未成功', unknown: '需核对', cancelled: '已取消', skipped: '未执行' }
const asset = (product: EtsyProduct, file: string): string => studioAsset(product.id, file)
async function asDataUrl(blob: Blob): Promise<string> { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('图片读取失败')); reader.readAsDataURL(blob) }) }
function PreservationReport({ report }: { report: QualityReport }): React.JSX.Element | null {
  if (!report.designPreservation) return null
  const labels = { design: '造型保留', material: '材质处理', photography: '摄影呈现' }
  const states = { PASS: '未发现明显问题', REVISE: '建议调整', REJECT: '需重点复核', UNKNOWN: '待确认' }
  return <div data-design-preservation-review>{(['design', 'material', 'photography'] as const).map(area => <div key={area}><strong>{labels[area]} · {states[report.designPreservation![area].status]}</strong><p>{report.designPreservation![area].evidence}</p></div>)}</div>
}
function EasterEggTaskObserver(props: {
  completedCount: number
  failedCount: number
}): null {
  const eggs = useEasterEggs()
  const prevDone = useRef<number | null>(null)
  const prevFail = useRef<number | null>(null)
  useEffect(() => {
    if (prevDone.current !== null && props.completedCount > prevDone.current) {
      eggs?.notifyTaskCompleted()
    }
    prevDone.current = props.completedCount
  }, [props.completedCount, eggs])
  useEffect(() => {
    if (prevFail.current !== null && props.failedCount > prevFail.current) {
      eggs?.notifyTaskFailed()
    }
    prevFail.current = props.failedCount
  }, [props.failedCount, eggs])
  return null
}

function StudioEasterEggCheckbox(): React.JSX.Element | null {
  const eggs = useEasterEggs()
  if (!eggs) return null
  return (
    <label>
      <input
        type="checkbox"
        checked={eggs.enabled}
        onChange={event => eggs.setEnabled(event.target.checked)}
      />
      工作室彩蛋
    </label>
  )
}

const roomToProgressTheme = (room: Workroom): ProgressThemeId =>
  room === 'felt' ? 'wool'
    : room === 'hoop' ? 'embroidery'
      : room === 'reorder' ? 'sticker'
        : room === 'charm' ? 'charm'
          : 'leather'

export function ReferenceStudio(props: { request: () => GenerateRequest; channels?: readonly ChannelConfig[]; onAdvanced: () => void; historyHost?: HTMLElement | null; onModelsSaved?: (image: ModelPickerValue) => Promise<void>; panelActive?: boolean }): React.JSX.Element {
  const panelActive = props.panelActive ?? true
  const [facts, setFacts] = useState<ProductFacts>(() => { try { return { ...blank, ...JSON.parse(localStorage.getItem('etsy-reference-facts') || '{}') } } catch { return blank } })
  const [referenceDraft, setReferenceDraft] = useState<ReferenceDraft[]>(), [notes, setNotes] = useState('')
  const [referenceSession, setReferenceSession] = useState(0)
  const [count, setCount] = useState(4), [task, setTask] = useState<CreationTask>('redesign'), [copyTiming, setCopyTiming] = useState<'all' | 'selected'>('selected')
  const [resolution, setResolution] = useState<ReferenceResolution>(() => {
    try { return referenceResolution(localStorage.getItem(REFERENCE_RESOLUTION_KEY), referenceResolution(props.request().quality)) }
    catch { return '2k' }
  })
  const [roomOrder, setRoomOrder] = useState<WorkroomId[]>(() => readRoomOrder())
  const [room, setRoom] = useState<Workroom>(() => resolveInitialRoom(readRoomOrder()))
  const [roomModels, setRoomModels] = useState<RoomModelPrefs>(() => readRoomModelPrefs())
  const currentRequest = props.request()
  const hostModelChoice: ModelPickerValue = { channelId: currentRequest.channelId ?? '', model: currentRequest.model }
  const roomReqFor = (targetRoom: WorkroomId): GenerateRequest => {
    const resolved = resolveRoomModelChoice(targetRoom, roomModels, hostModelChoice, props.channels)
    return { ...currentRequest, channelId: resolved.choice.channelId, model: resolved.choice.model, quality: resolution }
  }
  const activeResolved = resolveRoomModelChoice(room, roomModels, hostModelChoice, props.channels)
  const activeRequest = (): GenerateRequest => ({ ...props.request(), channelId: activeResolved.choice.channelId, model: activeResolved.choice.model })
  const currentChannel = props.channels?.find(channel => channel.id === activeResolved.choice.channelId)
  const wireModel = currentChannel?.models.find(model => model.alias === activeResolved.choice.model)?.id ?? currentRequest.upstream ?? activeResolved.choice.model
  const only1K = referenceModelOnly1K(wireModel)
  const resolutionIssue = referenceResolutionIssue({ ...activeRequest(), quality: resolution }, props.channels)
  useEffect(() => { try { localStorage.setItem(REFERENCE_RESOLUTION_KEY, resolution) } catch { /* 存储不可用时，本页选择仍生效。 */ } }, [resolution])
  useEffect(() => { if (only1K && resolution !== '1k') setResolution('1k') }, [only1K, resolution])
  const [photography, setPhotography] = useState<PhotographySettings>(() => { const defaults = newFeltPhotography('redesign'); try { const size = props.request().size; return { ...defaults, aspect_ratio: size !== 'auto' ? size : defaults.aspect_ratio } } catch { return defaults } })
  const photoTouched = useRef(false)
  const generationRequest = (): GenerateRequest => ({ ...roomReqFor('felt'), size: photography.aspect_ratio, photography, materialPreset: CURRENT_MATERIAL })
  const countByMode = useRef<Record<CreativityMode, number>>({ preserve: 1, gentle: 4, balanced: 4, bold: 4 })
  const [creativity, setCreativity] = useState<CreativityMode>('balanced'), [autoCheck, setAutoCheck] = useState(true), [maxCalls, setMaxCalls] = useState(100)
  const [products, setProducts] = useState<EtsyProduct[]>([]), [groups, setGroups] = useState<CreationGroup[]>([]), [id, setId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [nameNotice, setNameNotice] = useState('')
  const [instruction, setInstruction] = useState(''), [tab, setTab] = useState<'titles' | 'description' | 'tags'>('titles')
  const [editing, setEditing] = useState(false), [actionBusy, setActionBusy] = useState(false)
  const [imagePreview, setImagePreview] = useState<{ images: CreationPreviewImage[]; index: number }>()
  const [modelSaving, setModelSaving] = useState(false)
  const [openRecord, setOpenRecord] = useState<Partial<Record<AuxiliaryWorkroomId, { id: string }>>>({})
  const [selectedAux, setSelectedAux] = useState<Partial<Record<AuxiliaryWorkroomId, string>>>({})
  const [visited, setVisited] = useState(() => new Set<Workroom>([room]))
  const [feltDrag, setFeltDrag] = useState(false)
  const feltDropRef = useRef<((files: File[]) => void) | null>(null)
  const [feltBatchMode, setFeltBatchMode] = useState<CreativeBatchMode>('standard')
  const [feltSuiteScenes, setFeltSuiteScenes] = useState<string[]>(['natural-tabletop', 'whitewashed-wood', 'soft-grey-felt', 'home-lifestyle'])
  const feltCurrentChoice = resolveRoomModelChoice('felt', roomModels, hostModelChoice, props.channels).choice
  const [feltCompareA, setFeltCompareA] = useState<{ channelId: string; model: string } | undefined>(() => {
    if (feltCurrentChoice.model) return feltCurrentChoice
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    return flat[0]
  })
  const [feltCompareB, setFeltCompareB] = useState<{ channelId: string; model: string } | undefined>(() => {
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    const a = feltCurrentChoice.model ? feltCurrentChoice : flat[0]
    return flat.find(item => !(item.channelId === a?.channelId && item.model === a?.model)) ?? flat[1] ?? flat[0]
  })
  useEffect(() => {
    const flat = (props.channels ?? []).flatMap(c => c.models.map(m => ({ channelId: c.id, model: m.alias })))
    if (!flat.length) return
    const nextA = feltCurrentChoice.model && flat.some(item => item.channelId === feltCurrentChoice.channelId && item.model === feltCurrentChoice.model)
      ? feltCurrentChoice
      : (feltCompareA?.model ? feltCompareA : flat[0])
    if (nextA && (!feltCompareA?.model || (feltCurrentChoice.model && (feltCurrentChoice.model !== feltCompareA.model || feltCurrentChoice.channelId !== feltCompareA.channelId)))) {
      setFeltCompareA(nextA)
    }
    if (!feltCompareB?.model || (nextA && feltCompareB.channelId === nextA.channelId && feltCompareB.model === nextA.model)) {
      const alt = flat.find(item => !(item.channelId === nextA?.channelId && item.model === nextA?.model)) ?? flat[1] ?? flat[0]
      if (alt) setFeltCompareB(alt)
    }
  }, [props.channels, feltCurrentChoice.channelId, feltCurrentChoice.model])
  const switchTo = (next: Workroom): void => {
    if (next === room) return
    document.querySelector('[data-export-notice][data-persistent="false"]')?.remove()
    setVisited(before => new Set(before).add(next)); setRoom(next); setImagePreview(undefined); setFeltDrag(false)
    writeSessionRoom(next)
  }
  const handleReorder = (nextOrder: WorkroomId[]): void => {
    setRoomOrder(writeRoomOrder(nextOrder))
  }
  const hoop = useCreativeStudio('hoop', panelActive && room === 'hoop', roomReqFor('hoop'), modelSaving, resolutionIssue, createdId => setSelectedAux(prev => ({ ...prev, hoop: createdId })))
  const reorder = useCreativeStudio('reorder', panelActive && room === 'reorder', roomReqFor('reorder'), modelSaving, resolutionIssue, createdId => setSelectedAux(prev => ({ ...prev, reorder: createdId })))
  const charm = useCreativeStudio('charm', panelActive && room === 'charm', roomReqFor('charm'), modelSaving, resolutionIssue, createdId => setSelectedAux(prev => ({ ...prev, charm: createdId })))
  const leather = useCreativeStudio('leather', panelActive && room === 'leather', roomReqFor('leather'), modelSaving, resolutionIssue, createdId => setSelectedAux(prev => ({ ...prev, leather: createdId })))
  const studio = room === 'hoop' ? hoop : room === 'charm' ? charm : room === 'leather' ? leather : reorder
  const roomLabel = STUDIO_MODULES.find(m => m.id === room)?.label ?? '当前'
  // 单工作台切换生图模型：仅写本工作台的独立偏好，绝不篡改全局宿主默认模型。
  const saveRoomModel = async (choice: ModelPickerValue): Promise<void> => {
    setRoomModels(prev => {
      const nextPrefs: RoomModelPrefs = { ...prev, [room]: choice }
      writeRoomModelPrefs(nextPrefs)
      return nextPrefs
    })
  }
  // 「设为全部工作台通用」：由 StudioModelPanel 先持久化后端全局默认模型，再清空各工作台独立覆写并同步宿主。
  const applyModelAllRooms = async (choice: ModelPickerValue): Promise<void> => {
    setRoomModels({})
    writeRoomModelPrefs({})
    await props.onModelsSaved?.(choice)
  }
  const modelSyncKey = `${room}\u0000${activeResolved.choice.channelId}\u0000${activeResolved.choice.model}\u0000${(props.channels ?? []).map(c => `${c.id}:${c.models.map(m => m.alias).join(',')}`).join('|')}`
  const compactModelDock = (includeResolution: boolean): React.JSX.Element => (
    <StudioModelPanel
      variant="compact"
      request={activeRequest}
      syncKey={modelSyncKey}
      roomLabel={roomLabel}
      roomCustomModel={activeResolved.isCustom}
      resolution={resolution}
      only1K={only1K}
      onResolutionChange={includeResolution ? setResolution : undefined}
      onSaved={saveRoomModel}
      onApplyAllRooms={applyModelAllRooms}
      onSaving={setModelSaving}
    />
  )
  const currentId = useRef(''), lock = useRef(false), requestKey = useRef(''), restoreRecent = useRef(true)
  const deletedProjects = useRef(new Set<string>()), namesSynced = useRef(false)
  const firstRefreshRef = useRef(true)
  const feltRefreshingRef = useRef(false)
  const feltDisposedRef = useRef(false)
  const feltHasPending = products.some(item => productStages(item).some(stage => ['queued', 'running'].includes(stage.status)))
  const only1KRef = useRef(only1K)
  only1KRef.current = only1K
  useEffect(() => {
    if (!panelActive) {
      setImagePreview(undefined)
      setFeltDrag(false)
    }
  }, [panelActive])
  const storedProduct = products.find(product => product.id === id)
  const accept = (value: EtsyProduct): void => { const merged = withLocalName(value); setProducts(previous => [merged, ...previous.filter(product => product.id !== merged.id)]) }
  const editor = useCopyEditor(storedProduct, accept)
  const { draft: copy, dirtyRef: dirty, saveState, setSaveState, save: saveCopy } = editor
  // 编辑中锁定本页的图片，远端选择变化不会把旧草稿显示在另一张图旁。
  const editingImage = storedProduct?.images.find(image => image.id === editor.editImageId)
  const product = editingImage && storedProduct ? { ...storedProduct, selectedImageId: editingImage.id, copyImageId: editingImage.id, copyStage: editingImage.copyStage ?? storedProduct.copyStage } : storedProduct
  const productRef = useRef(product); productRef.current = product
  const chosen = product?.images.find(image => image.id === product.selectedImageId) ?? product?.images.find(image => image.generation.status === 'completed')
  // 切换图片或重开项目时，以当前版本的摄影快照为准，避免继续精修时退回初始背景。
  useEffect(() => {
    if (chosen) {
      setPhotography(normalizePhotography(chosen.visualRules?.photography ?? product?.photography, defaultPhotography(product?.creationTask, true)))
      setResolution(only1K ? '1k' : referenceResolution(chosen.renderSettings?.quality ?? product?.request.quality))
    }
  }, [chosen?.id, product?.id])
  const references: ReferenceDraft[] = referenceDraft ?? product?.referenceFiles.map((file, index) => ({ src: asset(product, file), name: `参考图${index + 1}`, role: product.designReferences?.[index]?.role ?? (index === 0 ? 'subject' : 'detail'), note: product.designReferences?.[index]?.note ?? '' })) ?? []
  const chooseCreativity = (mode: CreativityMode): void => { countByMode.current[creativity] = count; setCreativity(mode); setCount(countByMode.current[mode]); requestKey.current = '' }
  const effectiveFeltCount = feltBatchMode === 'suite' ? feltSuiteScenes.length : feltBatchMode === 'ab-compare' ? 2 : count
  const minimumCalls = 1 + effectiveFeltCount * (1 + (autoCheck ? 1 : 0) + (copyTiming === 'all' ? 1 : 0))
  useEffect(() => { try { localStorage.setItem('etsy-reference-facts', JSON.stringify(facts)) } catch { /* 模板保存失败不影响宿主结果。 */ } }, [facts])
  useEffect(() => {
    feltDisposedRef.current = false
    try {
      const stored = localStorage.getItem('etsy-reference-current')
      restoreRecent.current = stored === null
      currentId.current = stored && stored !== newProjectKey ? stored : ''; setId(currentId.current)
      if (stored === newProjectKey) setFacts({ ...blank })
    } catch { /* 使用宿主项目列表恢复。 */ }
    return () => { feltDisposedRef.current = true }
  }, [])
  useEffect(() => {
    const shouldSync = panelActive && (room === 'felt' || feltHasPending)
    if (!shouldSync) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = async (): Promise<void> => {
      if (stopped || feltDisposedRef.current) return
      if (feltRefreshingRef.current) {
        if (feltHasPending) timer = setTimeout(() => { void refresh() }, 1000)
        return
      }
      feltRefreshingRef.current = true
      try {
        const localNames = readLocalNames()
        const [rawList, rawGroups] = await Promise.all([
          etsyCall<EtsyProduct[]>('list'),
          etsyCall<CreationGroup[]>('groups').catch(() => undefined),
        ])
        const list = rawList.filter(product => !deletedProjects.current.has(product.id)).map(product => withLocalName(product, localNames))
        if (stopped || feltDisposedRef.current) return
        setProducts(list)
        if (Array.isArray(rawGroups)) setGroups(rawGroups)
        // 宿主重启后第一次刷新时，把因旧路由缺失而暂存在本机的名称写回创作档案。
        if (!namesSynced.current) {
          namesSynced.current = true
          if (Object.keys(localNames).length) void (async () => {
            for (const [projectId, name] of Object.entries(localNames)) {
              if (!list.some(item => item.id === projectId)) continue
              try { await etsyCall('rename', { id: projectId, name }); clearLocalName(projectId); setNameNotice('') }
              catch { /* 路由仍不可用，继续保留本机名称。 */ }
            }
          })()
        }
        if (restoreRecent.current) {
          restoreRecent.current = false
          const recent = list.find(product => product.source === 'reference')
          if (recent) { currentId.current = recent.id; setId(recent.id); setFacts(structuredClone(recent.facts)); setCreativity(creativityMode(recent.creativity)) }
        }
        const active = list.find(product => product.id === currentId.current)
        if (firstRefreshRef.current && active) { setFacts(structuredClone(active.facts)); setCreativity(creativityMode(active.creativity)); setTask(active.creationTask ?? 'redesign'); setCount(Math.min(4, Math.max(1, active.referencePlan?.plans.length ?? 4))); setCopyTiming(active.copyTiming ?? 'all'); setResolution(only1KRef.current ? '1k' : referenceResolution(active.images.find(image => image.id === active.selectedImageId)?.renderSettings?.quality ?? active.request.quality)); setPhotography(normalizePhotography(active.photography, defaultPhotography(active.creationTask, true))); photoTouched.current = !!active.photography }
        firstRefreshRef.current = false
        const listHasPending = list.some(item => productStages(item).some(stage => ['queued', 'running'].includes(stage.status)))
        if (listHasPending && !stopped && !feltDisposedRef.current) {
          timer = setTimeout(() => { void refresh() }, 1000)
        }
      } catch (caught) {
        if (!stopped && !feltDisposedRef.current) {
          setError(caught instanceof Error ? caught.message : '项目读取失败')
          if (feltHasPending) timer = setTimeout(() => { void refresh() }, 3000)
        }
      } finally {
        feltRefreshingRef.current = false
      }
    }
    void refresh()
    return () => {
      stopped = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [panelActive, room, feltHasPending])
  const selectProject = (next: string): void => {
    if (dirty.current) { setError('文案还有未保存修改，请先保存'); return }
    restoreRecent.current = false
    setReferenceSession(previous => previous + 1)
    currentId.current = next; setId(next); setReferenceDraft(undefined); setError(''); setEditing(false); setInstruction(''); setNotes(''); setTab('titles'); setSaveState('已保存'); requestKey.current = ''
    editor.reset(); const record = products.find(product => product.id === next)
    setFacts(record ? structuredClone(record.facts) : { ...blank }); setCreativity(creativityMode(record?.creativity)); setTask(record?.creationTask ?? 'redesign'); setCount(Math.min(4, Math.max(1, record?.referencePlan?.plans.length ?? 4))); setCopyTiming(record?.copyTiming ?? (record ? 'all' : 'selected')); setPhotography(record ? normalizePhotography(record.photography, defaultPhotography(record.creationTask, true)) : newFeltPhotography('redesign')); photoTouched.current = !!record?.photography
    if (record) setResolution(only1K ? '1k' : referenceResolution(record.images.find(image => image.id === record.selectedImageId)?.renderSettings?.quality ?? record.request.quality))
    try { localStorage.setItem('etsy-reference-current', next || newProjectKey) } catch { /* 项目本身已保存。 */ }
  }
  const deleteProject = async (projectId: string): Promise<void> => {
    if (dirty.current) throw new Error('请先保存文案修改，再删除创作')
    await etsyCall('delete', { id: projectId })
    clearLocalName(projectId)
    deletedProjects.current.add(projectId)
    setProducts(previous => previous.filter(product => product.id !== projectId))
    if (currentId.current === projectId) selectProject('')
  }
  // 只改列表显示名：优先走后端 rename，复用返回的整份项目，避免本地拼装丢失图片与文案状态。
  // 宿主仍是旧路由表时，先落在本机，重启后由首次刷新自动同步。
  const renameProject = async (projectId: string, name: string): Promise<void> => {
    try {
      const next = await etsyCall<EtsyProduct>('rename', { id: projectId, name })
      clearLocalName(projectId)
      accept(next)
      setNameNotice('')
      return
    } catch (caught) {
      if (!(caught instanceof EtsyRouteError)) throw caught
      writeLocalName(projectId, name)
      setProducts(previous => previous.map(item => item.id === projectId ? { ...item, displayName: name } : item))
      setNameNotice('名称已在本机生效；完全重启宿主后会自动同步到创作档案。')
    }
  }
  const createGroup = async (name: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('create-group', { name })
    setGroups(next)
    return next
  }
  const renameGroup = async (groupId: string, name: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('rename-group', { groupId, name })
    setGroups(next)
    return next
  }
  const deleteGroup = async (groupId: string): Promise<CreationGroup[]> => {
    const next = await etsyCall<CreationGroup[]>('delete-group', { groupId })
    setGroups(next)
    setProducts(previous => previous.map(item => item.groupId === groupId ? { ...item, groupId: undefined } : item))
    return next
  }
  const moveProjectGroup = async (projectId: string, groupId: string): Promise<void> => {
    const next = await etsyCall<EtsyProduct>('move-group', { id: projectId, groupId })
    accept(next)
  }
  const create = async (): Promise<void> => {
    if (lock.current || dirty.current || modelSaving) return
    if (resolutionIssue) { setError(resolutionIssue); return }
    lock.current = true; setBusy(true); setError('')
    if (!requestKey.current) requestKey.current = `reference-${crypto.randomUUID()}`
    try {
      if (!references.length) throw new Error('请先上传参考图片')
      if (!Number.isInteger(maxCalls) || maxCalls < minimumCalls) throw new Error(`当前设置至少需要 ${minimumCalls} 次调用额度`)
      const referenceInputs = await Promise.all(references.map(async (reference, index) => {
        let dataUrl = reference.src
        if (!dataUrl.startsWith('data:')) { const response = await fetch(dataUrl); if (!response.ok) throw new Error('参考图读取失败'); dataUrl = await asDataUrl(await response.blob()) }
        return { dataUrl, role: index === 0 ? 'subject' : reference.role, note: reference.note }
      }))
      const next = await etsyCall<EtsyProduct>('reference', {
        requestKey: requestKey.current,
        references: referenceInputs,
        count: effectiveFeltCount,
        batchMode: feltBatchMode,
        ...(feltBatchMode === 'suite' ? { suiteScenes: feltSuiteScenes } : {}),
        ...(feltBatchMode === 'ab-compare' && feltCompareA ? { compareModelA: feltCompareA } : {}),
        ...(feltBatchMode === 'ab-compare' && feltCompareB ? { compareModel: feltCompareB } : {}),
        creationTask: task,
        photography,
        copyTiming,
        facts,
        notes,
        creativity,
        maxCalls: Math.max(maxCalls, minimumCalls),
        autoCheck,
        generation: generationRequest(),
        ...(product ? { previousProjectId: product.id } : {}),
      })
      restoreRecent.current = false; currentId.current = next.id; setId(next.id); setReferenceDraft(undefined); accept(next); editor.reset(); setEditing(false); requestKey.current = ''
      try { localStorage.setItem('etsy-reference-current', next.id) } catch { /* 不影响宿主保存。 */ }
    } catch (caught) { setError(caught instanceof Error ? caught.message : '提交失败') }
    finally { lock.current = false; setBusy(false) }
  }
  const action = async (name: string, body: Record<string, unknown> = {}, onError?: (message: string) => void): Promise<boolean> => {
    if (body.generation && (name === 'revise' || name === 'generate-views' || name === 'retry' && body.stage === 'generation')) {
      const issue = referenceResolutionIssue(body.generation as GenerateRequest, props.channels)
      if (issue) { setError(issue); onError?.(issue); return false }
    }
    const current = productRef.current
    if (!current || lock.current) { onError?.('正在处理上一个操作，请稍候'); return false }
    if (dirty.current) { const message = '请先保存当前文案修改'; setError(message); onError?.(message); return false }
    if (name === 'retry' && body.stage !== 'generation' && body.confirmUnknown !== true) {
      const image = current.images.find(item => item.id === body.imageId)
      const stage = body.stage === 'quality' ? image?.quality : image?.copyStage ?? current.copyStage
      if (stage?.status === 'unknown') { if (!window.confirm('上次请求结果不明，重新准备会增加一次调用，继续吗？')) return false; body = { ...body, confirmUnknown: true } }
    }
    lock.current = true; setActionBusy(true)
    try { setError(''); accept(await etsyCall<EtsyProduct>(name, { id: current.id, ...body })); return true }
    catch (caught) { const message = caught instanceof Error ? caught.message : '操作失败'; setError(message); onError?.(message); return false }
    finally { lock.current = false; setActionBusy(false) }
  }
  const changeCopy = (patch: Partial<EtsyCopy>): void => {
    const active = productRef.current
    if (active && (active.copyStage.status === 'running' || (active.copyImageId && active.selectedImageId && active.copyImageId !== active.selectedImageId))) { setError('当前方案文案尚未完成，请稍候'); return }
    editor.change(patch)
  }
  const copyText = async (): Promise<void> => {
    if (!copy) return
    const imageId = chosen?.id
    if (!await saveCopy()) return
    const committed = editor.committedCopy(imageId)
    if (!committed) return
    try { await navigator.clipboard.writeText(listingText(committed)); setSaveState('已复制') }
    catch { setError('复制失败，可选中文字后复制') }
  }
  const exportCurrent = async (): Promise<void> => {
    const current = productRef.current, imageId = chosen?.id
    if (!current || !await saveCopy()) return
    try { await downloadImageZip(`${ETSY_API}/export?id=${encodeURIComponent(current.id)}${imageId ? `&imageId=${encodeURIComponent(imageId)}` : ''}`, `etsy-${current.id}.zip`) }
    catch (error) { setError(error instanceof Error ? error.message : '导出失败') }
  }
  const retryImage = async (image: ProductImage): Promise<void> => {
    const confirmUnknown = image.generation.status === 'unknown'
    if (confirmUnknown && !window.confirm('上次生图结果不明。重新生成会增加一次调用，继续吗？')) return
    await action('retry', { stage: 'generation', imageId: image.id, confirmUnknown, generation: generationRequest() })
  }
  const redownloadImage = async (image: ProductImage): Promise<void> => {
    await action('redownload', { imageId: image.id })
  }
  const updateFacts = async (): Promise<void> => {
    if (!product) return
    if (dirty.current) { setError('请先保存当前文案修改'); return }
    try { const latest = await etsyCall<EtsyProduct>('get', { id: product.id }); const confirmed = { ...facts, name: facts.name.trim() || latest.facts.name, requirements: latest.facts.requirements }; const next = await etsyCall<EtsyProduct>('facts', { id: product.id, facts: confirmed, revision: latest.revision }); accept(next); if (!next.cancelled && next.copyMode !== 'per-image') await action('retry', { stage: 'copy', imageId: chosen?.id }) }
    catch (caught) { setError(caught instanceof Error ? caught.message : '商品资料保存失败') }
  }
  const cards = product ? product.images.filter(image => image.kind !== 'view').map((image, index) => {
    const plan = product.referencePlan?.plans.find(plan => plan.id === image.planId)
      ?? { id: image.planId ?? image.id, name: `方案 ${index + 1}`, direction: '', changes: [] as string[], prompt: '' }
    const planIndex = product.referencePlan?.plans.findIndex(value => value.id === plan.id) ?? index
    return { plan, image: image as ProductImage | undefined, index: planIndex >= 0 ? planIndex : index }
  }) : Array.from({ length: count }, (_, index) => { const directions = (creativityOptions.find(option => option.value === creativity) ?? creativityOptions[1]).directions; const direction = directions[index % directions.length]; return { plan: { id: `plan-${index + 1}`, name: `${direction}${index >= 4 ? ' · 延伸' : ''}`, direction, changes: [] as string[], prompt: '' }, image: undefined as ProductImage | undefined, index } })
  const previewEntries: CreationPreviewImage[] = product ? [...cards, ...product.images.filter(image => image.kind === 'view').map((image, index) => ({ image, index, plan: { name: viewAngles.find(angle => angle.value === image.angle)?.label ?? '角度图' } }))].flatMap(({ plan, image, index }) => image?.files.map((file, fileIndex) => ({
    id: `${image.id}:${file}`, src: asset(product, file), title: `${plan.name} · ${image.parentImageId ? `修改版 ${image.version ?? 2}` : '初始方案'}${image.files.length > 1 ? ` · 第 ${fileIndex + 1} 张` : ''}`,
    downloadName: `${product.displayName?.trim() || product.facts.name}_${plan.name}_方案${index + 1}_版本${image.version ?? 1}_${fileIndex + 1}`.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 110).replace(/[. ]+$/g, '') + `.${file.split('.').at(-1)}`,
  })) ?? []) : []
  const openImage = (imageId: string): void => {
    const index = previewEntries.findIndex(entry => entry.id.startsWith(`${imageId}:`))
    if (index >= 0) setImagePreview({ images: previewEntries, index })
  }
  const staleCopy = !!product?.copyImageId && chosen?.id !== product.copyImageId
  const updatingCopy = product?.copyStage.status === 'running' || product?.copyStage.status === 'queued'
  const activeTask = product && productStages(product).some(stage => ['queued', 'running'].includes(stage.status))
  const feltPhaseRank: Record<StudioProgressPhase, number> = {
    submitted: 0, analyzing: 1, dispatching: 2, generating: 3, fetching: 4, finalizing: 5, completed: 6,
  }
  const feltRunningImages = product?.images.filter(image => image.generation.status === 'running') ?? []
  const feltQueuedImages = product?.images.filter(image => image.generation.status === 'queued') ?? []
  const feltCompletedImages = product?.images.filter(image => image.generation.status === 'completed' && image.files.length > 0).length ?? 0
  const feltTotalImages = Math.max(1, product?.images.length ?? count)
  const feltMinQueuePos = product?.images.reduce<number | undefined>((min, img) => {
    const pos = img.generation.queuePosition
    if (!pos || pos <= 0) return min
    return min === undefined || pos < min ? pos : min
  }, undefined)
  const feltLiveProgress = ((): { phase: StudioProgressPhase; startedAt?: number; runKey: string; badge: string; detail?: string; queuePosition?: number } | undefined => {
    if (busy) {
      return { phase: 'submitted', runKey: `submit-${requestKey.current || referenceSession}`, badge: `${count} 张` }
    }
    if (!product) return undefined
    const planningStatus = product.planning?.status
    if (planningStatus === 'queued') {
      return { phase: 'submitted', startedAt: product.createdAt, runKey: product.id, badge: `${feltTotalImages} 张`, queuePosition: product.planning?.queuePosition }
    }
    if (planningStatus === 'running') {
      return {
        phase: 'analyzing',
        startedAt: product.planning?.startedAt ?? product.createdAt,
        runKey: product.id,
        badge: `${feltTotalImages} 张`,
        detail: product.planning && product.planning.attempts > 1 ? '方案不够完整，正在自动补充并重新规划…' : undefined,
      }
    }
    if (feltRunningImages.length > 0) {
      const executing = feltRunningImages.filter(img => !(img.generation.queuePosition && img.generation.queuePosition > 0))
      const bestPhase = executing.length > 0
        ? executing.reduce<StudioProgressPhase>((best, img) => {
          const mapped = img.generation.phase === 'queued' || img.generation.phase === 'preparing'
            ? 'dispatching'
            : img.generation.phase
              ? stageToProgressPhase(img.generation.phase)
              : 'generating'
          return feltPhaseRank[mapped] > feltPhaseRank[best] ? mapped : best
        }, 'dispatching')
        : 'dispatching'
      const earliest = feltRunningImages.reduce<number | undefined>((min, img) => {
        const t = img.generation.startedAt
        return t && (min === undefined || t < min) ? t : min
      }, undefined) ?? product.createdAt
      return {
        phase: bestPhase,
        startedAt: earliest,
        runKey: `${product.id}-${product.round ?? 1}`,
        badge: `已完成 ${feltCompletedImages} / ${feltTotalImages} 张`,
        queuePosition: executing.length === 0 ? feltMinQueuePos : undefined,
      }
    }
    if (feltQueuedImages.length > 0) {
      return {
        phase: 'dispatching',
        startedAt: product.planning?.finishedAt ?? product.createdAt,
        runKey: `${product.id}-${product.round ?? 1}`,
        badge: `已完成 ${feltCompletedImages} / ${feltTotalImages} 张`,
        queuePosition: feltMinQueuePos,
      }
    }
    return undefined
  })()
  const copiesReady = product?.images.filter(image => image.kind !== 'view' && image.files.length && imageCopyStage(product, image).status === 'completed' && !product.imageCopies?.[image.id]?.copy.fieldIssues?.length && (product.imageCopies?.[image.id]?.factsRevision ?? product.copyFactsRevision ?? 1) === (product.factsRevision ?? 1)).length ?? 0
  const missingCopies = product?.images.filter(image => image.kind !== 'view' && image.files.length && !['completed', 'queued', 'running'].includes(imageCopyStage(product, image).status)).length ?? 0
  const storedSelectedCopy = chosen && product ? product.imageCopies?.[chosen.id]?.copy ?? (product.copyImageId === chosen.id ? product.copy : undefined) : undefined
  const languageNeedsUpdate = !!storedSelectedCopy && !listingUsesEnglish(storedSelectedCopy)
  const copyError = product?.copyStage.error && /商品事实：(name|id|designName|direction|changes)$/.test(product.copyStage.error) ? '旧版文案尚未按新规则准备。请点击下方「准备当前文案」，图片已保留。' : product?.copyStage.error
  const readyCopy = !!product?.selectionConfirmed && product.facts.confirmed && product.facts.type !== 'unspecified' && (product.facts.type !== 'physical_felt' || product.facts.authenticityConfirmed)
  const copyEmpty = !product ? '先探索设计，选定主图后准备标题和文案。'
    : languageNeedsUpdate && !updatingCopy ? '这张图的旧稿需要整理，可重新准备或保留原稿。'
    : product.copyStage.status === 'failed' ? '文案未完成，图片和版本已保留。请根据上方原因处理后重试。'
    : product.copyStage.status === 'unknown' ? '上次文案请求结果不明，请先核对，避免连续重试。'
    : product.copyStage.status === 'cancelled' ? '文案任务已取消，已有图片仍可查看。'
    : product.copyStage.status === 'skipped' ? chosen ? '当前图片尚未准备文案，可点击下方按钮准备。' : '本次未启动文案，请先处理图片或分析阶段的问题。'
    : product.copyStage.status === 'running' ? '正在为当前图片准备文案，请稍候…' : '当前图片的文案正在等待准备，准备好后会自动出现。'
  const history = <CreationHistory scope="felt" products={products} groups={groups} selectedId={id} disabled={busy} notice={nameNotice} onSelect={selectProject} onDelete={deleteProject} onRename={renameProject} onCreateGroup={createGroup} onRenameGroup={renameGroup} onDeleteGroup={deleteGroup} onMoveGroup={moveProjectGroup} />
  const auxRoom: AuxiliaryWorkroomId | undefined = room === 'hoop' || room === 'reorder' || room === 'charm' || room === 'leather' ? room : undefined
  const auxSelectedId = !auxRoom
    ? ''
    : (selectedAux[auxRoom] !== undefined
      ? selectedAux[auxRoom]!
      : (studio.history[0]?.id ?? ''))
  const sidebar = room === 'felt'
    ? history
    : <StudioShelf
        key={auxRoom}
        kind={auxRoom!}
        items={studio.history}
        groups={studio.groups}
        selectedId={auxSelectedId}
        notice={studio.nameNotice}
        onOpen={recordId => {
          setSelectedAux(prev => ({ ...prev, [auxRoom!]: recordId }))
          setOpenRecord(prev => ({ ...prev, [auxRoom!]: { id: recordId } }))
        }}
        onDelete={async recordId => {
          await studio.change('delete', recordId)
          if (auxSelectedId === recordId) {
            setSelectedAux(prev => ({ ...prev, [auxRoom!]: '' }))
            setOpenRecord(prev => ({ ...prev, [auxRoom!]: { id: '' } }))
          }
        }}
        onCancel={async recordId => { await studio.change('cancel', recordId) }}
        onRename={studio.rename}
        onCreateGroup={studio.createGroup}
        onRenameGroup={studio.renameGroup}
        onDeleteGroup={studio.deleteGroup}
        onMoveGroup={studio.moveGroup}
      />
  const feltRunningCount = products.filter(item => productStages(item).some(stage => ['queued', 'running'].includes(stage.status))).length
  const completedDesigns = product ? product.images.filter(img => img.kind !== 'view' && img.files.length > 0) : []
  const chosenHeroIdx = chosen ? completedDesigns.findIndex(img => img.id === chosen.id) : -1
  const stepFeltHero = (delta: -1 | 1): void => {
    if (completedDesigns.length < 2 || actionBusy || editor.dirty) return
    const nextIdx = ((chosenHeroIdx >= 0 ? chosenHeroIdx : 0) + delta + completedDesigns.length) % completedDesigns.length
    const target = completedDesigns[nextIdx]
    if (target) void action('select', { imageId: target.id })
  }
  const chosenDownloadName = chosen?.files[0]
    ? previewEntries.find(entry => entry.id === `${chosen.id}:${chosen.files[0]}`)?.downloadName
    : undefined

  const totalRunningCount = feltRunningCount + hoop.runningCount + reorder.runningCount + charm.runningCount + leather.runningCount
  const totalCompletedCount = products.reduce((sum, p) => sum + p.images.filter(img => img.generation.status === 'completed' && img.files.length > 0).length, 0)
    + hoop.history.reduce((sum, item) => sum + item.images.length, 0)
    + reorder.history.reduce((sum, item) => sum + item.images.length, 0)
    + charm.history.reduce((sum, item) => sum + item.images.length, 0)
    + leather.history.reduce((sum, item) => sum + item.images.length, 0)
  const totalFailedCount = products.reduce((sum, p) => sum + p.images.filter(img => img.generation.status === 'failed').length, 0)
    + [...hoop.history, ...reorder.history, ...charm.history, ...leather.history].filter(item => !item.pending && !!item.error).length

  return <EasterEggProvider generatingCount={totalRunningCount}>
  <EasterEggTaskObserver completedCount={totalCompletedCount} failedCount={totalFailedCount} />
  {panelActive ? <>
    <BearCharacter />
    <GravityEffect />
    <EasterEggDebugPanel activeTheme={roomToProgressTheme(room)} />
  </> : null}
  <div className={shell.shell} data-reference-studio="" data-studio-room={room} data-current-project={id || 'new'}>
    {panelActive && imagePreview ? <CreationImageViewer images={imagePreview.images} index={imagePreview.index} onIndex={index => setImagePreview(current => current ? { ...current, index } : undefined)} onClose={() => setImagePreview(undefined)} /> : null}
    <StudioNavigation
      selected={room}
      order={roomOrder}
      onSelect={switchTo}
      onReorder={handleReorder}
      advanced={props.onAdvanced}
      running={{
        felt: feltRunningCount,
        hoop: hoop.runningCount,
        reorder: reorder.runningCount,
        charm: charm.runningCount,
        leather: leather.runningCount,
      }}
    />
    {props.historyHost ? createPortal(sidebar, props.historyHost) : null}
    {room === 'reorder' && (
      <div className={css.studio + ' ' + css.sharedControls}>
        <StudioModelPanel
          variant="bar"
          request={activeRequest}
          syncKey={modelSyncKey}
          roomLabel={roomLabel}
          roomCustomModel={activeResolved.isCustom}
          onSaved={saveRoomModel}
          onApplyAllRooms={applyModelAllRooms}
          onSaving={setModelSaving}
        />
        <label className={css.sharedResolution}>AI 分辨率
          <select aria-label="工作台分辨率" value={resolution} onChange={event => setResolution(referenceResolution(event.target.value))}>
            {referenceResolutions.map(value => <option key={value} value={value} disabled={only1K && value !== '1k'}>{value.toUpperCase()}</option>)}
          </select>
        </label>
      </div>
    )}
    <div
      className={css.studio + ' ' + css.feltFrame}
      hidden={room !== 'felt'}
      data-felt-drop-zone=""
      data-file-drag={feltDrag ? 'true' : undefined}
      onDragOver={event => {
        if (!Array.from(event.dataTransfer.types).includes('Files')) return
        event.preventDefault(); event.stopPropagation()
        event.dataTransfer.dropEffect = 'copy'
        setFeltDrag(true)
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setFeltDrag(false)
      }}
      onDrop={event => {
        event.preventDefault(); event.stopPropagation(); setFeltDrag(false)
        const files = [...event.dataTransfer.files]
        if (files.length) feltDropRef.current?.(files)
      }}
    >
    {feltDrag && room === 'felt' ? (
      <div className={css.feltDropOverlay} aria-hidden="true">
        <div className={css.feltDropCard}>
          <Upload size={26} />
          <strong>松开鼠标导入到羊毛毡参考图</strong>
          <span>支持一次拖入 1～5 张参考图片</span>
        </div>
      </div>
    ) : null}
    <div className={css.workspace}>
    {!props.historyHost && room === 'felt' ? <aside className={css.historyFallback}>{history}</aside> : null}
    <div className={css.scroll}>
      <section className={css.workbench} aria-label="参考图与创作设置">
        <div className={css.stage}>
        {product && chosen?.files[0] ? (
          <section className={css.feltHero} aria-label="当前选中成品预览">
            <div className={css.feltHeroHead}>
              <div className={css.feltHeroTitleWrap}>
                <span className={css.feltBreadcrumb}>羊毛毡 / 我的创作</span>
                <h2 className={css.feltHeroTitle}>{product.displayName?.trim() || product.facts.name}</h2>
              </div>
              <div className={css.feltHeroActions}>
                <button type="button" className={css.heroGhostBtn} onClick={() => openImage(chosen.id)}>
                  <Expand size={14} />全屏查看
                </button>
                <ImageDownloadLink className={css.heroDownloadBtn} href={asset(product, chosen.files[0])} download={chosenDownloadName}>
                  <Download size={14} />保存原图
                </ImageDownloadLink>
              </div>
            </div>
            <div className={css.feltHeroCanvas}>
              {completedDesigns.length > 1 ? (
                <button type="button" className={`${css.heroArrow} ${css.heroPrev}`} aria-label="上一张方案" disabled={actionBusy || editor.dirty} onClick={() => stepFeltHero(-1)}>
                  <ChevronLeft size={18} />
                </button>
              ) : null}
              <button type="button" className={css.feltHeroImageBtn} aria-label="主图查看大图" onClick={() => openImage(chosen.id)}>
                <img src={asset(product, chosen.files[0])} alt={product.displayName?.trim() || product.facts.name} />
              </button>
              {completedDesigns.length > 1 ? (
                <button type="button" className={`${css.heroArrow} ${css.heroNext}`} aria-label="下一张方案" disabled={actionBusy || editor.dirty} onClick={() => stepFeltHero(1)}>
                  <ChevronRight size={18} />
                </button>
              ) : null}
            </div>
            {completedDesigns.length > 1 ? (
              <div className={css.feltHeroThumbs} aria-label="快速切换方案缩略图">
                {completedDesigns.map((img, i) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`切换到第 ${i + 1} 张方案`}
                    aria-pressed={img.id === chosen.id}
                    disabled={actionBusy || editor.dirty}
                    onClick={() => { void action('select', { imageId: img.id }) }}
                  >
                    <img src={asset(product, img.files[0])} alt="" />
                  </button>
                ))}
              </div>
            ) : null}
            <div className={css.feltHeroMeta}>
              {chosen.slotLabel ? <span className={css.feltMetaPill}>{chosen.slotLabel}</span> : null}
              {feltImageTag(product, chosen) ? <span className={css.feltMetaPill} data-felt-model-tag="">{feltImageTag(product, chosen)}</span> : null}
              {chosen.metadata ? <small title={metadataHint(chosen.metadata)}>{metadataLabel(chosen.metadata)}</small> : null}
            </div>
          </section>
        ) : null}
        <DesignReferences
          active={panelActive && room === 'felt' && !imagePreview}
          key={`${id}:${referenceSession}`}
          value={references}
          onChange={value => { setReferenceDraft(value); requestKey.current = '' }}
          onError={setError}
          registerDrop={fn => { feltDropRef.current = fn }}
        />
      {error ? <p className={css.error} role="alert">{error}</p> : null}
      {feltLiveProgress ? (
        <div className={css.progressBanner}>
          <StudioProgressBar
            theme="wool"
            mode="felt"
            variant="banner"
            phase={feltLiveProgress.phase}
            runKey={feltLiveProgress.runKey}
            startedAt={feltLiveProgress.startedAt}
            badge={feltLiveProgress.badge}
            detail={feltLiveProgress.detail}
            model={product?.request.model || currentRequest.model}
            done={feltCompletedImages}
            total={feltTotalImages}
            queuePosition={feltLiveProgress.queuePosition}
            stages={product && product.planning?.status !== 'running' && product.planning?.status !== 'queued'
              ? product.images.map(img => ({ status: img.generation.status, phase: img.generation.phase, startedAt: img.generation.startedAt, queuePosition: img.generation.queuePosition }))
              : undefined}
            stopLabel="停止未完成任务"
            onStop={activeTask ? () => { void action('cancel') } : undefined}
          />
        </div>
      ) : product?.planning ? (
        <div className={css.progress} role="status"><span>{product.planning.status === 'completed' ? `✓ 已完成参考图分析与${product.referencePlan?.plans.length ?? count}方案规划` : `参考图分析${stageText[product.planning.status]}`}</span>{product.planning.error ? <span className={css.error}>{product.planning.error}</span> : null}<span>{product.images.filter(image => image.generation.status === 'completed').length} 张图片已保存 · {copiesReady} 份图文已就绪</span>{activeTask ? <button type="button" onClick={() => { void action('cancel') }}>停止未完成任务</button> : null}</div>
      ) : null}
        <section><div className={css.sectionHeading}><h3>{product ? `设计探索（${product.images.filter(image => image.kind !== 'view' && image.files.length).length}）${product.round ? ` · 第${product.round}轮` : ''}` : `${count}个设计方案`}</h3><small>{product ? '选中设计后可继续精修或确定主设计' : '上传后根据主体细节规划'}</small></div><div className={product ? css.grid : css.directions}>
          {cards.map(({ plan, image, index }) => {
            if (!product) {
              const Icon = directionIcons[index % directionIcons.length]
              return <article key={plan.id} data-design-plan={plan.id} className={css.direction}>
                <Icon size={23} strokeWidth={1.6} aria-hidden="true" /><h4>{plan.name}</h4><small>{String(index + 1).padStart(2, '0')}</small>
              </article>
            }
            const pending = image?.generation.status === 'running'
            const selected = !!image && chosen?.id === image.id
            const copyState = product && image ? imageCopyStage(product, image) : undefined
            const oldQuality = !!image?.report && (image.qualityFactsRevision ?? 1) !== (product?.factsRevision ?? 1)
            return <article className={css.design} key={image?.id ?? plan.id} data-design-plan={plan.id} data-creation-image={image?.id ?? plan.id} data-selected={selected ? 'true' : undefined}>
              <div className={css.designImage}>{image?.files[0] && product ? <button type="button" className={css.previewTrigger} aria-label={`查看大图：${plan.name}`} onClick={() => openImage(image.id)}><img src={asset(product, image.files[0])} alt={`设计方案 ${index + 1}`} /><span className={css.previewHint}>点击查看大图</span></button> : <div className={css.placeholder}><span>0{index + 1}</span><small>{product ? product.planning?.status === 'running' ? '正在读图规划' : image?.generation.status === 'running' ? (image.generation.phase === 'fetching' ? '回传原图中' : image.generation.phase === 'finalizing' ? '清理元数据中' : '云端绘图中') : stageText[image?.generation.status ?? 'queued'] : '等待你的参考图'}</small></div>}{pending ? <span className={css.working}>{image?.generation.phase === 'fetching' ? '模型已出图，正在回传…' : image?.generation.phase === 'finalizing' ? '正在清理元数据…' : '云端绘图中…'}</span> : null}{image?.report ? <span className={css.quality} data-quality={image.report.status}>{oldQuality ? '旧资料检查' : image.report.status === 'PASS' ? '可用建议' : image.report.status === 'REVISE' ? '建议修改' : image.report.status === 'REJECT' ? '需重点复核' : '待确认'}</span> : null}</div>
              <div className={css.designBody}><h4>{image?.slotLabel ? `${image.slotLabel} · ${plan.name}` : plan.name}</h4><span className={css.versionLabel}>{image?.parentImageId ? `修改版 · 版本 ${image.version ?? 2}` : '初始方案'}</span>{feltImageTag(product, image) ? <span className={css.feltMetaPill} data-felt-card-model-tag="">{feltImageTag(product, image)}</span> : null}{image?.files.length ? <span className={css.copyState} data-image-copy-state={copyState?.status}>{copyState?.status === 'completed' ? product?.imageCopies?.[image!.id]?.copy.fieldIssues?.length ? '部分文案待补齐' : '✓ 图文已就绪' : copyState?.status === 'failed' ? '文案未完成' : copyState?.status === 'unknown' ? '文案需核对' : copyState?.status === 'cancelled' ? '文案已停止' : copyState?.status === 'skipped' ? '可按需准备文案' : '图片已保存 · 文案准备中'}</span> : null}{image?.generation.error ? <p className={css.error}>{image.generation.error}</p> : null}<button type="button" className={selected ? css.selectedButton : ''} disabled={!image?.files.length || actionBusy || editor.dirty} onClick={() => { if (image) void action('select', { imageId: image.id }) }}>{selected ? '✓ 当前图片' : image?.parentImageId ? `选择修改版 ${index + 1} · 版本 ${image.version ?? 2}` : `选择方案 ${index + 1}`}</button>
              {image && image.generation.status === 'failed' && image.generation.redownloadAvailable ? <button type="button" className={css.selectedButton} data-redownload-image={image.id} disabled={actionBusy} onClick={() => { void redownloadImage(image) }}>免费重下原图（不扣费）</button> : null}
              {image && ['failed', 'cancelled', 'unknown'].includes(image.generation.status) ? <button type="button" disabled={actionBusy} onClick={() => { void retryImage(image) }}>{image.generation.status === 'unknown' ? '确认后重新生成' : '重试这张图'}</button> : null}
              {image?.files[0] && product ? <div className={css.imageActions}><button type="button" onClick={() => openImage(image.id)}>查看大图</button><ImageDownloadLink href={asset(product, image.files[0])} download={previewEntries.find(entry => entry.id === `${image.id}:${image.files[0]}`)?.downloadName}>下载原图</ImageDownloadLink></div> : null}
              {plan.direction || image?.editInstruction ? <details className={css.report}><summary>{image?.parentImageId ? '查看修改说明' : '查看设计说明'}</summary><p>{image?.editInstruction || plan.direction}</p>{!image?.parentImageId && plan.changes.length ? <small>{plan.changes.join(' · ')}</small> : null}</details> : null}
              {image?.metadata && <small className={css.metadata} title={metadataHint(image.metadata)} data-metadata-status={image.metadata.status}>{metadataLabel(image.metadata)}</small>}
              {image?.report ? <details className={css.report}><summary>检查建议</summary>{oldQuality ? <small>资料已更新，以下检查对应旧资料。</small> : null}<p>{image.report.summary}</p><PreservationReport report={image.report} />{image.report.issues.map((issue, i) => <div key={i}><strong>{issue.problem}</strong><p>{issue.suggestion}</p></div>)}{image.report.uncertainties.map((text, i) => <small key={i}>{text}</small>)}</details> : image?.quality.error ? <details className={css.report}><summary>检查暂未完成</summary><p>{image.quality.error}</p></details> : null}
              </div>
            </article>
          })}
        </div><section className={css.modify} hidden={!product}><div><h3>继续修改当前方案</h3><small>{chosen ? '只需说清楚想改什么，原图和每轮版本都会保留。' : '先选择一张生成成功的设计。'}</small></div><div className={css.editRow}><input aria-label="修改要求" value={instruction} onChange={event => setInstruction(event.target.value)} placeholder="例如：把围巾换成蓝色，或将场景改为圣诞节温馨氛围" /><button type="button" disabled={!chosen || modelSaving || actionBusy || !instruction.trim() || !!product?.pendingSelection} onClick={() => { const submitted = instruction; void action('revise', { instruction: submitted, imageId: chosen?.id, generation: generationRequest() }).then(success => { if (success) setInstruction(current => current === submitted ? '' : current) }) }}>修改这张图</button></div></section>{product && chosen?.files.length ? <FinalDesignPanel key={`${product.id}:${chosen.id}`} product={product} chosen={chosen} busy={actionBusy || modelSaving || editor.dirty} request={generationRequest} action={action} preview={openImage} /> : null}</section>
        <aside className={css.copyPanel} data-reference-copy="" hidden={!product}><div className={css.sectionHeading}><h3>{readyCopy ? '当前商品文案' : '标题与文案'}</h3><small>{updatingCopy ? '正在为当前选择更新…' : staleCopy ? '当前方案文案待更新' : saveState}</small></div><p className={css.caption}>文案跟随选中的设计。商品资料未确认时保持草稿。</p><div className={css.tabs} role="tablist" aria-label="商品文字内容">{(['titles', 'description', 'tags'] as const).map(key => <button key={key} type="button" role="tab" aria-selected={tab === key} data-active={tab === key ? 'true' : undefined} onClick={() => setTab(key)}>{key === 'titles' ? '标题' : key === 'description' ? '商品文案' : '标签'}</button>)}</div>
          {copyError ? <p className={css.error}>{copyError}</p> : null}{copy?.fieldIssues?.length ? <p className={css.caption} data-copy-field-issues="">{copy.fieldIssues.filter(issue => issue.field.startsWith(tab === 'titles' ? 'title' : tab === 'tags' ? 'tags' : 'description')).map(issue => issue.message).join('；')}</p> : null}
          {!copy ? <div className={css.copyEmpty} data-copy-state={product?.copyStage.status ?? 'empty'}>{copyEmpty}</div> : <div className={updatingCopy || staleCopy ? css.updating : ''}>
            {tab === 'titles' ? <div>{copy.titles.map((title, index) => <div className={css.title} key={index}><label><span><input type="radio" name="reference-title" checked={copy.selectedTitle === index} disabled={!!updatingCopy || !title.title.trim()} onChange={() => changeCopy({ selectedTitle: index })} />英文标题 {index + 1} · {[...title.title].length}/140</span>{editing ? <AutoSizeTextarea aria-label={`英文标题 ${index + 1}`} className={css.titleEditor} minRows={2} value={title.title} disabled={!!updatingCopy} onChange={event => changeCopy({ titles: copy.titles.map((item, i) => i === index ? { ...item, title: event.target.value, titleZh: '' } : item) })} /> : <strong data-title-index={index}>{title.title || '此标题待补齐，可编辑填写'}</strong>}</label><div className={css.translation}><span>中文译名</span>{editing ? <AutoSizeTextarea aria-label={`中文译名 ${index + 1}`} minRows={2} value={title.titleZh ?? ''} disabled={!!updatingCopy} onChange={event => changeCopy({ titles: copy.titles.map((item, i) => i === index ? { ...item, titleZh: event.target.value } : item) })} /> : <p data-title-translation={index}>{title.titleZh || '中文译名待补齐'}</p>}</div><small>{title.explanationZh}</small></div>)}</div> : null}
            {tab === 'description' ? editing ? <AutoSizeTextarea aria-label="英文商品文案" className={css.description} minRows={12} value={copy.description} disabled={!!updatingCopy} onChange={event => changeCopy({ description: event.target.value })} /> : <div className={css.description} data-copy-description="">{copy.description}</div> : null}
            {tab === 'tags' ? editing ? <AutoSizeTextarea aria-label="SEO 标签" className={css.tagsEditor} minRows={7} value={copy.tags.join('\n')} disabled={!!updatingCopy} onChange={event => changeCopy({ tags: event.target.value.split('\n') })} /> : <div className={css.tags}>{copy.tags.map(tag => <span key={tag}>{tag}</span>)}</div> : null}
            <div className={css.actions}><button type="button" disabled={!!updatingCopy || staleCopy} onClick={() => { void copyText() }}>复制整套文案</button><button type="button" disabled={!!updatingCopy || staleCopy} onClick={() => setEditing(value => !value)}>{editing ? '收起编辑' : '编辑文字'}</button>{dirty.current ? <button type="button" onClick={() => { void saveCopy() }}>保存修改</button> : null}{saveState.startsWith('尚未保存') ? <button type="button" onClick={() => { void editor.reloadKeepingDraft() }}>保留草稿并载入最新</button> : null}{editor.hasBackup && !editor.dirty ? <button type="button" onClick={() => { editor.restoreBackup(); setEditing(true) }}>恢复本地草稿</button> : null}</div><details className={css.report}><summary>待确认的商品信息</summary>{copy.humanConfirmation.map((text, index) => <p key={index}>{text}</p>)}</details>
          </div>}
          {product ? <div className={css.copyFooter}><a href={`${ETSY_API}/export?id=${encodeURIComponent(product.id)}`} download onClick={event => { event.preventDefault(); void exportCurrent() }}>导出图片与文案</a><button type="button" disabled={!!updatingCopy || !chosen || actionBusy} onClick={() => { void action('retry', { stage: 'copy', imageId: chosen?.id }) }}>{copy?.fieldIssues?.length ? '补齐未完成项' : copy ? '重生成当前文案' : '准备当前文案'}</button>{missingCopies > 0 ? <button type="button" disabled={!!activeTask || actionBusy} onClick={() => { void action('prepare-copies') }}>补齐本组文案（最多 {missingCopies} 次调用）</button> : null}</div> : null}
        </aside>
      <details className={css.advanced}><summary>商品资料与高级选项</summary><p>这些资料用于文案，不能从图片猜测。没有确认的字段可留空，先生成设计草稿。</p><label>实际交付方式<select aria-label="实际交付方式" value={facts.type} onChange={event => setFacts(previous => ({ ...previous, type: event.target.value as ProductType, confirmed: false, authenticityConfirmed: false }))}><option value="unspecified">待确认（先创作设计）</option><option value="physical_felt">实物商品</option><option value="digital_illustration">数字作品</option><option value="digital_portrait">定制数字作品</option></select></label><div className={css.facts}>{(['name', 'materials', 'dimensions', 'packaging', 'processing', 'delivery', 'personalization'] as const).map((key, index) => <label key={key}>{['商品名称（可自动拟定）', '真实材料／数字媒介', '尺寸／分辨率', '包装／文件内容', '制作周期', '交付说明', '可定制项'][index]}<input aria-label={`商品资料 ${key}`} value={facts[key]} onChange={event => setFacts(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}</div><div className={css.checks}><label><input type="checkbox" checked={facts.confirmed} onChange={event => setFacts(previous => ({ ...previous, confirmed: event.target.checked }))} />非空商品资料已核实</label>{facts.type === 'physical_felt' ? <label><input type="checkbox" checked={facts.authenticityConfirmed === true} onChange={event => setFacts(previous => ({ ...previous, authenticityConfirmed: event.target.checked }))} />已确认实物可制作／实际供货</label> : null}<label><input type="checkbox" checked={autoCheck} onChange={event => setAutoCheck(event.target.checked)} />后台自动检查图片</label><label>调用上限<input type="number" min={minimumCalls} max={100} aria-label="调用上限" value={maxCalls} onChange={event => setMaxCalls(Number(event.target.value))} /></label></div><label><input type="checkbox" checked={copyTiming === 'all'} onChange={event => setCopyTiming(event.target.checked ? 'all' : 'selected')} />每张自动准备文案</label><StudioEasterEggCheckbox /><p>本轮 {count} 张预计 {minimumCalls} 次调用。方案不完整时，额度允许会额外分析 1 次。默认先探索图片，确定主设计后准备文案；也可手动为任意选图准备。多角度按需单独生成。</p>{product ? <div className={css.actions}><button type="button" onClick={() => setFacts(structuredClone(product.facts))}>载入当前商品资料</button><button type="button" onClick={() => { void updateFacts() }}>保存资料并更新文案</button><button type="button" onClick={() => { void action('budget', { maxCalls }) }}>调整当前项目上限</button><span>调用额度 {product.calls.length} / {product.options.maxCalls} · 实际金额以平台账单为准</span></div> : null}{product?.images.some(image => image.visualRules) ? <details className={css.report} data-visual-rules-status=""><summary>视觉规则与实际提示词</summary><p>摄影与构图 v1.0 · 以下为已提交任务的规则快照</p>{product.images.filter(image => image.visualRules).map((image, index) => <details key={image.id}><summary>{image.angle ? `${viewAngles.find(angle => angle.value === image.angle)?.label ?? image.angle} · 多角度一致性` : `图片 ${index + 1}`} · {image.visualRules!.adapter}</summary><p>材质：{image.visualRules!.materialPreset ?? (image.visualRules!.multiView?.anchor.inheritedModules.needle_felt_v2_0 ? 'needle_felt_v2_0' : image.visualRules!.multiView?.anchor.inheritedModules.needle_felt_v1_0_2 ? 'needle_felt_v1_0_2' : 'needle_felt_v1_0')}</p><p>部件：{image.visualRules!.profile.components.join('、')}</p><pre className={css.promptSnapshot}>{image.visualRules!.prompt}</pre></details>)}</details> : null}{product?.referencePlan ? <details className={css.report}><summary>查看自动分析与提示词</summary><p>{product.referencePlan.summary}</p><p>{creativityMode(product.creativity) === 'preserve' ? '模型观察（仅供参考）：' : '保留：'}{product.referencePlan.keep.join('、')}</p>{creativityMode(product.creativity) === 'preserve' ? <small>原图决定造型，自动分析不作为新增部件的依据。</small> : null}{product.referencePlan.plans.map(plan => <div key={plan.id}><h4>{plan.name}</h4><p>{referenceGenerationPrompt(product.referencePlan!, plan, creativityMode(product.creativity), product.facts.requirements, CURRENT_MATERIAL)}</p></div>)}</details> : null}</details>
        </div>
        <aside className={css.rail} aria-label="创作设置">
          <div className={css.railHeader}>
            <h3>创作设置</h3>
            <small>羊毛毡定制</small>
          </div>
          <div className={css.controls}>
          <label className={css.taskSingleField} title={creativity === 'preserve' ? preservationTaskHint(task) : creationTasks.find(item => item.value === task)?.hint}>创作任务<select aria-label="创作任务" value={task} onChange={event => { const nextTask = event.target.value as CreationTask; setTask(nextTask); if (!photoTouched.current) setPhotography(prev => ({ ...newFeltPhotography(nextTask), style_tone: resolveStyleTone(prev) })); requestKey.current = '' }}>{creationTasks.map(item => <option key={item.value} value={item.value}>{creativity === 'preserve' && item.value === 'redesign' ? '按原款呈现' : item.label}</option>)}</select></label>
          {creativity === 'preserve' || only1K ? <small className={css.taskResolutionHint}>{creativity === 'preserve' ? preservationTaskHint(task) : ''}{only1K ? ' 当前型号仅支持 1K。' : ''}</small> : null}
          {resolutionIssue ? <small className={css.resolutionWarning} role="status">{resolutionIssue}</small> : null}
          <div className={css.creativity}><strong>想改多少？</strong><div className={css.creativityOptions} role="radiogroup" aria-label="改动幅度">{creativityOptions.map(option => <button key={option.value} type="button" role="radio" title={option.detail} aria-checked={creativity === option.value} onClick={() => chooseCreativity(option.value)}>{option.label}</button>)}</div></div>
          <div className={css.creativity}>
            <div className={css.styleToneHead}>
              <strong>作品风格</strong>
              <small>{resolveStyleTone(photography) === 'realistic' ? '自然比例 · 阴天漫射 · 无多余腮红' : '柔和圆润 · 兼容老款人物/Q版'}</small>
            </div>
            <div className={css.creativityOptions} role="radiogroup" aria-label="作品风格">
              {feltStyleTones.map(tone => (
                <button
                  key={tone.value}
                  type="button"
                  role="radio"
                  title={tone.hint}
                  aria-checked={resolveStyleTone(photography) === tone.value}
                  onClick={() => { setPhotography(prev => ({ ...prev, style_tone: tone.value })); requestKey.current = '' }}
                >{tone.label}</button>
              ))}
            </div>
          </div>
          <label>补充想法（可不填）<input aria-label="补充想法（可不填）" value={notes} onChange={event => setNotes(event.target.value)} placeholder={creativity === 'preserve' ? '例如：主体转成针毡，保留现有造型与配件。' : '例如：侧身回眸姿态、原色深灰棕混纺毛色，或保持自然素体不加多余配件'} /></label>
          <PhotographyControls value={photography} onChange={value => { photoTouched.current = true; setPhotography(value); requestKey.current = '' }} />
          </div>
          <div className={css.generateDock}>
            {room === 'felt' ? compactModelDock(true) : null}
            <BatchModeBar
              mode={feltBatchMode}
              onModeChange={next => { setFeltBatchMode(next); requestKey.current = '' }}
              suiteOptions={FELT_SUITE_SCENES}
              suiteScenes={feltSuiteScenes}
              onSuiteScenesChange={next => { setFeltSuiteScenes(next); requestKey.current = '' }}
              channels={props.channels}
              compareModelA={feltCompareA}
              onCompareModelAChange={next => { setFeltCompareA(next); requestKey.current = '' }}
              compareModel={feltCompareB}
              onCompareModelChange={next => { setFeltCompareB(next); requestKey.current = '' }}
              disabled={busy || modelSaving}
            />
            {feltBatchMode === 'standard' && (
            <div className={css.countControl}>
              <div className={css.countControlHead}>
                <span>生成数量</span>
                <div className={css.feltStepper}>
                  <button type="button" aria-label="减少羊毛毡数量" disabled={count <= 1} onClick={() => { setCount(c => Math.max(1, c - 1)); requestKey.current = '' }}>
                    <Minus size={12} />
                  </button>
                  <strong>{count} 张</strong>
                  <button type="button" aria-label="增加羊毛毡数量" disabled={count >= 4} onClick={() => { setCount(c => Math.min(4, c + 1)); requestKey.current = '' }}>
                    <Plus size={12} />
                  </button>
                </div>
              </div>
              <input aria-label="生成图片数量" type="range" min={1} max={4} step={1} value={count} onChange={event => { setCount(Number(event.target.value)); requestKey.current = '' }} />
            </div>
            )}
            <div className={css.generateRow}>
              <button type="button" className={css.primary} disabled={busy || modelSaving || !references.length} onClick={() => { void create() }}>
                {busy
                  ? '正在提交…'
                  : feltBatchMode === 'suite'
                    ? `一键出 ${feltSuiteScenes.length} 场景套图`
                    : feltBatchMode === 'ab-compare'
                      ? '双模型 A/B 对比 · 2 张'
                      : product
                        ? `再生成 ${count} 张`
                        : creativity === 'preserve'
                          ? `生成 ${count} 张`
                          : `生成 ${count} 个方案`}
              </button>
            </div>
          </div>
        </aside>
      </section>
    </div>
    </div>
    </div>
    {visited.has('hoop') && <div className={shell.aux} hidden={room !== 'hoop'}>
      {(hoop.warning || resolutionIssue) && <p role="status">{hoop.warning || resolutionIssue}</p>}
      <HoopStudio
        {...hoop}
        channels={props.channels}
        currentModel={resolveRoomModelChoice('hoop', roomModels, hostModelChoice, props.channels).choice}
        modelDock={room === 'hoop' ? compactModelDock(true) : undefined}
        openRecord={openRecord.hoop}
        onSelectRecord={recordId => setSelectedAux(prev => ({ ...prev, hoop: recordId }))}
      />
    </div>}
    {visited.has('reorder') && <div className={shell.aux} hidden={room !== 'reorder'}>
      {(reorder.warning || resolutionIssue) && <p role="status">{reorder.warning || resolutionIssue}</p>}
      <ReorderStudio {...reorder} openRecord={openRecord.reorder} onSelectRecord={recordId => setSelectedAux(prev => ({ ...prev, reorder: recordId }))} />
    </div>}
    {visited.has('charm') && <div className={shell.aux} hidden={room !== 'charm'}>
      {(charm.warning || resolutionIssue) && <p role="status">{charm.warning || resolutionIssue}</p>}
      <CharmStudio
        {...charm}
        channels={props.channels}
        currentModel={resolveRoomModelChoice('charm', roomModels, hostModelChoice, props.channels).choice}
        modelDock={room === 'charm' ? compactModelDock(true) : undefined}
        openRecord={openRecord.charm}
        onSelectRecord={recordId => setSelectedAux(prev => ({ ...prev, charm: recordId }))}
      />
    </div>}
    {visited.has('leather') && <div className={shell.aux} hidden={room !== 'leather'}>
      {(leather.warning || resolutionIssue) && <p role="status">{leather.warning || resolutionIssue}</p>}
      <LeatherStudio
        {...leather}
        channels={props.channels}
        currentModel={resolveRoomModelChoice('leather', roomModels, hostModelChoice, props.channels).choice}
        modelDock={room === 'leather' ? compactModelDock(true) : undefined}
        openRecord={openRecord.leather}
        onSelectRecord={recordId => setSelectedAux(prev => ({ ...prev, leather: recordId }))}
      />
    </div>}
  </div>
  </EasterEggProvider>
}
