import { PROGRESS_ASSETS, type ProgressAssetTheme } from './progress-assets.ts'

export type ProgressThemeId = ProgressAssetTheme | 'default'
export type PointerMotion = 'roll' | 'stitch' | 'peel' | 'swing' | 'stamp'

export interface ProgressThemeConfig {
  readonly id: ProgressThemeId
  readonly label: string
  readonly assetKey: ProgressAssetTheme
  readonly track: string
  readonly pointer: string
  readonly pointerMotion: PointerMotion
  /** 横向版轨道高度（px） */
  readonly trackHeightH: number
  /** 紧凑卡片版轨道高度（px） */
  readonly trackHeightC: number
  /** 横向版指针渲染宽高（px）与锚点微调 */
  readonly pointerH: { width: number; height: number; offsetX: number; offsetY: number }
  /** 紧凑版指针渲染宽高（px）与锚点微调 */
  readonly pointerC: { width: number; height: number; offsetX: number; offsetY: number }
  /** 五阶段名称（按真实流程顺序） */
  readonly stages: readonly [string, string, string, string, string]
}

function makeTheme(
  id: ProgressThemeId,
  label: string,
  assetKey: ProgressAssetTheme,
  pointerMotion: PointerMotion,
  stages: readonly [string, string, string, string, string],
  dims: {
    trackHeightH: number
    trackHeightC: number
    pointerH: { width: number; height: number; offsetX: number; offsetY: number }
    pointerC: { width: number; height: number; offsetX: number; offsetY: number }
  },
): ProgressThemeConfig {
  const asset = PROGRESS_ASSETS[assetKey]
  return {
    id,
    label,
    assetKey,
    track: asset.track,
    pointer: asset.pointer,
    pointerMotion,
    stages,
    ...dims,
  }
}

export const PROGRESS_THEMES: Record<ProgressThemeId, ProgressThemeConfig> = {
  wool: makeTheme(
    'wool',
    '羊毛毡',
    'wool',
    'roll',
    ['任务提交', '读图规划', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 13,
      trackHeightC: 10,
      pointerH: { width: 34, height: 34, offsetX: 0, offsetY: -1 },
      pointerC: { width: 25, height: 25, offsetX: 0, offsetY: -1 },
    },
  ),
  embroidery: makeTheme(
    'embroidery',
    '绣绷',
    'embroidery',
    'stitch',
    ['任务提交', '规则构建', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 11,
      trackHeightC: 9,
      pointerH: { width: 72, height: 29, offsetX: 12, offsetY: 1 },
      pointerC: { width: 52, height: 21, offsetX: 8, offsetY: 1 },
    },
  ),
  sticker: makeTheme(
    'sticker',
    '贴纸排版',
    'sticker',
    'peel',
    ['任务提交', '规则构建', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 18,
      trackHeightC: 14,
      pointerH: { width: 38, height: 35, offsetX: 0, offsetY: 0 },
      pointerC: { width: 28, height: 26, offsetX: 0, offsetY: 0 },
    },
  ),
  charm: makeTheme(
    'charm',
    '挂饰',
    'charm',
    'swing',
    ['任务提交', '规则构建', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 12,
      trackHeightC: 9,
      pointerH: { width: 22, height: 39, offsetX: 2, offsetY: 12 },
      pointerC: { width: 17, height: 30, offsetX: 1, offsetY: 9 },
    },
  ),
  leather: makeTheme(
    'leather',
    '皮革雕刻',
    'leather',
    'stamp',
    ['任务提交', '规则构建', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 18,
      trackHeightC: 13,
      pointerH: { width: 30, height: 46, offsetX: 0, offsetY: -12 },
      pointerC: { width: 22, height: 34, offsetX: 0, offsetY: -9 },
    },
  ),
  default: makeTheme(
    'default',
    '创作任务',
    'wool',
    'roll',
    ['任务提交', '读图规划', '云端绘图', '回传去痕', '成图就绪'],
    {
      trackHeightH: 13,
      trackHeightC: 10,
      pointerH: { width: 34, height: 34, offsetX: 0, offsetY: -1 },
      pointerC: { width: 25, height: 25, offsetX: 0, offsetY: -1 },
    },
  ),
}

export function resolveProgressTheme(theme?: ProgressThemeId): ProgressThemeConfig {
  return (theme && PROGRESS_THEMES[theme]) || PROGRESS_THEMES.default
}
