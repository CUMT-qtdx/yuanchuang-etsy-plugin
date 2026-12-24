import {
  GenerationProgress,
  stageToProgressPhase,
  type GenerationProgressStatus,
  type StudioProgressMode,
  type StudioProgressPhase,
  type StudioProgressSlot,
} from './GenerationProgress.tsx'
import type { ProgressThemeId } from './generation-progress-themes.ts'

export {
  GenerationProgress,
  stageToProgressPhase,
  type GenerationProgressStatus,
  type ProgressThemeId,
  type StudioProgressMode,
  type StudioProgressPhase,
  type StudioProgressSlot,
}

/** 兼容现有工作台调用方：统一转发至全新真实材质 GenerationProgress 组件。 */
export function StudioProgressBar(props: {
  theme?: ProgressThemeId
  mode: StudioProgressMode
  phase: StudioProgressPhase
  status?: GenerationProgressStatus
  variant?: 'card' | 'banner'
  runKey?: string
  startedAt?: number
  headline?: string
  detail?: string
  errorMessage?: string
  badge?: string
  model?: string
  done?: number
  total?: number
  queuePosition?: number
  stages?: readonly StudioProgressSlot[]
  stopLabel?: string
  onStop?: () => void
}): React.JSX.Element {
  const theme: ProgressThemeId = props.theme ?? (props.mode === 'felt' ? 'wool' : 'default')
  return (
    <GenerationProgress
      theme={theme}
      layout="horizontal"
      mode={props.mode}
      phase={props.phase}
      status={props.status}
      runKey={props.runKey}
      startedAt={props.startedAt}
      title={props.headline}
      badge={props.badge}
      detail={props.detail}
      errorMessage={props.errorMessage}
      model={props.model}
      done={props.done}
      total={props.total}
      queuePosition={props.queuePosition}
      stages={props.stages}
      stopLabel={props.stopLabel}
      onStop={props.onStop}
    />
  )
}

/** 多图网格中单张卡片的紧凑材质进度卡片。 */
export function StudioTileProgress(props: {
  theme?: ProgressThemeId
  phase: StudioProgressPhase
  status?: GenerationProgressStatus
  badge?: string
  startedAt?: number
  runKey?: string
  queuePosition?: number
  errorMessage?: string
}): React.JSX.Element {
  return (
    <GenerationProgress
      theme={props.theme ?? 'sticker'}
      layout="compact"
      mode="direct"
      phase={props.phase}
      status={props.status}
      runKey={props.runKey}
      startedAt={props.startedAt}
      badge={props.badge}
      queuePosition={props.queuePosition}
      errorMessage={props.errorMessage}
      total={1}
      done={props.phase === 'completed' ? 1 : 0}
    />
  )
}
