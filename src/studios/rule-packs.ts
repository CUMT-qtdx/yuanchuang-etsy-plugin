/**
 * 五工作台独立提示词规则包热更新管理（无需重装整包 EXE 或重启宿主）。
 * 规则包存放在 <imageDataRoot>/rule-packs/<workroom>.json，启动和生图前均做严格格式校验；
 * 若本地文件损坏或不兼容，自动安全回退到内置规则，绝不阻断正常出图。
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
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
  /** 可选 SHA-256 完整性校验值（64 位十六进制）；若 manifest 附带则强制校验。 */
  sha256?: string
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
let cachedRoot = ''
let lastRemoteManifest: RulePackManifest | undefined
let lastCheckedAt = 0

function rulePacksDir(): string {
  return join(imageDataRoot(), 'rule-packs')
}

function ensureCacheRoot(): void {
  const root = imageDataRoot()
  if (cachedRoot !== root) {
    cache.clear()
    cachedRoot = root
  }
}

function packFilePath(workroom: WorkroomId): string {
  return join(rulePacksDir(), `${workroom}.json`)
}

function safeLine(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return ''
  return input.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, maxLen)
}

/**
 * 从规则版本号中提取可单调比较的数字版本元组。
 * 兼容 `needle_felt_v2_0`、`hoop_rules_v3`、`2.4.0`、`v2`、`leather_rules_v2_1` 等格式。
 */
export function parseRuleVersionTuple(version: string): number[] | undefined {
  const trimmed = version.trim()
  if (trimmed === '') return undefined
  const match = /(?:^|[_.-])v?(\d+(?:[._]\d+)*)$/i.exec(trimmed)
  if (!match?.[1]) return undefined
  const parts = match[1].split(/[._]/).map(segment => Number.parseInt(segment, 10))
  if (parts.length === 0 || parts.some(n => !Number.isSafeInteger(n) || n < 0)) return undefined
  return parts
}

/** 单调比较两个规则版本号：a > b 返回 1，a < b 返回 -1，相等返回 0；无法解析时返回 undefined。 */
export function compareRuleVersions(a: string, b: string): number | undefined {
  const ta = parseRuleVersionTuple(a)
  const tb = parseRuleVersionTuple(b)
  if (!ta || !tb) return undefined
  const len = Math.max(ta.length, tb.length)
  for (let i = 0; i < len; i += 1) {
    const va = ta[i] ?? 0
    const vb = tb[i] ?? 0
    if (va > vb) return 1
    if (va < vb) return -1
  }
  return 0
}

function parseTimestamp(iso: string | undefined): number {
  if (!iso) return Number.NaN
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms : Number.NaN
}

/** 计算规则包语义内容的确定性 SHA-256（不含 sha256 字段本身，sceneAppendices 按键名排序）。 */
export function computeRulePackSha256(pack: Omit<RulePackPayload, 'sha256'>): string {
  const sortedScenes = pack.sceneAppendices
    ? Object.fromEntries(Object.entries(pack.sceneAppendices).sort(([a], [b]) => a.localeCompare(b)))
    : undefined
  const canonical = {
    schema: pack.schema,
    workroom: pack.workroom,
    ruleVersion: pack.ruleVersion,
    updatedAt: pack.updatedAt,
    summary: pack.summary,
    ...(pack.promptAppendix !== undefined ? { promptAppendix: pack.promptAppendix } : {}),
    ...(sortedScenes !== undefined ? { sceneAppendices: sortedScenes } : {}),
  }
  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex')
}

function verifySha256Hex(expectedHex: string, actualHex: string): boolean {
  const expected = Buffer.from(expectedHex.toLowerCase(), 'hex')
  const actual = Buffer.from(actualHex.toLowerCase(), 'hex')
  return expected.length === 32 && actual.length === 32 && timingSafeEqual(expected, actual)
}

/**
 * 判断候选规则包是否允许相对当前内置/已安装版本更新：
 * - 严格禁止低于内置版本或已安装版本的静默降级；
 * - 仅当候选版本严格大于 max(内置版本, 已安装版本)，
 *   或与已安装版本同版本（且不低于内置版本）但 updatedAt 严格更新时才允许更新。
 */
