import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Cpu } from 'lucide-react'
import type { GenerateRequest } from '../protocol.ts'
import type { StudioModelChoices } from '../etsy/types.ts'
import { etsyCall } from './EtsyWorkbench.tsx'
import { ModelPicker, type ModelPickerValue } from './ModelPicker.tsx'
import { referenceResolution, referenceResolutions, type ReferenceResolution } from './reference-resolution.ts'
import css from './reference-studio.module.css'

const analysisKey = (selection: StudioModelChoices['analysis']): string =>
  selection.provider === '@default'
    ? 'default'
    : selection.provider
      ? JSON.stringify([selection.provider, selection.model])
      : 'legacy'

export function StudioModelPanel(props: {
  request: () => GenerateRequest
  syncKey?: string
  roomLabel?: string
  roomCustomModel?: boolean
  variant?: 'bar' | 'compact'
  resolution?: ReferenceResolution
  only1K?: boolean
  onResolutionChange?: (next: ReferenceResolution) => void
  onSaved?: (image: ModelPickerValue) => Promise<void>
  onApplyAllRooms?: (image: ModelPickerValue) => Promise<void>
  onSaving: (saving: boolean) => void
}): React.JSX.Element {
  const variant = props.variant ?? 'bar'
  const compact = variant === 'compact'
  const [view, setView] = useState<StudioModelChoices>()
  const [image, setImage] = useState<ModelPickerValue>({ channelId: '', model: '' })
  const [analysis, setAnalysis] = useState('legacy')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [panelOpen, setPanelOpen] = useState(false)
  const detailsRef = useRef<HTMLDetailsElement>(null)
  const alive = useRef(true), serial = useRef(false), requestRef = useRef(props.request)
  requestRef.current = props.request

  const apply = (next: StudioModelChoices, preferHost = false): void => {
    setView(next); setAnalysis(analysisKey(next.analysis))
    let selected = next.image
    if (!preferHost) {
      try {
        const request = requestRef.current()
        if (request.model && next.imageGroups.some(group => group.id === request.channelId && group.models.includes(request.model))) {
          selected = { channelId: request.channelId!, model: request.model }
        }
      } catch { /* 使用宿主默认图片模型。 */ }
    }
    setImage(selected)
  }

  const load = async (preferHost = false): Promise<void> => {
    setLoading(true); setError('')
    try { const next = await etsyCall<StudioModelChoices>('model-choices'); if (alive.current) apply(next, preferHost) }
    catch (caught) { if (alive.current) setError(caught instanceof Error ? caught.message : '模型列表读取失败') }
    finally { if (alive.current) setLoading(false) }
  }

  // 宿主配置（如设置页修改默认生图模型或渠道）变化后自动同步，无需手动点刷新。
  useEffect(() => {
    alive.current = true
    if (!serial.current) void load()
    return () => { alive.current = false }
  }, [props.syncKey])

  // 点开模型面板后，点击页面其他任意空白区域或按 Esc 立即自动收起（直接读 DOM .open 避免 toggle 异步竞态；点击 ModelPicker 浮层菜单时不误收）。
  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const details = detailsRef.current
      if (!details?.open) return
      const target = event.target instanceof Element ? event.target : null
      if (!target) return
      if (details.contains(target)) return
      if (target.closest('[role="menu"]')) return
      details.open = false
      setPanelOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      const details = detailsRef.current
      if (event.key === 'Escape' && details?.open) {
        details.open = false
        setPanelOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const parseAnalysisSelection = (nextAnalysis: string): { provider: string; model: string } =>
    nextAnalysis === 'legacy'
      ? { provider: '', model: '' }
      : nextAnalysis === 'default'
        ? { provider: '@default', model: '' }
        : (() => { const [provider, model] = JSON.parse(nextAnalysis) as string[]; return { provider, model } })()

  const persistGlobal = async (
    nextImage: ModelPickerValue,
    nextAnalysis: string,
    afterSave?: () => Promise<void>,
  ): Promise<boolean> => {
    if (serial.current || !view) return false
    serial.current = true; setSaving(true); props.onSaving(true); setError('')
    try {
      const selected = parseAnalysisSelection(nextAnalysis)
      const next = await etsyCall<StudioModelChoices>('save-model-choices', { revision: view.revision, image: nextImage, analysis: selected })
      await afterSave?.()
      if (alive.current) {
        setView(next)
        setAnalysis(analysisKey(next.analysis))
      }
      return true
    } catch (caught) {
      if (alive.current) setError(caught instanceof Error ? caught.message : '模型选择保存失败')
      return false
    } finally {
      serial.current = false
      if (alive.current) setSaving(false)
      props.onSaving(false)
    }
  }

  // 单工作台切换生图模型：只保存当前工作台的独立模型记忆，不篡改后端全局默认生图模型。
  const changeRoomImage = async (choice: ModelPickerValue): Promise<void> => {
    if (serial.current) return
    if (props.roomLabel) {
      serial.current = true; setSaving(true); props.onSaving(true); setError('')
      try {
        await props.onSaved?.(choice)
        if (alive.current) setImage(choice)
      } catch (caught) {
        if (alive.current) setError(caught instanceof Error ? caught.message : '模型选择保存失败')
      } finally {
        serial.current = false
        if (alive.current) setSaving(false)
        props.onSaving(false)
      }
      return
    }
    const ok = await persistGlobal(choice, analysis, async () => { await props.onSaved?.(choice) })
    if (ok && alive.current) setImage(choice)
  }

  // 切换分析模型：写回后端时保持后端原有全局默认生图模型不变（不把当前工作台的独立模型写回全局）。
  const changeAnalysis = async (nextAnalysis: string): Promise<void> => {
    if (!view) return
    const globalImage = view.image.model ? view.image : image
    await persistGlobal(globalImage, nextAnalysis)
  }

  // 明确点击「设为全部工作台通用」：持久化新的全局默认生图模型，清空所有工作台覆写并通知宿主同步。
  const applyAllRooms = async (choice: ModelPickerValue): Promise<void> => {
    if (!props.onApplyAllRooms) return
    if (!view) {
      await props.onApplyAllRooms(choice)
      return
    }
    const ok = await persistGlobal(choice, analysis, async () => { await props.onApplyAllRooms?.(choice) })
    if (ok && alive.current) setImage(choice)
  }

  const providerIds = [...new Set(view?.analysisModels.map(model => model.provider) ?? [])]
  const customSelectionMissing = analysis !== 'legacy'
    && analysis !== 'default'
    && !view?.analysisModels.some(model => JSON.stringify([model.provider, model.model]) === analysis)

  const summaryText = saving
    ? '正在保存…'
    : view
      ? `生图：${image.model || '未配置'} · 分析：${view.analysisLabel || '未配置'}`
      : '生图／修图 + 规划／检查／文案'

  const detailsNode = (
    <details
      ref={detailsRef}
      className={`${css.modelPanel}${compact ? ` ${css.modelPanelCompact}` : ''}`}
      data-studio-models=""
      data-model-variant={variant}
      onToggle={event => {
        const isOpen = event.currentTarget.open
        setPanelOpen(isOpen)
        if (isOpen && !saving && !loading && !serial.current) void load()
      }}
    >
      <summary title={summaryText}>
        {compact ? (
          <span className={css.compactSummaryRow}>
            <strong className={css.compactModelLabel}><Cpu size={14} aria-hidden="true" />模型</strong>
            <span className={css.compactModelValue}>{summaryText}</span>
            <ChevronDown size={15} className={css.compactChevron} aria-hidden="true" />
          </span>
        ) : (
          <><strong>模型选择</strong><span>{summaryText}</span></>
        )}
      </summary>

      <div className={compact ? css.modelFieldsCompact : css.modelFields}>
        <div>
          <label>生图／修图模型</label>
          <ModelPicker
            groups={view?.imageGroups ?? []}
            value={image}
            channelLabel="图片渠道"
            modelLabel="图片模型"
            channelPlaceholder="选择图片渠道"
            emptyLabel="请先添加图片渠道"
            ariaLabel="生图／修图模型"
            disabled={saving || !view?.writable}
            onChange={choice => { void changeRoomImage(choice) }}
          />
          <small>
            {props.roomLabel
              ? (props.roomCustomModel ? `已为「${props.roomLabel}」工作台独立记住此模型，切工作台自动切回。` : `切换模型后将自动为「${props.roomLabel}」工作台记住。`)
              : '切换后自动记住当前工作台默认生图模型。'}
          </small>
          {props.onApplyAllRooms && image.model ? (
            <button
              type="button"
              style={{ alignSelf: 'flex-start', padding: '3px 9px', fontSize: 11.5 }}
              disabled={saving || !view?.writable}
              onClick={() => { void applyAllRooms(image) }}
            >
              设为全部工作台通用
            </button>
          ) : null}
        </div>
        <label>规划／检查／文案模型
          <select
            aria-label="规划／检查／文案模型"
            value={analysis}
            disabled={saving || !view?.writable}
            onChange={event => { void changeAnalysis(event.target.value) }}
          >
            <option value="legacy">沿用原配置{view?.analysisLabel ? ` · ${view.analysisLabel}` : ''}</option>
            <option value="default">跟随 DSH 默认模型{view?.defaultAnalysisLabel ? ` · ${view.defaultAnalysisLabel}` : ''}</option>
            {customSelectionMissing ? <option value={analysis}>当前模型 · {view?.analysis.model}（目录暂不可用）</option> : null}
            {providerIds.map(provider => (
              <optgroup key={provider} label={view?.analysisModels.find(model => model.provider === provider)?.providerName}>
                {view?.analysisModels.filter(model => model.provider === provider).map(model => (
                  <option key={model.model} value={JSON.stringify([model.provider, model.model])} disabled={model.vision === false}>
                    {model.name}{model.vision === false ? ' · 仅文字，不支持规划看图' : model.vision === undefined ? ' · 看图能力待核对' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <small>用于羊毛毡的设计规划、图片检查和文案。</small>
        </label>
      </div>

      <div className={css.modelFoot}>
        <small>选择后自动保存 · 点击外部自动收起</small>
        <button type="button" disabled={saving || loading} onClick={() => { void load() }}>
          {loading ? '正在刷新…' : '刷新模型列表'}
        </button>
      </div>
      {view?.warnings.map((message, index) => <small className={css.modelWarning} key={index}>{message}</small>)}
      {error ? <p className={css.error} role="alert">{error}</p> : null}
    </details>
  )

  // 绣绷 / 挂饰 / 皮革等外部一触即达 2K/4K 分辨率，与绿色模型条并排展示（展开模型面板时自动折行防挤）
  if (compact && props.onResolutionChange && props.resolution) {
    return (
      <div className={css.compactModelRow} data-open={panelOpen ? 'true' : undefined}>
        <div className={css.compactModelMain}>{detailsNode}</div>
        <label className={css.compactResPick} title="输出清晰度">
          <span>清晰度</span>
          <select
            aria-label="工作台分辨率"
            value={props.resolution}
            onChange={event => props.onResolutionChange?.(referenceResolution(event.target.value))}
          >
            {referenceResolutions.map(value => (
              <option key={value} value={value} disabled={props.only1K && value !== '1k'}>{value.toUpperCase()}</option>
            ))}
          </select>
        </label>
      </div>
    )
  }

  return detailsNode
}
