import { pickCatCaughtDialogue } from './dialogue.config.ts'

export interface LinkageEvent {
  readonly id: number
  readonly line: string
  readonly triggeredAt: number
}

/**
 * 角色联动独立协调器：
 * 当奶橘猫正在进度条上睡觉且小熊被召唤时，触发专属互动剧情，
 * 双方各自按独立时间线执行（小熊贴近进度条看猫说话 → 小猫惊醒逃跑 → 小熊无奈摇头），避免动画状态互相冲突。
 */
export function createCatCaughtLinkage(nextId: number, recentLines: string[]): LinkageEvent {
  return {
    id: nextId,
    line: pickCatCaughtDialogue(recentLines),
    triggeredAt: Date.now(),
  }
}
