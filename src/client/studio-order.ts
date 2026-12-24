import { isWorkroomId, STUDIO_MODULES, type WorkroomId } from '../studios/registry.ts'

const ORDER_STORAGE_KEY = 'etsy-studio-room-order-v1'
const SESSION_ROOM_KEY = 'etsy-studio-session-room-v1'

export const DEFAULT_ROOM_ORDER: readonly WorkroomId[] = STUDIO_MODULES.map(item => item.id)

export function normalizeRoomOrder(raw: unknown): WorkroomId[] {
  const seen = new Set<WorkroomId>()
  const result: WorkroomId[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (isWorkroomId(item) && !seen.has(item)) {
        seen.add(item)
        result.push(item)
      }
    }
  }
  for (const id of DEFAULT_ROOM_ORDER) {
    if (!seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }
  return result
}

export function readRoomOrder(): WorkroomId[] {
  try {
    const saved = localStorage.getItem(ORDER_STORAGE_KEY)
    if (!saved) return [...DEFAULT_ROOM_ORDER]
    return normalizeRoomOrder(JSON.parse(saved))
  } catch {
    return [...DEFAULT_ROOM_ORDER]
  }
}

export function writeRoomOrder(order: readonly WorkroomId[]): WorkroomId[] {
  const normalized = normalizeRoomOrder(order)
  try {
    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(normalized))
  } catch { /* 存储不可用时本次会话仍生效 */ }
  return normalized
}

export function readSessionRoom(): WorkroomId | undefined {
  try {
    const saved = sessionStorage.getItem(SESSION_ROOM_KEY)
    return isWorkroomId(saved) ? saved : undefined
  } catch {
    return undefined
  }
}

export function writeSessionRoom(room: WorkroomId): void {
  try {
    sessionStorage.setItem(SESSION_ROOM_KEY, room)
  } catch { /* 忽略会话存储异常 */ }
}

/**
 * 确定打开插件时的默认工作台：
 * - 同窗口刷新时保留本次会话所处工作台；
 * - 全新打开 DSH 时，默认进入用户排在第一位的工作台（order[0]）。
 */
export function resolveInitialRoom(order: readonly WorkroomId[]): WorkroomId {
  return readSessionRoom() ?? order[0] ?? 'felt'
}
