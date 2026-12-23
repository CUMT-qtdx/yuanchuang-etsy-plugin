import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { GenerationStage } from '../protocol.ts'
import css from './studio-progress.module.css'

export type StudioProgressMode = 'felt' | 'direct'
export type StudioProgressPhase =
  | 'submitted'
  | 'analyzing'
  | 'dispatching'
  | 'generating'
  | 'fetching'
  | 'finalizing'
  | 'completed'

export interface StudioProgressSlot {
  status: string
  phase?: GenerationStage
  startedAt?: number
}

interface StepDef {
  id: string
  label: string
}

const FELT_STEPS: readonly StepDef[] = [
  { id: 'submitted', label: '任务提交' },
  { id: 'analyzing', label: '读图规划' },
  { id: 'generating', label: '云端绘图' },
  { id: 'fetching', label: '回传去痕' },
  { id: 'completed', label: '成图就绪' },
]

const DIRECT_STEPS: readonly StepDef[] = [
  { id: 'submitted', label: '任务提交' },
  { id: 'analyzing', label: '规则构建' },
  { id: 'generating', label: '云端绘图' },
  { id: 'fetching', label: '回传去痕' },
  { id: 'completed', label: '成图就绪' },
]

const PHASE_STEP_INDEX: Record<StudioProgressPhase, number> = {
  submitted: 0,
  analyzing: 1,
  dispatching: 2,
  generating: 2,
  fetching: 3,
  finalizing: 3,
  completed: 4,
}

export function stageToProgressPhase(stage?: GenerationStage): StudioProgressPhase {
  switch (stage) {
    case 'queued': return 'submitted'
    case 'preparing': return 'analyzing'
    case 'generating': return 'generating'
    case 'fetching': return 'fetching'
    case 'finalizing': return 'finalizing'
    case 'completed': return 'completed'
    default: return 'submitted'
  }
}

export function progressHeadline(phase: StudioProgressPhase, mode: StudioProgressMode): string {
  switch (phase) {
    case 'submitted': return '任务已提交，准备启动…'
    case 'analyzing': return mode === 'felt' ? '正在解析参考图并规划方案…' : '正在构建专属视觉指令…'
    case 'dispatching': return '方案已派发至生图通道…'
    case 'generating': return '云端模型正在绘图中…'
    case 'fetching': return '模型已出图，正在回传原图…'
    case 'finalizing': return '正在清理元数据并归档…'
    case 'completed': return '成图已就绪'
  }
}

export function progressSubtleHint(phase: StudioProgressPhase, mode: StudioProgressMode): string {
  switch (phase) {
    case 'submitted': return '请求已安全送达，不会重复提交扣费'
    case 'analyzing': return mode === 'felt' ? '识别主体造型、材质细节与多套改款方向' : '锁定关键构图与原图特征，准备下发模型'
    case 'dispatching': return '已按设定分辨率与画幅提交至当前生图模型'
    case 'generating': return '高清生图通常需要 20–60 秒，请耐心等待'
    case 'fetching': return '上游已出图完成，正在稳定拉取高清图片文件'
    case 'finalizing': return '自动剥离 AI 来源标识与隐蔽元数据，确保导出干净'
    case 'completed': return '已自动清理元数据并保存至左侧创作记录'
  }
}

export function tileStageLabel(phase: StudioProgressPhase): string {
  switch (phase) {
    case 'submitted': return '排队等待中…'
    case 'analyzing': return '构建重排规则…'
    case 'dispatching': return '已派发模型…'
    case 'generating': return '云端绘图中…'
    case 'fetching': return '回传高清原图…'
    case 'finalizing': return '清理元数据中…'
    case 'completed': return '已完成'
  }
}

function computeSinglePercent(phase: StudioProgressPhase, elapsedSec: number): number {
  switch (phase) {
    case 'submitted':
      return Math.min(14, Math.round(8 + elapsedSec * 1.5))
    case 'analyzing':
      return Math.round(16 + 14 * (1 - Math.exp(-elapsedSec / 14)))
    case 'dispatching':
      return 32
    case 'generating':
      return Math.round(32 + 46 * (1 - Math.exp(-elapsedSec / 28)))
    case 'fetching':
      return Math.round(80 + 11 * (1 - Math.exp(-elapsedSec / 14)))
    case 'finalizing':
      return 95
    case 'completed':
      return 100
  }
}

