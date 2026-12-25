/**
 * 五工作台独立提示词规则包热更新管理（无需重装整包 EXE 或重启宿主）。
 * 规则包存放在 <imageDataRoot>/rule-packs/<workroom>.json，启动和生图前均做严格格式校验；
 * 若本地文件损坏或不兼容，自动安全回退到内置规则，绝不阻断正常出图。
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { imageDataRoot } from '../image-storage-path.ts'
import { isWorkroomId, STUDIO_MODULES, studioModuleMeta, type WorkroomId } from './registry.ts'

export const RULE_PACK_MANIFEST_URL = 'https://raw.githubusercontent.com/CUMT-qtdx/yuanchuang-etsy-plugin/main/rule-packs/manifest.json'

export interface RulePackPayload {
  schema: 1
  workroom: WorkroomId
  ruleVersion: string
  updatedAt: string
  summary: string
  /** 追加在对应工作台最终提示词末尾的微调补充条款（例如最新避坑规则或质地校准）。 */
  promptAppendix?: string
  /** 按具体场景 ID 追加的微调补充条款。 */
  sceneAppendices?: Record<string, string>
}

export interface RulePackManifest {
  schema: 1
  updatedAt: string
  packs: Partial<Record<WorkroomId, RulePackPayload>>
}

export interface WorkroomRulePackStatus {
  workroom: WorkroomId
  label: string
  moduleVersion: string
  builtinRuleVersion: string
  activeRuleVersion: string
  source: 'builtin' | 'hot-updated'
  summary: string
  updatedAt?: string
  remoteRuleVersion?: string
  remoteSummary?: string
  updateAvailable: boolean
}

const cache = new Map<WorkroomId, RulePackPayload | null>()
let lastRemoteManifest: RulePackManifest | undefined
let lastCheckedAt = 0

function rulePacksDir(): string {
  return join(imageDataRoot(), 'rule-packs')
}

function packFilePath(workroom: WorkroomId): string {
  return join(rulePacksDir(), `${workroom}.json`)
}

function safeLine(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return ''
  return input.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, maxLen)
}

export function validateRulePack(raw: unknown, expectedWorkroom?: WorkroomId): RulePackPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('规则包格式无效')
  const obj = raw as Record<string, unknown>
  if (obj.schema !== 1) throw new Error('不支持的规则包格式版本')
  if (!isWorkroomId(obj.workroom)) throw new Error('规则包缺少有效工作台标识')
  if (expectedWorkroom && obj.workroom !== expectedWorkroom) throw new Error('规则包与目标工作台不匹配')
  const ruleVersion = safeLine(obj.ruleVersion, 64)
  if (!/^[a-zA-Z0-9._-]{2,64}$/.test(ruleVersion)) throw new Error('规则版本号格式无效')
  const updatedAt = safeLine(obj.updatedAt, 40) || new Date().toISOString()
  const summary = safeLine(obj.summary, 200) || '内置规则微调更新'
  const promptAppendix = safeLine(obj.promptAppendix, 2000) || undefined
  let sceneAppendices: Record<string, string> | undefined
  if (obj.sceneAppendices && typeof obj.sceneAppendices === 'object' && !Array.isArray(obj.sceneAppendices)) {
    const entries: Array<[string, string]> = []
    for (const [k, v] of Object.entries(obj.sceneAppendices as Record<string, unknown>)) {
      const key = safeLine(k, 40)
      const val = safeLine(v, 800)
      if (key && val) entries.push([key, val])
      if (entries.length >= 20) break
    }
    if (entries.length) sceneAppendices = Object.fromEntries(entries)
  }
  return {
    schema: 1,
    workroom: obj.workroom,
    ruleVersion,
    updatedAt,
    summary,
    ...(promptAppendix ? { promptAppendix } : {}),
    ...(sceneAppendices ? { sceneAppendices } : {}),
  }
}

export function readInstalledRulePack(workroom: WorkroomId): RulePackPayload | undefined {
  if (cache.has(workroom)) return cache.get(workroom) ?? undefined
  const file = packFilePath(workroom)
  if (!existsSync(file)) {
    cache.set(workroom, null)
    return undefined
  }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
    const valid = validateRulePack(parsed, workroom)
    cache.set(workroom, valid)
    return valid
  } catch {
    cache.set(workroom, null)
    return undefined
  }
}

export function installRulePack(pack: RulePackPayload): RulePackPayload {
  const valid = validateRulePack(pack)
  mkdirSync(rulePacksDir(), { recursive: true })
  writeFileSync(packFilePath(valid.workroom), JSON.stringify(valid, null, 2), 'utf8')
  cache.set(valid.workroom, valid)
  return valid
}

export function resetRulePack(workroom: WorkroomId): void {
  const file = packFilePath(workroom)
  if (existsSync(file)) rmSync(file, { force: true })
  cache.set(workroom, null)
}