export function isRulePackUpgrade(
  workroom: WorkroomId,
  candidate: Pick<RulePackPayload, 'ruleVersion' | 'updatedAt'>,
  installed?: Pick<RulePackPayload, 'ruleVersion' | 'updatedAt'>,
): boolean {
  const builtinVersion = studioModuleMeta(workroom).ruleVersion
  const cmpBuiltin = compareRuleVersions(candidate.ruleVersion, builtinVersion)
  if (cmpBuiltin === undefined || cmpBuiltin < 0) return false

  if (installed !== undefined) {
    const cmpInstalledBuiltin = compareRuleVersions(installed.ruleVersion, builtinVersion)
    if (cmpInstalledBuiltin !== undefined && cmpInstalledBuiltin >= 0) {
      const cmpInstalled = compareRuleVersions(candidate.ruleVersion, installed.ruleVersion)
      if (cmpInstalled === undefined || cmpInstalled < 0) return false
      if (cmpInstalled > 0) return true
      const candTs = parseTimestamp(candidate.updatedAt)
      const instTs = parseTimestamp(installed.updatedAt)
      return Number.isFinite(candTs) && Number.isFinite(instTs) && candTs > instTs
    }
  }
  return cmpBuiltin > 0
}

export function validateRulePack(raw: unknown, expectedWorkroom?: WorkroomId, expectedSha256?: unknown): RulePackPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('规则包格式无效')
  const obj = raw as Record<string, unknown>
  if (obj.schema !== 1) throw new Error('不支持的规则包格式版本')
  if (!isWorkroomId(obj.workroom)) throw new Error('规则包缺少有效工作台标识')
  if (expectedWorkroom && obj.workroom !== expectedWorkroom) throw new Error('规则包与目标工作台不匹配')
  const ruleVersion = safeLine(obj.ruleVersion, 64)
  if (!/^[a-zA-Z0-9._-]{2,64}$/.test(ruleVersion) || parseRuleVersionTuple(ruleVersion) === undefined) {
    throw new Error('规则版本号格式无效')
  }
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
  const payload: Omit<RulePackPayload, 'sha256'> = {
    schema: 1,
    workroom: obj.workroom,
    ruleVersion,
    updatedAt,
    summary,
    ...(promptAppendix ? { promptAppendix } : {}),
    ...(sceneAppendices ? { sceneAppendices } : {}),
  }

  let declaredSha: string | undefined
  if (obj.sha256 !== undefined) {
    if (typeof obj.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(obj.sha256.trim())) {
      throw new Error('规则包 sha256 校验格式无效')
    }
    declaredSha = obj.sha256.trim().toLowerCase()
  }
  if (expectedSha256 !== undefined) {
    if (typeof expectedSha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(expectedSha256.trim())) {
      throw new Error('规则包清单 sha256 校验格式无效')
    }
    const normalizedExpected = expectedSha256.trim().toLowerCase()
    if (declaredSha !== undefined && declaredSha !== normalizedExpected) {
      throw new Error('规则包 sha256 校验值与清单不一致')
    }
    declaredSha = normalizedExpected
  }
  if (declaredSha !== undefined) {
    const actualSha = computeRulePackSha256(payload)
    if (!verifySha256Hex(declaredSha, actualSha)) {
      throw new Error('规则包 sha256 完整性校验失败')
    }
    return { ...payload, sha256: declaredSha }
  }
  return payload
}

/** 清理本地缓存中版本低于当前内置规则的过时热更包，返回被清理的工作台列表。 */
export function pruneStaleRulePacks(): WorkroomId[] {
  ensureCacheRoot()
  const pruned: WorkroomId[] = []
  for (const meta of STUDIO_MODULES) {
    const file = packFilePath(meta.id)
    if (!existsSync(file)) continue
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
      const valid = validateRulePack(parsed, meta.id)
      const cmp = compareRuleVersions(valid.ruleVersion, meta.ruleVersion)
      if (cmp === undefined || cmp < 0) {
        try { rmSync(file, { force: true }) } catch { /* 清理尽力而为 */ }
        cache.set(meta.id, null)
        pruned.push(meta.id)
      }
    } catch {
      // 损坏或校验失败的缓存文件同样清理，回退内置规则
      try { rmSync(file, { force: true }) } catch { /* 清理尽力而为 */ }
      cache.set(meta.id, null)
      pruned.push(meta.id)
    }
  }
  return pruned
}

