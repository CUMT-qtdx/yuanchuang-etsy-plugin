import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { GenerationStage } from '../protocol.ts'
import { resolveProgressTheme, type ProgressThemeId } from './generation-progress-themes.ts'
import { ProgressCatAnchor } from './easter-eggs/CatCharacter.tsx'
import css from './generation-progress.module.css'

export type StudioProgressMode = 'felt' | 'direct'
export type GenerationProgressLayout = 'horizontal' | 'compact'
export type GenerationProgressStatus = 'running' | 'completed' | 'failed' | 'cancelled'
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
  queuePosition?: number
}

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

export function progressHintForPhase(
  phase: StudioProgressPhase,
  mode: StudioProgressMode,
  queuedAhead = 0,
): string {
  if (phase === 'submitted' && queuedAhead > 0) {
    return `并发通道已满，当前排第 ${queuedAhead} 位，空出后自动开始`
  }
  switch (phase) {
    case 'submitted': return '请求已安全送达，准备进入处理队列'
    case 'analyzing': return mode === 'felt' ? '正在分析参考图片与设计要求' : '正在锁定参考特征与视觉规则'
    case 'dispatching': return '方案已派发至云端生图通道'
    case 'generating': return '正在等待云端模型返回图片'
    case 'fetching': return '正在获取高清原图'
    case 'finalizing': return '正在进行图片后处理与元数据清理'
    case 'completed': return '成图已保存并就绪'
  }
}

function estimateSinglePercent(phase: StudioProgressPhase, elapsedSec: number): number {
  switch (phase) {
    case 'submitted': return Math.min(12, Math.round(6 + elapsedSec * 1.2))
    case 'analyzing': return Math.round(16 + 14 * (1 - Math.exp(-elapsedSec / 14)))
    case 'dispatching': return 32
    case 'generating': return Math.round(32 + 46 * (1 - Math.exp(-elapsedSec / 28)))
    case 'fetching': return Math.round(80 + 11 * (1 - Math.exp(-elapsedSec / 14)))
    case 'finalizing': return 95
    case 'completed': return 100
  }
}

function slotPercent(slot: StudioProgressSlot, now: number, fallbackStartMs: number): number {
  if (slot.status === 'completed' || slot.status === 'failed' || slot.status === 'cancelled' || slot.status === 'unknown' || slot.status === 'skipped') {
    return 100
  }
  if (slot.status === 'queued' || (slot.queuePosition && slot.queuePosition > 0)) return 6
  const start = slot.startedAt && slot.startedAt > 0 ? slot.startedAt : fallbackStartMs
  const elapsed = Math.max(0, (now - start) / 1000)
  return estimateSinglePercent(stageToProgressPhase(slot.phase ?? 'generating'), elapsed)
}

function aggregateBatchPhase(slots: readonly StudioProgressSlot[], fallback: StudioProgressPhase): StudioProgressPhase {
  const activeSlots = slots.filter(s => s.status === 'queued' || s.status === 'running')
  if (!activeSlots.length) return 'completed'
  const actuallyRunning = activeSlots.filter(s => s.status === 'running' && !(s.queuePosition && s.queuePosition > 0))
  if (!actuallyRunning.length) return fallback === 'analyzing' ? 'analyzing' : 'submitted'
  const activePhases = actuallyRunning.map(s => stageToProgressPhase(s.phase ?? 'generating'))
  const hasQueued = activeSlots.some(s => s.status === 'queued' || (s.queuePosition && s.queuePosition > 0))
  if (!hasQueued && activePhases.every(p => p === 'finalizing')) return 'finalizing'
  if (!hasQueued && activePhases.every(p => p === 'fetching' || p === 'finalizing')) return 'fetching'
  if (activePhases.some(p => p === 'generating' || p === 'fetching' || p === 'finalizing')) return 'generating'
  if (activePhases.some(p => p === 'analyzing')) return 'analyzing'
  return 'submitted'
}

function computeEstimatedPercent(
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
    return Math.min(99, Math.max(6, Math.round(sum / stages.length)))
  }
  const safeTotal = Math.max(1, total)
  const ratio = Math.max(0, Math.min(1, done / safeTotal))
  if (safeTotal > 1 && phase === 'generating') {
    const curve = 1 - Math.exp(-elapsedSec / 28)
    return Math.min(86, Math.round(32 + ratio * 44 + (1 - ratio) * 32 * curve))
  }
  return estimateSinglePercent(phase, elapsedSec)
}

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatAgo(msAgo: number): string {
  const sec = Math.max(0, Math.floor(msAgo / 1000))
  if (sec < 2) return '刚刚更新'
  if (sec < 60) return `${sec} 秒前更新`
  const min = Math.floor(sec / 60)
  return `${min} 分钟前更新`
}

