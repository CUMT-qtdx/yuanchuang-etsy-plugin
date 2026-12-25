/**
 * 工作台高频素胚 / 样图 / Logo 本机快捷收藏夹（每工作台最多 10 项）。
 * 优先存入浏览器 IndexedDB（容量充裕不触发 localStorage 配额上限），并在受限环境下平滑降级。
 */
import type { WorkroomId } from '../studios/registry.ts'

export interface StudioFavoriteItem {
  id: string
  scope: WorkroomId
  slot: string
  label: string
  dataUrl: string
  createdAt: number
}

const DB_NAME = 'yc-etsy-studio-favorites-v1'
const STORE_NAME = 'favorites'
const FALLBACK_KEY = 'yc-etsy-studio-favorites-fallback-v1'
const MAX_PER_SCOPE = 10

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
          store.createIndex('scope', 'scope', { unique: false })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function readFallback(): StudioFavoriteItem[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed as StudioFavoriteItem[] : []
  } catch {
    return []
  }
}

function writeFallback(items: StudioFavoriteItem[]): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(items))
  } catch { /* 忽略配额限制 */ }
}

async function compressFavoriteImage(dataUrl: string): Promise<string> {
  if (typeof document === 'undefined' || !dataUrl.startsWith('data:image/')) return dataUrl
  try {
    const img = new Image()
    img.src = dataUrl
    await img.decode()
    const maxDim = 1024
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    if (scale >= 0.98 && dataUrl.length <= 420_000) return dataUrl
    const w = Math.max(1, Math.round((img.naturalWidth || 512) * scale))
    const h = Math.max(1, Math.round((img.naturalHeight || 512) * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return dataUrl
    ctx.drawImage(img, 0, 0, w, h)
    const isPng = dataUrl.startsWith('data:image/png')
    const out = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88)
    return out.length < dataUrl.length ? out : dataUrl
  } catch {
    return dataUrl
  }
}

export async function listStudioFavorites(scope: WorkroomId): Promise<StudioFavoriteItem[]> {
  const db = await openDb()
  if (!db) {
    return readFallback().filter(item => item.scope === scope).sort((a, b) => b.createdAt - a.createdAt)
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const idx = tx.objectStore(STORE_NAME).index('scope')
      const req = idx.getAll(scope)
      req.onsuccess = () => {
        const rows = (req.result as StudioFavoriteItem[] ?? []).sort((a, b) => b.createdAt - a.createdAt)
        resolve(rows)
      }
      req.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

export async function saveStudioFavorite(input: {
  scope: WorkroomId
  slot: string
  label: string
  dataUrl: string
}): Promise<StudioFavoriteItem[]> {
  const cleanLabel = input.label.trim().slice(0, 18) || '常用素材'
  const compressed = await compressFavoriteImage(input.dataUrl)
  const item: StudioFavoriteItem = {
    id: `${input.scope}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    scope: input.scope,
    slot: input.slot,
    label: cleanLabel,
    dataUrl: compressed,
    createdAt: Date.now(),
  }
  const existing = await listStudioFavorites(input.scope)
  const trimmed = [item, ...existing].slice(0, MAX_PER_SCOPE)
  const droppedIds = existing.slice(MAX_PER_SCOPE - 1).map(row => row.id)

  const db = await openDb()
  if (!db) {
    const others = readFallback().filter(row => row.scope !== input.scope)
    writeFallback([...trimmed, ...others])
    return trimmed
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.put(item)
      for (const oldId of droppedIds) store.delete(oldId)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
  return trimmed
}

export async function removeStudioFavorite(scope: WorkroomId, id: string): Promise<StudioFavoriteItem[]> {
  const db = await openDb()
  if (!db) {
    const next = readFallback().filter(row => row.id !== id)
    writeFallback(next)
    return next.filter(row => row.scope === scope).sort((a, b) => b.createdAt - a.createdAt)
  }
  await new Promise<void>(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
  return listStudioFavorites(scope)
}