export function readInstalledRulePack(workroom: WorkroomId): RulePackPayload | undefined {
  ensureCacheRoot()
  const builtinVersion = studioModuleMeta(workroom).ruleVersion
  if (cache.has(workroom)) {
    const cached = cache.get(workroom) ?? undefined
    if (cached !== undefined) {
      const cmp = compareRuleVersions(cached.ruleVersion, builtinVersion)
      if (cmp === undefined || cmp < 0) {
        try { if (existsSync(packFilePath(workroom))) rmSync(packFilePath(workroom), { force: true }) } catch { /* best effort */ }
        cache.set(workroom, null)
        return undefined
      }
    }
    return cached
  }
  const file = packFilePath(workroom)
  if (!existsSync(file)) {
    cache.set(workroom, null)
    return undefined
  }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
    const valid = validateRulePack(parsed, workroom)
    const cmp = compareRuleVersions(valid.ruleVersion, builtinVersion)
    if (cmp === undefined || cmp < 0) {
      // 本地热更缓存版本低于当前内置版本：自动忽略并清理过时热更包
      try { rmSync(file, { force: true }) } catch { /* best effort */ }
      cache.set(workroom, null)
      return undefined
    }
    cache.set(workroom, valid)
    return valid
  } catch {
    cache.set(workroom, null)
    return undefined
  }
}

export function installRulePack(pack: RulePackPayload): RulePackPayload {
  ensureCacheRoot()
  const valid = validateRulePack(pack)
  const builtinVersion = studioModuleMeta(valid.workroom).ruleVersion
  const installed = readInstalledRulePack(valid.workroom)
  const cmpBuiltin = compareRuleVersions(valid.ruleVersion, builtinVersion)
  if (cmpBuiltin === undefined || cmpBuiltin < 0) {
    throw new Error(`拒绝降级规则包：目标版本 ${valid.ruleVersion} 低于内置版本 ${builtinVersion}`)
  }
  if (installed !== undefined) {
    const cmpInstalled = compareRuleVersions(valid.ruleVersion, installed.ruleVersion)
    if (cmpInstalled === undefined || cmpInstalled < 0) {
      throw new Error(`拒绝降级规则包：目标版本 ${valid.ruleVersion} 低于已安装版本 ${installed.ruleVersion}`)
    }
    if (cmpInstalled === 0) {
      const candTs = parseTimestamp(valid.updatedAt)
      const instTs = parseTimestamp(installed.updatedAt)
      if (!Number.isFinite(candTs) || !Number.isFinite(instTs) || candTs <= instTs) {
        throw new Error(`规则包版本 ${valid.ruleVersion} 未更新，已跳过安装`)
      }
    }
  } else if (cmpBuiltin === 0) {
    throw new Error(`规则包版本 ${valid.ruleVersion} 不高于当前内置版本 ${builtinVersion}`)
  }

  const dir = rulePacksDir()
  mkdirSync(dir, { recursive: true })
  const target = packFilePath(valid.workroom)
  const temp = `${target}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  try {
    writeFileSync(temp, JSON.stringify(valid, null, 2), 'utf8')
    renameSync(temp, target)
  } catch (error) {
    try { if (existsSync(temp)) rmSync(temp, { force: true }) } catch { /* best effort */ }
    throw error
  }
  cache.set(valid.workroom, valid)
  return valid
}

export function resetRulePack(workroom: WorkroomId): void {
  ensureCacheRoot()
  const file = packFilePath(workroom)
  if (existsSync(file)) rmSync(file, { force: true })
  cache.set(workroom, null)
}

export function clearRulePackCache(): void {
  cache.clear()
  cachedRoot = ''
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
    const updateAvailable = !!remote && isRulePackUpgrade(meta.id, remote, installed)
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
  let parsedUrl: URL
  try {
    parsedUrl = new URL(manifestUrl)
  } catch {
    throw new Error('规则包清单地址格式无效')
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('规则包清单仅支持 http/https 协议')
  }
  const response = await fetcher(manifestUrl, {
    headers: { 'User-Agent': 'yuanchuang-etsy-rule-packs', Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new Error(`规则包清单读取失败（HTTP ${response.status}）`)
  const raw = await response.json() as Record<string, unknown>
  if (!raw || typeof raw !== 'object' || raw.schema !== 1 || !raw.packs || typeof raw.packs !== 'object') {
    throw new Error('远端规则包清单格式无效')
  }
  const checksums = raw.checksums && typeof raw.checksums === 'object' && !Array.isArray(raw.checksums)
    ? raw.checksums as Record<string, unknown>
    : undefined
  const packs: Partial<Record<WorkroomId, RulePackPayload>> = {}
  for (const [key, value] of Object.entries(raw.packs as Record<string, unknown>)) {
    if (!isWorkroomId(key)) continue
    packs[key] = validateRulePack(value, key, checksums?.[key])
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
  pruneStaleRulePacks()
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
      // 单包校验或版本比较失败时跳过，绝不影响其他工作台与既有内置规则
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
