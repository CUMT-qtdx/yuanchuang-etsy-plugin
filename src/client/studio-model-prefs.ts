import type { ChannelConfig } from '../protocol.ts'
import type { WorkroomId } from '../studios/registry.ts'
import type { ModelPickerValue } from './ModelPicker.tsx'

export const ROOM_MODEL_PREFS_KEY = 'etsy-studio-room-models-v1'

export type RoomModelPrefs = Partial<Record<WorkroomId, ModelPickerValue>>

export function readRoomModelPrefs(): RoomModelPrefs {
  try {
    const raw = localStorage.getItem(ROOM_MODEL_PREFS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return {}
    const clean: RoomModelPrefs = {}
    for (const room of ['felt', 'hoop', 'reorder', 'charm', 'leather'] as const) {
      const entry = parsed[room] as { channelId?: unknown; model?: unknown } | undefined
      if (entry && typeof entry.model === 'string' && entry.model.trim()) {
        clean[room] = {
          channelId: typeof entry.channelId === 'string' ? entry.channelId : '',
          model: entry.model.trim(),
        }
      }
    }
    return clean
  } catch {
    return {}
  }
}

export function writeRoomModelPrefs(prefs: RoomModelPrefs): void {
  try {
    localStorage.setItem(ROOM_MODEL_PREFS_KEY, JSON.stringify(prefs))
  } catch { /* 存储不可用时仅本次会话有效 */ }
}

export function isModelChoiceAvailable(
  choice: ModelPickerValue | undefined,
  channels?: readonly ChannelConfig[],
): choice is ModelPickerValue {
  if (!choice?.model?.trim()) return false
  if (!channels?.length) return true
  return channels.some(ch =>
    (!choice.channelId || ch.id === choice.channelId)
    && ch.models.some(m => m.alias === choice.model || m.id === choice.model),
  )
}

/** 解析当前工作台应使用的生图模型：若本工作台有独立记忆且渠道有效则优先使用，否则平滑继承宿主默认模型。 */
export function resolveRoomModelChoice(
  room: WorkroomId,
  prefs: RoomModelPrefs,
  hostChoice: ModelPickerValue,
  channels?: readonly ChannelConfig[],
): { choice: ModelPickerValue; isCustom: boolean } {
  const saved = prefs[room]
  if (saved && isModelChoiceAvailable(saved, channels)) {
    return { choice: saved, isCustom: true }
  }
  return { choice: hostChoice, isCustom: false }
}