function slotPercent(slot: StudioProgressSlot, now: number, fallbackStartMs: number): number {
  if (slot.status === 'completed' || slot.status === 'failed' || slot.status === 'cancelled' || slot.status === 'unknown' || slot.status === 'skipped') {
    return 100
  }
  if (slot.status === 'queued') return 8
  const start = slot.startedAt && slot.startedAt > 0 ? slot.startedAt : fallbackStartMs
  const elapsed = Math.max(0, (now - start) / 1000)
  return computeSinglePercent(stageToProgressPhase(slot.phase ?? 'generating'), elapsed)
}

function aggregateBatchPhase(slots: readonly StudioProgressSlot[], fallback: StudioProgressPhase): StudioProgressPhase {
  const activeSlots = slots.filter(s => s.status === 'queued' || s.status === 'running')
  if (!activeSlots.length) return 'completed'
  const running = activeSlots.filter(s => s.status === 'running')
  if (!running.length) return fallback === 'analyzing' ? 'analyzing' : 'submitted'
  const activePhases = running.map(s => stageToProgressPhase(s.phase ?? 'generating'))
  const hasQueued = activeSlots.some(s => s.status === 'queued')
  // 多图批处理时，只要还有未出图的槽位在排队/构建/绘图，顶部总进度就保持在“云端绘图”，避免 0/3 就误报 91% 回传。
  if (!hasQueued && activePhases.every(p => p === 'finalizing')) return 'finalizing'
  if (!hasQueued && activePhases.every(p => p === 'fetching' || p === 'finalizing')) return 'fetching'
  if (activePhases.some(p => p === 'generating' || p === 'fetching' || p === 'finalizing')) return 'generating'
  if (activePhases.some(p => p === 'analyzing')) return 'analyzing'
  return 'submitted'
}

function computePercent(
  phase: StudioProgressPhase,
  elapsedSec: number,
  done = 0,
  total = 0,
  stages?: readonly StudioProgressSlot[],
  now = Date.now(),
  fallbackStartMs = now,
): number {
  if (stages && stages.length > 1) {
    const anyActive = stages.some(s => s.status === 'queued' || s.status === 'running')
    if (!anyActive) return 100
    const sum = stages.reduce((acc, slot) => acc + slotPercent(slot, now, fallbackStartMs), 0)
    return Math.min(99, Math.max(8, Math.round(sum / stages.length)))
  }
  const safeTotal = Math.max(1, total)
  const ratio = Math.max(0, Math.min(1, done / safeTotal))
  if (safeTotal > 1 && phase === 'generating') {
    const curve = 1 - Math.exp(-elapsedSec / 28)
    return Math.min(86, Math.round(32 + ratio * 44 + (1 - ratio) * 32 * curve))
  }
  return computeSinglePercent(phase, elapsedSec)
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function StudioProgressBar(props: {
  mode: StudioProgressMode
  phase: StudioProgressPhase
  variant?: 'card' | 'banner'
  runKey?: string
  startedAt?: number
  headline?: string
  detail?: string
  badge?: string
  model?: string
  done?: number
  total?: number
  stages?: readonly StudioProgressSlot[]
  stopLabel?: string
  onStop?: () => void
}): React.JSX.Element {
  const variant = props.variant ?? 'card'
  const effectivePhase = props.stages && props.stages.length > 1
    ? (props.phase === 'analyzing' && props.mode === 'felt' ? 'analyzing' : aggregateBatchPhase(props.stages, props.phase))
    : props.phase
  const active = effectivePhase !== 'completed'
  const fallbackStart = useRef(Date.now())
  const lastRunKey = useRef(props.runKey)
  const maxPercent = useRef(8)
  const [now, setNow] = useState(() => Date.now())

  if (lastRunKey.current !== props.runKey) {
    lastRunKey.current = props.runKey
    fallbackStart.current = Date.now()
    maxPercent.current = 8
  }

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [active])

  const startMs = props.startedAt && props.startedAt > 0 ? props.startedAt : fallbackStart.current
  const elapsedSec = Math.max(0, (now - startMs) / 1000)
  const rawPercent = computePercent(effectivePhase, elapsedSec, props.done, props.total, props.stages, now, startMs)
  const percent = effectivePhase === 'completed' ? 100 : Math.max(maxPercent.current, rawPercent)
  maxPercent.current = percent

  const steps = props.mode === 'felt' ? FELT_STEPS : DIRECT_STEPS
  const activeIndex = PHASE_STEP_INDEX[effectivePhase]
  const headline = props.headline || progressHeadline(effectivePhase, props.mode)
  const detail = props.detail || progressSubtleHint(effectivePhase, props.mode)

  return <div
    className={variant === 'banner' ? css.banner : css.card}
    role="status"
    aria-live="polite"
    data-studio-progress={effectivePhase}
  >
    <div className={css.head}>
      <div className={css.titleWrap}>
        {active
          ? <span className={css.pulse} aria-hidden="true" />
          : <span className={css.doneDot} aria-hidden="true"><Check size={12} strokeWidth={3} /></span>}
        <strong className={css.title}>{headline}</strong>
        {props.badge ? <span className={css.pill}>{props.badge}</span> : null}
      </div>
      <div className={css.stats}>
        <span className={css.percent}>{percent}%</span>
        <span className={css.elapsed}>{formatClock(elapsedSec)}</span>
        {active && props.onStop ? <button type="button" className={css.stopBtn} onClick={props.onStop}>{props.stopLabel ?? '停止任务'}</button> : null}
      </div>
    </div>

    <div className={css.trackWrap} role="progressbar" aria-label={headline} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className={css.fill} data-active={active ? 'true' : undefined} style={{ width: `${percent}%` }} />
    </div>

    <ol className={css.steps} aria-label="生成阶段">
      {steps.map((step, idx) => {
        const state = effectivePhase === 'completed' || idx < activeIndex
          ? 'done'
          : idx === activeIndex
            ? 'active'
            : 'pending'
        return <li key={step.id} className={css.step} data-state={state}>
          <span className={css.node} aria-hidden="true">
            {state === 'done'
              ? <Check size={11} strokeWidth={3} />
              : state === 'active'
                ? <i />
                : idx + 1}
          </span>
          <span className={css.stepLabel}>{step.label}</span>
        </li>
      })}
    </ol>

    <p className={css.detail}>
      <span>{detail}</span>
      {props.model ? <span className={css.modelTag}>{props.model}</span> : null}
    </p>
  </div>
}