export interface GenerationProgressProps {
  theme?: ProgressThemeId
  layout?: GenerationProgressLayout
  mode: StudioProgressMode
  phase: StudioProgressPhase
  status?: GenerationProgressStatus
  runKey?: string
  startedAt?: number
  /** 最近一次真实后台状态变更时间戳（缺省由组件跟踪真实 props 变更时间）。 */
  lastUpdatedAt?: number
  /** 任务主标题，缺省自动根据 done/total 或主题生成。 */
  title?: string
  /** 副标题或已完成摘要（如「已完成 1 / 4 张」）。 */
  badge?: string
  /** 当前阶段实时说明文字。 */
  detail?: string
  /** 真实错误信息（仅在 status === 'failed' 时显示）。 */
  errorMessage?: string
  model?: string
  done?: number
  total?: number
  queuePosition?: number
  stages?: readonly StudioProgressSlot[]
  /** 仅用于确定性百分比或预览场景的显式进度值（0–100）。 */
  percent?: number
  /** 是否在界面展示「预估进度」而非真实精确进度标签。 */
  estimated?: boolean
  stopLabel?: string
  onStop?: () => void
  /** 禁用自动彩蛋挂载（如静态预览或嵌套缩略卡片）。 */
  disableEasterEgg?: boolean
}

