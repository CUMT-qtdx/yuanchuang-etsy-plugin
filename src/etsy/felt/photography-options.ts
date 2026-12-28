// 仅扩展背景输入与旧设置兼容，不修改已发布的摄影/构图v1.0规则正文。
import { photographyPresets as builtInPresets, normalizePhotography as normalizeBase, effectivePhotography as effectiveBase, explicitBackground, photographyBlock as baseBlock, type PhotographySettings as BaseSettings } from './photography-v1.ts'
import { compositionBlock as baseComposition } from './composition-v1.ts'
import type { FeltScene } from './types.ts'
import { photographicEnvironment } from './photography-contract.ts'
export { PHOTOGRAPHY_VERSION, defaultPhotography, aspectRatios } from './photography-v1.ts'

export const feltStyleTones = [
  { value: 'realistic', label: '写实成熟风', hint: '对标 LanStudioAU：自然动物比例、粗颗粒混纺原毛、无腮红克制神态、阴天漫射光' },
  { value: 'gentle-cute', label: '温和萌系', hint: '保留柔和圆润比例与温和可爱手作风格（适合老款人物/Q版摆件）' },
] as const
export type FeltStyleTone = typeof feltStyleTones[number]['value']

export const extraFeltPresets = [
  { value: 'whitewashed-wood', label: '浅白做旧木桌' },
  { value: 'soft-grey-felt', label: '浅灰毛呢纯底' },
  { value: 'woodland-moss', label: '森林苔藓' },
  { value: 'hand-held', label: '掌心手持' },
] as const
export const photographyPresets = [...builtInPresets, ...extraFeltPresets, { value: 'custom', label: '自定义背景' }] as const
type ExtendedScenePreset = typeof extraFeltPresets[number]['value']
export type PhotographySettings = Omit<BaseSettings, 'photography_preset'> & {
  photography_preset: BaseSettings['photography_preset'] | ExtendedScenePreset | 'custom'
  custom_background?: string
  scene_theme?: FeltScene
  explicit_controls?: Array<'background' | 'framing' | 'aspect'>
  style_tone?: FeltStyleTone
}
const isExtendedScenePreset = (v: unknown): v is ExtendedScenePreset =>
  v === 'whitewashed-wood' || v === 'soft-grey-felt' || v === 'woodland-moss' || v === 'hand-held'
const isExtendedPreset = (v: unknown): v is ExtendedScenePreset | 'custom' =>
  v === 'custom' || isExtendedScenePreset(v)
const isStyleTone = (v: unknown): v is FeltStyleTone => v === 'realistic' || v === 'gentle-cute'
const toBase = (settings: PhotographySettings): BaseSettings => ({ ...settings, photography_preset: isExtendedPreset(settings.photography_preset) ? 'natural-tabletop' : settings.photography_preset })
export function resolveStyleTone(settings?: Pick<PhotographySettings, 'style_tone'>): FeltStyleTone {
  return settings?.style_tone === 'gentle-cute' ? 'gentle-cute' : 'realistic'
}
export function normalizePhotography(value: unknown, fallback?: PhotographySettings): PhotographySettings {
  const raw = value === undefined ? fallback : value
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return normalizeBase(raw)
  const input = raw as Record<string, unknown>
  if (input.custom_background !== undefined && (typeof input.custom_background !== 'string' || input.custom_background.length > 1000)) throw new Error('自定义背景请控制在1000字以内')
  const extPreset = isExtendedPreset(input.photography_preset) ? input.photography_preset : undefined
  const settings = normalizeBase({ ...input, ...(extPreset ? { photography_preset: 'natural-tabletop' } : {}) }, fallback ? toBase(fallback) : undefined)
  // 当前下拉选项是背景的单一来源，残留旧布尔标记不能覆盖新选择。
  const preset = Array.isArray(input.explicit_controls) && input.explicit_controls.includes('background')
    ? extPreset ?? settings.photography_preset
    : settings.preserve_background ? 'preserve-original' as const : extPreset ?? settings.photography_preset
  const controls = Array.isArray(input.explicit_controls) ? input.explicit_controls.filter((value): value is 'background' | 'framing' | 'aspect' => value === 'background' || value === 'framing' || value === 'aspect') : []
  const theme = ['minimal','lifestyle','christmas','autumn','study'].includes(String(input.scene_theme)) ? input.scene_theme as FeltScene : undefined
  const styleTone = isStyleTone(input.style_tone) ? input.style_tone : isStyleTone(fallback?.style_tone) ? fallback.style_tone : undefined
  return { ...settings, photography_preset: preset,
    preserve_background: preset === 'preserve-original',
    ...(controls.length ? { explicit_controls: [...new Set(controls)] } : {}), ...(theme ? { scene_theme: theme } : {}),
    ...(styleTone ? { style_tone: styleTone } : {}),
    ...(typeof input.custom_background === 'string' ? { custom_background: input.custom_background.trim() } : {}) }
}
export function effectivePhotography(settings: PhotographySettings, userText: string): PhotographySettings {
  const result = effectiveBase(toBase(settings), userText)
  const controls = settings.explicit_controls ?? []
  return { ...settings, ...result, ...(isExtendedPreset(settings.photography_preset) && !result.preserve_background ? { photography_preset: settings.photography_preset } : {}),
    ...(controls.includes('background') ? { photography_preset: settings.photography_preset, preserve_background: settings.photography_preset === 'preserve-original' } : {}),
    ...(controls.includes('framing') ? { framing_policy: settings.framing_policy, subject_height_ratio: settings.subject_height_ratio } : {}),
    ...(controls.includes('aspect') ? { aspect_ratio: settings.aspect_ratio } : {}) }
}
export function photographyBlock(settings: PhotographySettings, scene: FeltScene, userText: string): string {
  if (settings.explicit_controls?.includes('background') || isExtendedScenePreset(settings.photography_preset)) return photographyBlockV2(settings, scene, userText)
  if (settings.photography_preset !== 'custom' || settings.preserve_background) return baseBlock(toBase(settings), scene, userText)
  if (!settings.custom_background?.trim()) throw new Error('选择“其他 / 自定义”后，请填写背景描述')
  return `Use this user-defined photographic environment: ${settings.custom_background.trim()}. Apply it to the scene only; do not redesign the product or add accessories to it. Explicit latest user instructions take precedence over this saved scene. Preserve true product colours, realistic support, coherent contact shadows and spatial scale. Keep the full product and its fine material details in focus, with a naturally softer distant background. Do not add an automatic wooden table, wall or seasonal props unless requested in this description.`
}
export function photographyBlockV2(
  settings: PhotographySettings,
  scene: FeltScene,
  userText: string,
  options?: { ornament?: boolean; themeText?: string; latestInstruction?: string },
): string {
  // 改图指令里明确要求更换场景/背景时，直接转为自定义场景替换，避免残留旧预设（如禁止节日装饰的木桌或保留原背景）与最新指令冲突。
  if (options?.latestInstruction && explicitBackground(options.latestInstruction)) {
    return photographicEnvironment(
      { ...settings, photography_preset: 'custom', preserve_background: false, custom_background: options.latestInstruction.trim() },
      scene,
      options,
    )
  }
  if (settings.photography_preset !== 'custom') return photographicEnvironment(settings, scene, options)
  if (settings.preserve_background) return baseBlock(toBase(settings), scene, userText)
  if (!settings.custom_background?.trim()) throw new Error('选择“其他 / 自定义”后，请填写背景描述')
  return photographicEnvironment(settings, scene, options)
}
export function compositionBlock(settings: PhotographySettings): string { return baseComposition(toBase(settings)) }