export function clearRulePackCache(): void {
  cache.clear()
}

/** 将热更新规则包补充条款安全附加到最终提示词中；未安装热更包时零开销原样返回。 */
export function applyRulePackAppendix(workroom: WorkroomId, prompt: string, sceneId?: string): string {
  const pack = readInstalledRulePack(workroom)
  if (!pack) return prompt
  const extras = [
    pack.promptAppendix,
    sceneId ? pack.sceneAppendices?.[sceneId] : undefined,
  ].filter((part): part is string => !!part)
  if (!extras.length) return prompt
  return `${prompt}\n[RULE_PACK ${pack.ruleVersion}]\n${extras.join('\n')}`
}

export function listRulePackStatuses(): { checkedAt: number; items: WorkroomRulePackStatus[] } {
  const items: WorkroomRulePackStatus[] = STUDIO_MODULES.map(meta => {
    const installed = readInstalledRulePack(meta.id)
    const remote = lastRemoteManifest?.packs?.[meta.id]
    const activeRuleVersion = installed?.ruleVersion ?? meta.ruleVersion
    const updateAvailable = !!remote && remote.ruleVersion !== activeRuleVersion
    return {
      workroom: meta.id,
      label: meta.label,
      moduleVersion: meta.moduleVersion,
      builtinRuleVersion: meta.ruleVersion,
      activeRuleVersion,
      source: installed ? 'hot-updated' : 'builtin',
      summary: installed?.summary ?? '当前使用随安装包内置的默认规则',
      updatedAt: installed?.updatedAt,
      remoteRuleVersion: remote?.ruleVersion,
      remoteSummary: remote?.summary,
      updateAvailable,
    }
  })
  return { checkedAt: lastCheckedAt, items }
}

export async function checkRemoteRulePacks(
  manifestUrl = RULE_PACK_MANIFEST_URL,
  fetcher: typeof fetch = fetch,
): Promise<{ checkedAt: number; items: WorkroomRulePackStatus[] }> {
  const response = await fetcher(manifestUrl, {
    headers: { 'User-Agent': 'yuanchuang-etsy-rule-packs', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`规则包清单读取失败（HTTP ${response.status}）`)
  const raw = await response.json() as Record<string, unknown>
  if (!raw || typeof raw !== 'object' || raw.schema !== 1 || !raw.packs || typeof raw.packs !== 'object') {
    throw new Error('远端规则包清单格式无效')
  }
  const packs: Partial<Record<WorkroomId, RulePackPayload>> = {}
  for (const [key, value] of Object.entries(raw.packs as Record<string, unknown>)) {
    if (!isWorkroomId(key)) continue
    packs[key] = validateRulePack(value, key)
  }
  lastRemoteManifest = {
    schema: 1,
    updatedAt: safeLine(raw.updatedAt, 40) || new Date().toISOString(),
    packs,
  }
  lastCheckedAt = Date.now()
  return listRulePackStatuses()
}

export async function syncRemoteRulePacks(
  manifestUrl = RULE_PACK_MANIFEST_URL,
  fetcher: typeof fetch = fetch,
): Promise<{
  checkedAt: number
  items: WorkroomRulePackStatus[]
  updated: Array<{ workroom: WorkroomId; label: string; ruleVersion: string; summary: string }>
}> {
  const checked = await checkRemoteRulePacks(manifestUrl, fetcher)
  const updated: Array<{ workroom: WorkroomId; label: string; ruleVersion: string; summary: string }> = []
  for (const row of checked.items) {
    if (!row.updateAvailable) continue
    const remote = lastRemoteManifest?.packs?.[row.workroom]
    if (!remote) continue
    try {
      const applied = installRulePack(remote)
      updated.push({
        workroom: row.workroom,
        label: row.label,
        ruleVersion: applied.ruleVersion,
        summary: applied.summary,
      })
    } catch {
      // 单包校验失败时跳过，绝不影响其他工作台与既有内置规则
    }
  }
  return { ...listRulePackStatuses(), updated }
}

export async function applyRemoteRulePack(
  workroom: WorkroomId,
  options?: { manifestUrl?: string; fetcher?: typeof fetch; localPack?: unknown },
): Promise<{ checkedAt: number; items: WorkroomRulePackStatus[]; applied: RulePackPayload }> {
  if (options?.localPack) {
    const applied = installRulePack(validateRulePack(options.localPack, workroom))
    return { ...listRulePackStatuses(), applied }
  }
  if (!lastRemoteManifest) {
    await checkRemoteRulePacks(options?.manifestUrl, options?.fetcher)
  }
  const remote = lastRemoteManifest?.packs?.[workroom]
  if (!remote) {
    const meta = studioModuleMeta(workroom)
    throw new Error(`远端清单暂无「${meta.label}」独立规则包`)
  }
  const applied = installRulePack(remote)
  return { ...listRulePackStatuses(), applied }
}