export function GenerationProgress(props: GenerationProgressProps): React.JSX.Element {
  const theme = resolveProgressTheme(props.theme)
  const layout = props.layout ?? 'horizontal'
  const status: GenerationProgressStatus = props.status ?? (props.phase === 'completed' ? 'completed' : 'running')
  const effectivePhase = status === 'completed'
    ? 'completed'
    : props.stages && props.stages.length > 1
      ? (props.phase === 'analyzing' && props.mode === 'felt' ? 'analyzing' : aggregateBatchPhase(props.stages, props.phase))
      : props.phase

  const queuedAhead = props.queuePosition && props.queuePosition > 0
    ? props.queuePosition
    : (props.stages?.length
      ? props.stages.reduce<number>((min, s) => s.queuePosition && s.queuePosition > 0 ? (min === 0 ? s.queuePosition : Math.min(min, s.queuePosition)) : min, 0)
      : 0)
  const isWaitingInQueue = status === 'running' && effectivePhase === 'submitted' && queuedAhead > 0
  const active = status === 'running' && effectivePhase !== 'completed'

  const fallbackStart = useRef(Date.now())
  const lastRunKey = useRef(props.runKey)
  const maxPercent = useRef(0)
  const stageStartRef = useRef(Date.now())
  const prevPhaseRef = useRef<StudioProgressPhase>(effectivePhase)
  const lastEventAtRef = useRef(props.lastUpdatedAt ?? Date.now())
  const prevSignalRef = useRef('')
  const [now, setNow] = useState(() => Date.now())
  const [detailsOpen, setDetailsOpen] = useState(false)

  if (lastRunKey.current !== props.runKey) {
    lastRunKey.current = props.runKey
    const t = Date.now()
    fallbackStart.current = t
    stageStartRef.current = t
    lastEventAtRef.current = props.lastUpdatedAt ?? t
    prevPhaseRef.current = effectivePhase
    maxPercent.current = 0
  }

  // 仅基于真实后台状态变化刷新“本步耗时起点”与“最近真实更新时间”，绝不用定时器伪造刷新。
  const backendSignal = [
    status,
    effectivePhase,
    props.done ?? 0,
    props.total ?? 0,
    queuedAhead,
    props.errorMessage ?? '',
    props.stages?.map(s => `${s.status}:${s.phase ?? ''}:${s.queuePosition ?? 0}`).join('|') ?? '',
  ].join('#')

  if (prevPhaseRef.current !== effectivePhase) {
    prevPhaseRef.current = effectivePhase
    stageStartRef.current = Date.now()
  }
  if (prevSignalRef.current && prevSignalRef.current !== backendSignal) {
    lastEventAtRef.current = props.lastUpdatedAt ?? Date.now()
  }
  prevSignalRef.current = backendSignal
  if (props.lastUpdatedAt && props.lastUpdatedAt > lastEventAtRef.current) {
    lastEventAtRef.current = props.lastUpdatedAt
  }

  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [active])

  const startMs = props.startedAt && props.startedAt > 0 ? props.startedAt : fallbackStart.current
  const totalElapsedSec = Math.max(0, (now - startMs) / 1000)
  const stageElapsedSec = Math.max(0, (now - stageStartRef.current) / 1000)
  const updatedAgoMs = Math.max(0, now - lastEventAtRef.current)

  let percent: number
  const isEstimated = props.percent === undefined && props.estimated !== false
  if (typeof props.percent === 'number') {
    percent = Math.max(0, Math.min(100, Math.round(props.percent)))
  } else if (status === 'completed') {
    percent = 100
  } else if (status === 'failed' || status === 'cancelled') {
    percent = Math.min(96, Math.max(maxPercent.current, computeEstimatedPercent(effectivePhase, totalElapsedSec, props.done, props.total, props.stages, now, startMs)))
  } else {
    const raw = isWaitingInQueue
      ? 6
      : computeEstimatedPercent(effectivePhase, totalElapsedSec, props.done, props.total, props.stages, now, startMs)
    // 严格遵守：未收到真实完成信号前绝不到 100%。
    const capped = Math.min(99, raw)
    percent = Math.max(maxPercent.current, capped)
  }
  maxPercent.current = percent

  const activeIndex = status === 'completed' ? 4 : PHASE_STEP_INDEX[effectivePhase]
  const currentStageName = isWaitingInQueue ? '队列排队中' : theme.stages[activeIndex]
  const safeTotal = Math.max(1, props.total ?? 1)
  const safeDone = Math.max(0, Math.min(safeTotal, props.done ?? 0))
  const currentOrdinal = Math.min(safeTotal, safeDone + (active ? 1 : 0))

  const mainTitle = props.title
    ?? (status === 'failed'
      ? `${theme.label}生成失败`
      : status === 'cancelled'
        ? `${theme.label}任务已取消`
        : status === 'completed'
          ? `${theme.label}成图已就绪`
          : isWaitingInQueue
            ? `队列排队中（排第 ${queuedAhead} 位）`
            : safeTotal > 1
              ? `正在生成第 ${currentOrdinal} 张`
              : `${theme.label} · ${currentStageName}`)

  const subBadge = props.badge ?? (safeTotal > 1 ? `已完成 ${safeDone} / ${safeTotal} 张` : undefined)
  const hintText = status === 'failed'
    ? (props.errorMessage || '本次生成未完成，可调整设置后重试')
    : status === 'cancelled'
      ? '任务已停止，已完成的结果已保留'
      : (props.detail || progressHintForPhase(effectivePhase, props.mode, queuedAhead))

  const pointerDims = layout === 'compact' ? theme.pointerC : theme.pointerH
  const trackHeight = layout === 'compact' ? theme.trackHeightC : theme.trackHeightH
  const pointerStyle = {
    left: `${percent}%`,
    width: `${pointerDims.width}px`,
    height: `${pointerDims.height}px`,
    marginLeft: `${-pointerDims.width / 2 + pointerDims.offsetX}px`,
    marginTop: `${-pointerDims.height / 2 + pointerDims.offsetY}px`,
  } as React.CSSProperties

  // 毛线球旋转角度直接与位移百分比联动，呈现真实滚动效果；完成/失败时平滑停住。
  const rollAngle = theme.pointerMotion === 'roll' ? Math.round(percent * 7.2) : 0
  const pointerImgStyle = theme.pointerMotion === 'roll'
    ? ({ '--gp-roll-deg': `${rollAngle}deg` } as React.CSSProperties)
    : undefined

  const runningSlots = props.stages?.filter(s => s.status === 'running' && !(s.queuePosition && s.queuePosition > 0)).length ?? (active && !isWaitingInQueue ? 1 : 0)
  const queuedSlots = props.stages?.filter(s => s.status === 'queued' || (s.queuePosition && s.queuePosition > 0)).length ?? (isWaitingInQueue ? 1 : 0)

  const railNode = (
    <div
      className={css.railArea}
      data-gp-theme={theme.id}
      data-gp-motion={theme.pointerMotion}
      data-gp-active={active ? 'true' : 'false'}
      style={{ '--gp-track-h': `${trackHeight}px` } as React.CSSProperties}
    >
      {!props.disableEasterEgg && (
        <ProgressCatAnchor
          runKey={props.runKey ?? `${theme.id}-${startMs}`}
          active={active}
          status={status}
          elapsedSec={totalElapsedSec}
          pointerPercent={percent}
          compact={layout === 'compact'}
        />
      )}
      <div
        className={css.trackShell}
        role="progressbar"
        aria-label={mainTitle}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        {/* 未完成部分：浅金棕色连续虚线，严禁出现任何节点/数字/圆圈 */}
        <div className={css.dashedLine} aria-hidden="true" />
        {/* 已完成部分：真实手工艺无缝平铺材质轨道（background-repeat: repeat-x，绝不拉伸变形） */}
        <div
          className={css.materialTrack}
          style={{
            width: `${percent}%`,
            backgroundImage: `url("${theme.track}")`,
          }}
          aria-hidden="true"
        />
        {/* 动态指针：独立透明素材随进度平滑移动 */}
        <div className={css.pointerHolder} style={pointerStyle} aria-hidden="true">
          <img
            src={theme.pointer}
            alt=""
            draggable={false}
            className={css.pointerImg}
            data-motion={theme.pointerMotion}
            data-running={active ? 'true' : 'false'}
            style={pointerImgStyle}
          />
        </div>
      </div>
    </div>
  )

  const stagesNode = (
    <ol className={css.stageLabels} aria-label="生成阶段">
      {theme.stages.map((label, idx) => {
        const state = status === 'failed' && idx === activeIndex
          ? 'failed'
          : status === 'completed' || idx < activeIndex
            ? 'done'
            : idx === activeIndex && status === 'running'
              ? 'active'
              : 'pending'
        return (
          <li key={label} className={css.stageLabel} data-state={state}>
            <span>{label}</span>
          </li>
        )
      })}
    </ol>
  )

  if (layout === 'compact') {
    return (
      <div
        className={css.compactCard}
        role="status"
        aria-live="polite"
        data-generation-progress="compact"
        data-progress-theme={theme.id}
        data-studio-progress={effectivePhase}
        data-studio-tile-progress={effectivePhase}
        data-status={status}
      >
        <div className={css.compactHead}>
          <strong className={css.compactTitle}>{currentStageName}</strong>
          <div className={css.compactMetrics}>
            <span className={css.compactClock}>总用时 {formatClock(totalElapsedSec)}</span>
            <span className={css.compactPercent}>{percent}%</span>
          </div>
        </div>

        {railNode}
        {stagesNode}

        <div className={css.hintBar} data-tone={status === 'failed' ? 'error' : 'warm'}>
          <span className={css.hintText}>{hintText}</span>
        </div>
      </div>
    )
  }

  return (
    <div
      className={css.horizontalCard}
      role="status"
      aria-live="polite"
      data-generation-progress="horizontal"
      data-progress-theme={theme.id}
      data-studio-progress={effectivePhase}
      data-status={status}
    >
      {/* 第一行：任务标题与已完成量 | 总耗时、详情、停止 */}
      <div className={css.hHead}>
        <div className={css.hTitleRow}>
          <strong className={css.hTitle}>{mainTitle}</strong>
          {subBadge ? (
            <>
              <span className={css.sep} aria-hidden="true">|</span>
              <span className={css.hSub}>{subBadge}</span>
            </>
          ) : null}
        </div>
        <div className={css.hTools}>
          <span className={css.hClock}>总用时 {formatClock(totalElapsedSec)}</span>
          <span className={css.sep} aria-hidden="true">|</span>
          <button
            type="button"
            className={css.detailToggle}
            aria-expanded={detailsOpen}
            onClick={() => setDetailsOpen(v => !v)}
          >
            详情 <ChevronDown size={13} className={detailsOpen ? css.chevOpen : undefined} aria-hidden="true" />
          </button>
          {active && props.onStop ? (
            <button type="button" className={css.stopBtn} onClick={props.onStop}>
              {props.stopLabel ?? '停止未完成任务'}
            </button>
          ) : null}
        </div>
      </div>

      {/* 第二行：真实材质轨道 + 动态指针 + 右侧百分比 */}
      <div className={css.hTrackRow}>
        {railNode}
        <div className={css.hPercentCol}>
          <strong className={css.hPercent}>{percent}%</strong>
          <small className={css.hPercentLabel}>
            {status === 'completed'
              ? '已完成'
              : status === 'failed'
                ? '已中断'
                : safeTotal > 1
                  ? (isEstimated ? '预估总进度' : '总进度')
                  : (isEstimated ? '预估进度' : '本张进度')}
          </small>
        </div>
      </div>

      {/* 第三行：五阶段文字（无节点、无数字、无图标） */}
      {stagesNode}

      {/* 第四行：浅暖色实时状态提示区 */}
      <div className={css.hintBar} data-tone={status === 'failed' ? 'error' : 'warm'}>
        <span className={css.hintText}>{hintText}</span>
        <span className={css.hintMeta}>
          本步 {formatClock(stageElapsedSec)} · {formatAgo(updatedAgoMs)}
        </span>
      </div>

      {/* 展开详情：保留原有模型名、并发槽位与技术信息 */}
      {detailsOpen ? (
        <div className={css.detailDrawer} data-progress-details="">
          <div><span>工作区主题</span><strong>{theme.label}</strong></div>
          <div><span>当前模型</span><strong>{props.model || '宿主默认模型'}</strong></div>
          <div><span>并发状态</span><strong>{runningSlots} 路生成中{queuedSlots > 0 ? ` · ${queuedSlots} 路排队中` : ''}</strong></div>
          <div><span>进度来源</span><strong>{isEstimated ? '真实阶段驱动（阶段内平滑预估）' : '实时进度'}</strong></div>
        </div>
      ) : null}
    </div>
  )
}
