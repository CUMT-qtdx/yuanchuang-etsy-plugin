/**
 * 节日限定彩蛋配置管理器：支持春节、元旦、圣诞节、万圣节、中秋节，
 * 并预留手动切换预览与圣诞节当天首次出图雪花飘落记录。
 */
export type HolidayThemeId = 'none' | 'spring' | 'newyear' | 'christmas' | 'halloween' | 'midautumn'

export interface HolidayThemeConfig {
  readonly id: HolidayThemeId
  readonly label: string
  readonly catAccessory: 'none' | 'santa-hat'
  readonly bearAccessory: 'none' | 'red-scarf'
  readonly firstSuccessSnow: boolean
}

export const HOLIDAY_THEMES: Record<HolidayThemeId, HolidayThemeConfig> = {
  none: { id: 'none', label: '日常模式', catAccessory: 'none', bearAccessory: 'none', firstSuccessSnow: false },
  spring: { id: 'spring', label: '春节限定', catAccessory: 'none', bearAccessory: 'red-scarf', firstSuccessSnow: false },
  newyear: { id: 'newyear', label: '元旦限定', catAccessory: 'none', bearAccessory: 'red-scarf', firstSuccessSnow: false },
  christmas: { id: 'christmas', label: '圣诞节限定', catAccessory: 'santa-hat', bearAccessory: 'red-scarf', firstSuccessSnow: true },
  halloween: { id: 'halloween', label: '万圣节限定', catAccessory: 'none', bearAccessory: 'none', firstSuccessSnow: false },
  midautumn: { id: 'midautumn', label: '中秋节限定', catAccessory: 'none', bearAccessory: 'none', firstSuccessSnow: false },
}

const SNOW_RECORD_KEY = 'etsy-studio-xmas-snow-date'

/** 依据公历（及常见农历大致窗口）自动识别当前节日，无节日返回 'none' */
export function detectCalendarHoliday(now = new Date()): HolidayThemeId {
  const m = now.getMonth() + 1
  const d = now.getDate()
  if (m === 12 && d >= 23 && d <= 27) return 'christmas'
  if ((m === 12 && d === 31) || (m === 1 && d <= 3)) return 'newyear'
  if ((m === 10 && d >= 29) || (m === 11 && d === 1)) return 'halloween'
  return 'none'
}

export function resolveHolidayTheme(override: HolidayThemeId | 'auto', now = new Date()): HolidayThemeConfig {
  const id = override === 'auto' ? detectCalendarHoliday(now) : override
  return HOLIDAY_THEMES[id] ?? HOLIDAY_THEMES.none
}

/** 圣诞节当天首次生成成功时触发一次克制的雪花飘落，之后当天不重复打扰 */
export function claimChristmasFirstSnow(holiday: HolidayThemeConfig, force = false): boolean {
  if (!force && !holiday.firstSuccessSnow) return false
  if (force) return true
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  try {
    if (localStorage.getItem(SNOW_RECORD_KEY) === today) return false
    localStorage.setItem(SNOW_RECORD_KEY, today)
    return true
  } catch {
    return true
  }
}
