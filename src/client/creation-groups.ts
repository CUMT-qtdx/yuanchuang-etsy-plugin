// 记录左侧创作分组的本机折叠状态（按工作台隔离），切换面板或重开后保留习惯。
const COLLAPSED_KEY = 'etsy-creation-collapsed-groups'

const storage = (): Storage | undefined => {
  try { return globalThis.localStorage } catch { return undefined }
}

const keyFor = (scope: string): string => (scope === 'felt' || !scope ? COLLAPSED_KEY : `${COLLAPSED_KEY}:${scope}`)

export function readCollapsedGroups(scope = 'felt'): Set<string> {
  try {
    const raw = storage()?.getItem(keyFor(scope))
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((item): item is string => typeof item === 'string' && item !== ''))
  } catch { return new Set() }
}

export function writeCollapsedGroups(ids: ReadonlySet<string>, scope = 'felt'): void {
  try { storage()?.setItem(keyFor(scope), JSON.stringify([...ids])) } catch { /* 忽略隐私模式写入失败 */ }
}
