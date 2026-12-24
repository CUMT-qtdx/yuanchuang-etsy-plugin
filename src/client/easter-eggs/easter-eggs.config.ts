import { LOCAL_STUDIO_PREVIEW } from '../../protocol.ts'

export const EASTER_EGGS_STORAGE_KEY = 'etsy-studio-easter-eggs-enabled'
export const EASTER_EGGS_DAILY_GEN_KEY = 'etsy-studio-easter-eggs-daily-gen'
export const EASTER_EGGS_DEBUG_KEY = 'etsy-studio-easter-eggs-debug'

export const EASTER_EGG_CONFIG = {
  /** 任务持续超过 10 秒后进行一次自动触发判定 */
  catMinDurationSec: 10,
  /** 每次生成任务自动触发概率（20%） */
  catTriggerProbability: 0.2,
  /** 自动触发冷却时间（3 分钟） */
  catCooldownMs: 3 * 60 * 1000,
  /** 小猫出现后 15~25 秒若任务未结束则进入带薪摸鱼睡觉 */
  catSleepMinSec: 15,
  catSleepMaxSec: 25,
  /** 小猫离场动画总时长（1.25 秒，严格控制在 1~1.5 秒内） */
  catExitDurationMs: 1250,
  /** 品牌 Logo 1.5 秒内连续点击 3 次召唤大熊 */
  bearClickCount: 3,
  bearClickWindowMs: 1500,
  /** 大熊连续 15 秒无互动自动挥手缩回 */
  bearIdleDismissMs: 15000,
  /** 顶部文字区域 2 秒内连续点击 5 次触发重力失控 */
  gravityClickCount: 5,
  gravityClickWindowMs: 2000,
  /** 重力失控持续 8 秒后飞回原位 */
  gravityDurationMs: 8000,
  /** 当天生成次数达到该阈值时大熊触发高产专属文案 */
  dailyHighGenerationThreshold: 8,
} as const

export function readEasterEggsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(EASTER_EGGS_STORAGE_KEY)
    if (raw === '0' || raw === 'false') return false
    return true
  } catch {
    return true
  }
}

export function writeEasterEggsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(EASTER_EGGS_STORAGE_KEY, enabled ? '1' : '0')
  } catch { /* 存储不可用时仅本次会话生效 */ }
}

function todayKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function readDailyGenerationCount(): number {
  try {
    const raw = localStorage.getItem(EASTER_EGGS_DAILY_GEN_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as { date?: string; count?: number }
    return parsed.date === todayKey() && typeof parsed.count === 'number' ? parsed.count : 0
  } catch {
    return 0
  }
}

export function bumpDailyGenerationCount(): number {
  const next = readDailyGenerationCount() + 1
  try {
    localStorage.setItem(EASTER_EGGS_DAILY_GEN_KEY, JSON.stringify({ date: todayKey(), count: next }))
  } catch { /* 忽略 */ }
  return next
}

/** 仅本地预览 / 开发模式 / 显式开启调试参数时显示彩蛋调试面板 */
export function isEasterEggDebugAvailable(): boolean {
  if (LOCAL_STUDIO_PREVIEW) return true
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      if (params.get('eggDebug') === '1') return true
      if (localStorage.getItem(EASTER_EGGS_DEBUG_KEY) === '1') return true
    }
  } catch { /* 忽略 */ }
  return false
}