/** 多图网格中单张卡片的轻量进度视图：与顶部总进度分工，避免两套五步进度条打架或在窄窗被裁切。 */
export function StudioTileProgress(props: {
  phase: StudioProgressPhase
  badge?: string
  startedAt?: number
  runKey?: string
}): React.JSX.Element {
  const active = props.phase !== 'completed'
  const fallbackStart = useRef(Date.now())
  const lastRunKey = useRef(props.runKey)
  const maxPercent = useRef(8)
  const [now, setNow] = useState(() => Date.now())

  if (lastRunKey.current !== props.runKey) {
    lastRunKey.current = props.runKey
    fallbackStart.current = Date.now()
    maxPercent.current = 8
  }

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 300)
    return () => clearInterval(timer)
  }, [active])

  const startMs = props.startedAt && props.startedAt > 0 ? props.startedAt : fallbackStart.current
  const elapsedSec = Math.max(0, (now - startMs) / 1000)
  const raw = computeSinglePercent(props.phase, elapsedSec)
  const percent = props.phase === 'completed' ? 100 : Math.max(maxPercent.current, raw)
  maxPercent.current = percent
  const label = tileStageLabel(props.phase)

  return <div className={css.tileCard} role="status" aria-live="polite" data-studio-tile-progress={props.phase}>
    {props.badge ? <span className={css.pill}>{props.badge}</span> : null}
    <div className={css.tileTitleRow}>
      {active ? <span className={css.pulse} aria-hidden="true" /> : <span className={css.doneDot} aria-hidden="true"><Check size={12} strokeWidth={3} /></span>}
      <strong className={css.tileTitle}>{label}</strong>
    </div>
    <div className={css.tileTrackRow}>
      <div className={css.trackWrap} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className={css.fill} data-active={active ? 'true' : undefined} style={{ width: `${percent}%` }} />
      </div>
      <span className={css.tilePercent}>{percent}%</span>
    </div>
    <span className={css.tileMeta}>{formatClock(elapsedSec)} · 完成后自动展示</span>
  </div>
}
