/**
 * 工业级结果图下载器与短期原图链接保险箱：
 * 1. 解决国内直连 Cloudflare / 海外图床（如 d.tokenfree.dev）晚高峰的三大痛点：
 *    - 摆脱 Node undici 默认写死的 10s connectTimeout（改为 20~25s 建连超时）；
 *    - 用「流式活跃无数据超时（25s）」取代「固定 60s 一刀切」，慢速但持续传输的大图不再被误杀；
 *    - 支持 HTTP Range (206) 断点续传与 DNS 多 IP 轮换，半路断流不丢已收字节；
 *    - 自动识别环境变量代理与 Windows 系统代理（Clash / v2rayN 等），直连受阻时自动切代理隧道兜底；
 *      未开代理的普通客户电脑静默跳过代理，纯走多 IP + 流式保活 + 断点续传，无需任何配置。
 * 2. 短期内存保险箱仅存宿主内存中，签名参数与密钥绝不落盘、绝不透传给浏览器。
 */

import { execFile } from 'node:child_process'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** 记录模块加载时的原生 fetch 引用，用于识别测试环境是否 mock 了 globalThis.fetch。 */
const NATIVE_FETCH = globalThis.fetch

/** 当前运行环境是否使用测试注入的 mock fetch。 */
export function isUsingMockedFetch(): boolean {
  return globalThis.fetch !== NATIVE_FETCH
}

/** 单张结果图允许下载的最大字节数（64 MiB，覆盖 4K 无损 PNG 且防异常响应撑爆内存）。 */
const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024

/** 允许自动跟随的重定向最大跳数。 */
const MAX_REDIRECTS = 5

/** 模拟常规浏览器的请求头，避免部分 CDN/WAF 对裸 Node/undici 客户端限速或拦截。 */
const DOWNLOAD_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** 解析出的本地 HTTP(S) 代理信息。 */
export interface ProxyEndpoint {
  host: string
  port: number
  auth?: string
  source: 'env' | 'windows-system' | 'override'
}

/** 单次下载尝试的诊断回调载荷（绝不含签名 query 或 API Key）。 */
export interface DownloadAttemptDiagnostic {
  url: string
  host: string
  status?: number
  errorCode?: string
  message: string
  bodyExcerpt?: string
  durationMs: number
  hadAuth: boolean
  usedProxy: boolean
  receivedBytes: number
  totalBytes?: number
}

/** 下载器输入选项。 */
export interface ResultDownloadOptions {
  apiUrl: string
  apiKey: string
  signal?: AbortSignal
  totalTimeoutMs?: number
  connectTimeoutMs?: number
  idleTimeoutMs?: number
  maxAttemptMs?: number
  /** 测试注入用：显式指定代理地址或传 null 禁用系统代理探测。 */
  proxyOverride?: string | null
  /** 仅允许 HTTPS（Gemini 原生通道沿用既有约束）。 */
  requireHttps?: boolean
  onAttemptFailure?: (info: DownloadAttemptDiagnostic) => void
}

/** 下载成功结果。 */
export interface ResultDownloadSuccess {
  buffer: Buffer
  contentType?: string
  finalUrl: string
  usedProxy: boolean
  resumed: boolean
  attempts: number
}

/** 结构化下载失败异常（由 engine.ts 转换为对外 ImageGenError）。 */
export class ResultDownloadError extends Error {
  readonly host: string
  readonly stage: 'connect' | 'headers' | 'body' | 'http' | 'invalid'
  readonly httpStatus?: number
  readonly errorCode?: string
  readonly receivedBytes: number
  readonly totalBytes?: number
  readonly recoverable: boolean

  constructor(
    message: string,
    info: {
      host: string
      stage: 'connect' | 'headers' | 'body' | 'http' | 'invalid'
      httpStatus?: number
      errorCode?: string
      receivedBytes?: number
      totalBytes?: number
      recoverable: boolean
    },
  ) {
    super(message)
    this.name = 'ResultDownloadError'
    this.host = info.host
    this.stage = info.stage
    this.httpStatus = info.httpStatus
    this.errorCode = info.errorCode
    this.receivedBytes = info.receivedBytes ?? 0
    this.totalBytes = info.totalBytes
    this.recoverable = info.recoverable
  }
}

/** 去除 query/hash 的脱敏展示地址。 */
export function sanitizeDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    return rawUrl.split(/[?#]/, 1)[0] ?? rawUrl
  }
}

/** 判断结果链接是否自带对象存储签名参数。 */
export function isPresignedResultUrl(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  const params = new Set(Array.from(url.searchParams.keys(), key => key.toLowerCase()))
  if (params.has('x-goog-signature') || params.has('x-goog-credential')) return true
  if (params.has('x-amz-signature') || params.has('x-amz-credential') || params.has('x-amz-security-token')) return true
  if (params.has('q-signature') || params.has('ossaccesskeyid') || params.has('x-oss-signature')) return true
  if (params.has('sig') && (params.has('se') || params.has('sp') || params.has('sv'))) return true
  return params.has('signature') && (
    params.has('expires') || params.has('googleaccessid') || params.has('awsaccesskeyid') || params.has('key-pair-id')
  )
}

/** 判断目标链接与渠道 API 是否同源。 */
export function isSameOriginUrl(value: string, apiUrl: string): boolean {
  try {
    return new URL(value).origin === new URL(apiUrl).origin
  } catch {
    return false
  }
}

/** 判断是否属于本机回环地址（永不走外部代理）。 */
function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
  return lower === 'localhost'
    || lower.endsWith('.localhost')
    || lower === '127.0.0.1'
    || lower.startsWith('127.')
    || lower === '::1'
    || lower.endsWith('.local')
}

function parseIpv4Octets(ip: string): [number, number, number, number] | undefined {
  const parts = ip.split('.')
  if (parts.length !== 4) return undefined
  const nums = parts.map(p => (/^\d+$/.test(p) ? Number(p) : Number.NaN))
  if (nums.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return undefined
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!]
}

function isPrivateOrLoopbackIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip)
  if (!octets) return false
  const [a, b, c] = octets
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  if (a === 192 && b === 168) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  if (a >= 224) return true
  return false
}

function expandIpv6(raw: string): number[] | undefined {
  let ip = raw.toLowerCase().replace(/^\[|\]$/g, '')
  const zoneIdx = ip.indexOf('%')
  if (zoneIdx >= 0) ip = ip.slice(0, zoneIdx)
  const lastColon = ip.lastIndexOf(':')
  if (lastColon >= 0 && ip.slice(lastColon + 1).includes('.')) {
    const v4 = parseIpv4Octets(ip.slice(lastColon + 1))
    if (!v4) return undefined
    const hi = ((v4[0] << 8) | v4[1]).toString(16)
    const lo = ((v4[2] << 8) | v4[3]).toString(16)
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`
  }
  const halves = ip.split('::')
  if (halves.length > 2) return undefined
  const parseGroup = (part: string): number[] | undefined => {
    if (part === '') return []
    const items = part.split(':')
    const out: number[] = []
    for (const item of items) {
      if (!/^[0-9a-f]{1,4}$/.test(item)) return undefined
      out.push(Number.parseInt(item, 16))
    }
    return out
  }
  const left = parseGroup(halves[0]!)
  if (!left) return undefined
  if (halves.length === 1) return left.length === 8 ? left : undefined
  const right = parseGroup(halves[1]!)
  if (!right) return undefined
  const missing = 8 - (left.length + right.length)
  if (missing < 1) return undefined
  return [...left, ...new Array<number>(missing).fill(0), ...right]
}

/** 判断 IP（支持 IPv4、IPv6、IPv4-mapped IPv6 与 NAT64）是否属于回环、链路本地或私网地址。 */
export function isPrivateOrLoopbackIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '')
  const zoneStripped = ip.includes('%') ? ip.slice(0, ip.indexOf('%')) : ip
  const kind = net.isIP(zoneStripped)
  if (kind === 4) return isPrivateOrLoopbackIpv4(zoneStripped)
  if (kind === 6) {
    const g = expandIpv6(ip)
    if (!g) return true
    const headZero = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0
    if (headZero && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true
    if (headZero && (g[5] === 0xffff || g[5] === 0)) {
      const embedded = `${g[6]! >> 8}.${g[6]! & 0xff}.${g[7]! >> 8}.${g[7]! & 0xff}`
      return isPrivateOrLoopbackIpv4(embedded)
    }
    if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
      const embedded = `${g[6]! >> 8}.${g[6]! & 0xff}.${g[7]! >> 8}.${g[7]! & 0xff}`
      return isPrivateOrLoopbackIpv4(embedded)
    }
    if ((g[0]! & 0xfe00) === 0xfc00) return true
    if ((g[0]! & 0xffc0) === 0xfe80) return true
    if ((g[0]! & 0xffc0) === 0xfec0) return true
    if ((g[0]! & 0xff00) === 0xff00) return true
    if (g[0] === 0x0100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true
    if (g[0] === 0x2001 && g[1] === 0x0db8) return true
    return false
  }
  return false
}

/** 判断主机名本身是否指向回环、本地域或私网/元数据地址。 */
function isPrivateOrLoopbackHostname(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
  if (!clean) return true
  if (isPrivateOrLoopbackIp(clean)) return true
  return clean === 'localhost'
    || clean.endsWith('.localhost')
    || clean.endsWith('.local')
    || clean.endsWith('.internal')
}

function isHostLocalOrPrivate(hostname: string, resolved: Array<{ address: string; family: 4 | 6 }>): boolean {
  if (isPrivateOrLoopbackHostname(hostname)) return true
  return resolved.some(row => isPrivateOrLoopbackIp(row.address))
}

/** 判断域名是否命中 NO_PROXY / Windows ProxyOverride 规则。 */
function matchesBypassList(hostname: string, rawList: string): boolean {
  const host = hostname.toLowerCase()
  const entries = rawList.split(/[;,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean)
  for (const rule of entries) {
    if (rule === '*') return true
    if (rule === '<local>') {
      if (!host.includes('.') || isLoopbackHost(host)) return true
      continue
    }
    const clean = rule.replace(/:\d+$/, '')
    if (clean.startsWith('*.')) {
      const suffix = clean.slice(1)
      if (host.endsWith(suffix) || host === suffix.slice(1)) return true
    } else if (clean.startsWith('.')) {
      if (host.endsWith(clean) || host === clean.slice(1)) return true
    } else if (clean.includes('*')) {
      const pattern = new RegExp(`^${clean.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i')
      if (pattern.test(host)) return true
    } else if (host === clean || host.endsWith(`.${clean}`)) {
      return true
    }
  }
  return false
}

/** 将 `http://host:port` 或 `host:port` 解析为 ProxyEndpoint；仅接受 http/https 代理。 */
export function parseProxyUrl(raw: string, source: ProxyEndpoint['source']): ProxyEndpoint | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (/^socks/i.test(trimmed)) return undefined
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
  try {
    const parsed = new URL(normalized)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    const port = parsed.port ? Number(parsed.port) : (parsed.protocol === 'https:' ? 443 : 80)
    if (!parsed.hostname || !Number.isInteger(port) || port < 1 || port > 65535) return undefined
    const auth = parsed.username
      ? `${decodeURIComponent(parsed.username)}:${decodeURIComponent(parsed.password)}`
      : undefined
    return { host: parsed.hostname, port, ...(auth ? { auth } : {}), source }
  } catch {
    return undefined
  }
}

interface WindowsProxyCache {
  checkedAt: number
  enabled: boolean
  server: string
  override: string
}
let windowsProxyCache: WindowsProxyCache | undefined

/** 读取 Windows 当前用户系统代理设置（缓存 15 秒，只读查询注册表，不阻塞事件循环）。 */
async function readWindowsSystemProxy(): Promise<WindowsProxyCache> {
  const now = Date.now()
  if (windowsProxyCache && now - windowsProxyCache.checkedAt < 15_000) {
    return windowsProxyCache
  }
  if (process.platform !== 'win32') {
    windowsProxyCache = { checkedAt: now, enabled: false, server: '', override: '' }
    return windowsProxyCache
  }
  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { timeout: 1500, windowsHide: true },
    )
    const enableMatch = /ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i.exec(stdout)
    const serverMatch = /ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(stdout)
    const overrideMatch = /ProxyOverride\s+REG_SZ\s+([^\r\n]+)/i.exec(stdout)
    const enabled = enableMatch !== null && Number.parseInt(enableMatch[1]!, 16) === 1
    windowsProxyCache = {
      checkedAt: now,
      enabled,
      server: serverMatch?.[1]?.trim() ?? '',
      override: overrideMatch?.[1]?.trim() ?? '',
    }
    return windowsProxyCache
  } catch {
    windowsProxyCache = { checkedAt: now, enabled: false, server: '', override: '' }
    return windowsProxyCache
  }
}

/** 从 Windows `ProxyServer` 字符串中按目标协议选出合适的 HTTP 代理地址。 */
export function selectWindowsProxyServer(raw: string, targetProtocol: 'http:' | 'https:'): ProxyEndpoint | undefined {
  const trimmed = raw.trim()
  if (!trimmed) return undefined
  if (!trimmed.includes('=')) {
    return parseProxyUrl(trimmed, 'windows-system')
  }
  const map = new Map<string, string>()
  for (const part of trimmed.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    map.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).trim())
  }
  const preferred = targetProtocol === 'https:'
    ? (map.get('https') ?? map.get('http'))
    : (map.get('http') ?? map.get('https'))
  return preferred ? parseProxyUrl(preferred, 'windows-system') : undefined
}

/** 探测针对指定目标链接可用的本地代理（环境变量优先，其次 Windows 系统代理）。 */
export async function detectProxyForUrl(targetUrl: URL, proxyOverride?: string | null): Promise<ProxyEndpoint | undefined> {
  if (proxyOverride === null) return undefined
  if (typeof proxyOverride === 'string') return parseProxyUrl(proxyOverride, 'override')
  if (isLoopbackHost(targetUrl.hostname)) return undefined
  const proto = targetUrl.protocol === 'http:' ? 'http:' : 'https:'
  const noProxy = process.env.NO_PROXY ?? process.env.no_proxy ?? ''
  if (noProxy && matchesBypassList(targetUrl.hostname, noProxy)) return undefined
  const envProxy = proto === 'https:'
    ? (process.env.HTTPS_PROXY ?? process.env.https_proxy ?? process.env.ALL_PROXY ?? process.env.all_proxy ?? '')
    : (process.env.HTTP_PROXY ?? process.env.http_proxy ?? process.env.ALL_PROXY ?? process.env.all_proxy ?? '')
  const fromEnv = parseProxyUrl(envProxy, 'env')
  if (fromEnv) return fromEnv
  const win = await readWindowsSystemProxy()
  if (!win.enabled || !win.server) return undefined
  if (win.override && matchesBypassList(targetUrl.hostname, win.override)) return undefined
  return selectWindowsProxyServer(win.server, proto)
}

/** 解析目标域名的全部可用 IP（IPv4 优先，支持多 IP 轮换绕开抽风边缘节点）。 */
async function resolveAddresses(hostname: string): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const ipKind = net.isIP(hostname)
  if (ipKind === 4 || ipKind === 6) return [{ address: hostname, family: ipKind }]
  try {
    const records = await dns.promises.lookup(hostname, { all: true, verbatim: false })
    const seen = new Set<string>()
    const v4: Array<{ address: string; family: 4 | 6 }> = []
    const v6: Array<{ address: string; family: 4 | 6 }> = []
    for (const row of records) {
      if (!row.address || seen.has(row.address)) continue
      seen.add(row.address)
      if (row.family === 4) v4.push({ address: row.address, family: 4 })
      else if (row.family === 6) v6.push({ address: row.address, family: 6 })
    }
    return [...v4, ...v6]
  } catch {
    return []
  }
}

interface SingleAttemptState {
  partialChunks: Buffer[]
  receivedBytes: number
  expectedTotalBytes?: number
  acceptsRanges: boolean
  etag?: string
  contentType?: string
  finalUrl: string
  resumed: boolean
  usedProxy: boolean
}

interface SingleAttemptError extends Error {
  stage: 'connect' | 'headers' | 'body' | 'http' | 'invalid'
  httpStatus?: number
  errorCode?: string
  bodyExcerpt?: string
  receivedBytes: number
  totalBytes?: number
  host: string
  hadAuth: boolean
}

function makeAttemptError(
  message: string,
  info: Omit<SingleAttemptError, 'name' | 'message'>,
): SingleAttemptError {
  const err = new Error(message) as SingleAttemptError
  err.name = 'SingleAttemptError'
  Object.assign(err, info)
  return err
}

/** 解析 HTTP Content-Range 头（例如 `bytes 1024-2047/4096`）。 */
function parseContentRange(header: string | undefined): { start: number; end: number; total?: number } | undefined {
  if (!header) return undefined
  const m = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim())
  if (!m) return undefined
  const start = Number(m[1])
  const end = Number(m[2])
  const total = m[3] === '*' ? undefined : Number(m[3])
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return undefined
  return { start, end, ...(total !== undefined && Number.isFinite(total) ? { total } : {}) }
}

/** 通过本地 HTTP 代理建立 HTTPS CONNECT 隧道。 */
function openProxyTlsSocket(
  proxy: ProxyEndpoint,
  targetHost: string,
  targetPort: number,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const headers: Record<string, string> = {
      host: `${targetHost}:${targetPort}`,
      'proxy-connection': 'Keep-Alive',
    }
    if (proxy.auth) {
      headers['proxy-authorization'] = `Basic ${Buffer.from(proxy.auth, 'utf8').toString('base64')}`
    }
    const connectReq = http.request({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers,
    })
    const onAbort = () => {
      connectReq.destroy()
      finish(() => reject(new DOMException('The operation was aborted.', 'AbortError')))
    }
    if (signal?.aborted) {
      onAbort()
      return
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => {
      connectReq.destroy()
      const err = new Error(`代理隧道建连超时（${proxy.host}:${proxy.port}）`) as Error & { code?: string }
      err.code = 'PROXY_CONNECT_TIMEOUT'
      finish(() => reject(err))
    }, timeoutMs)
    timer.unref?.()

    let connected = false
    connectReq.on('connect', (res, socket, head) => {
      connected = true
      if (res.statusCode !== 200) {
        socket.destroy()
        const err = new Error(`本地代理拒绝 CONNECT（HTTP ${res.statusCode ?? 0}）`) as Error & { code?: string }
        err.code = 'PROXY_CONNECT_REJECTED'
        finish(() => reject(err))
        return
      }
      if (head && head.length > 0) socket.unshift(head)
      const tlsSock = tls.connect({
        socket,
        servername: net.isIP(targetHost) ? undefined : targetHost,
      })
      const onSecure = () => {
        tlsSock.removeListener('error', onTlsErr)
        tlsSock.removeListener('close', onTlsClose)
        finish(() => resolve(tlsSock))
      }
      const onTlsErr = (err: Error) => {
        tlsSock.removeListener('secureConnect', onSecure)
        tlsSock.removeListener('close', onTlsClose)
        tlsSock.destroy()
        finish(() => reject(err))
      }
      const onTlsClose = () => {
        tlsSock.removeListener('secureConnect', onSecure)
        tlsSock.removeListener('error', onTlsErr)
        const err = new Error('代理 TLS 握手提前断开') as Error & { code?: string }
        err.code = 'ECONNRESET'
        finish(() => reject(err))
      }
      tlsSock.once('secureConnect', onSecure)
      tlsSock.once('error', onTlsErr)
      tlsSock.once('close', onTlsClose)
    })
    connectReq.on('error', err => {
      finish(() => reject(err))
    })
    connectReq.on('close', () => {
      if (!settled && !connected) {
        const err = new Error('代理 CONNECT 隧道提前关闭') as Error & { code?: string }
        err.code = 'ECONNRESET'
        finish(() => reject(err))
      }
    })
    connectReq.end()
  })
}

/** 执行一次支持重定向、流式活跃保活、指定 IP 与 Range 断点续传的下载尝试。 */
async function executeDownloadAttempt(
  rawUrl: string,
  state: SingleAttemptState,
  options: {
    apiUrl: string
    apiKey: string
    requireHttps?: boolean
    address?: { address: string; family: 4 | 6 }
    proxy?: ProxyEndpoint
    preferProxy: boolean
    ipIndex: number
    allowPrivateRedirects: boolean
    resolveHost: (hostname: string) => Promise<Array<{ address: string; family: 4 | 6 }>>
    detectProxy: (url: URL) => Promise<ProxyEndpoint | undefined>
    closeConnection?: boolean
    connectTimeoutMs: number
    idleTimeoutMs: number
    maxAttemptMs: number
    signal?: AbortSignal
  },
  redirectsLeft = MAX_REDIRECTS,
): Promise<Buffer> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw makeAttemptError('无效图片下载地址', {
      stage: 'invalid',
      host: '',
      hadAuth: false,
      receivedBytes: state.receivedBytes,
      totalBytes: state.expectedTotalBytes,
    })
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw makeAttemptError('图片下载地址协议不受支持', {
      stage: 'invalid',
      host: parsed.hostname,
      hadAuth: false,
      receivedBytes: state.receivedBytes,
      totalBytes: state.expectedTotalBytes,
    })
  }
  if (options.requireHttps && parsed.protocol !== 'https:') {
    throw makeAttemptError('图片下载地址需要使用 HTTPS', {
      stage: 'invalid',
      host: parsed.hostname,
      hadAuth: false,
      receivedBytes: state.receivedBytes,
      totalBytes: state.expectedTotalBytes,
    })
  }

  const forwardKey = options.apiKey !== ''
    && !isPresignedResultUrl(rawUrl)
    && isSameOriginUrl(rawUrl, options.apiUrl)

  const canResume = state.receivedBytes > 0 && state.acceptsRanges && state.finalUrl === rawUrl
  const headers: Record<string, string> = {
    accept: 'image/*,*/*;q=0.8',
    'user-agent': DOWNLOAD_USER_AGENT,
    ...(options.closeConnection ? { connection: 'close' } : {}),
    ...(forwardKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
    ...(canResume ? { range: `bytes=${state.receivedBytes}-` } : {}),
    ...(canResume && state.etag ? { 'if-range': state.etag } : {}),
  }

  const isHttps = parsed.protocol === 'https:'
  const targetPort = parsed.port ? Number(parsed.port) : (isHttps ? 443 : 80)

  // HTTPS 通过系统代理时先建立 CONNECT + TLS 隧道
  let proxyTlsSocket: tls.TLSSocket | undefined
  if (options.proxy && isHttps) {
    try {
      proxyTlsSocket = await openProxyTlsSocket(
        options.proxy,
        parsed.hostname,
        targetPort,
        options.connectTimeoutMs,
        options.signal,
      )
    } catch (error) {
      if (options.signal?.aborted) throw error
      const code = (error as { code?: string })?.code
      throw makeAttemptError(
        error instanceof Error ? error.message : String(error),
        {
          stage: 'connect',
          errorCode: code ?? 'PROXY_CONNECT_FAILED',
          host: parsed.hostname,
          hadAuth: forwardKey,
          receivedBytes: state.receivedBytes,
          totalBytes: state.expectedTotalBytes,
        },
      )
    }
  }

  const outcome = await new Promise<{ redirect?: string; buffer?: Buffer }>((resolve, reject) => {
    let settled = false
    let gotHeaders = false
    let req: http.ClientRequest | undefined
    let activeRes: http.IncomingMessage | undefined

    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(connectTimer)
      clearTimeout(idleTimer)
      clearTimeout(hardTimer)
      options.signal?.removeEventListener('abort', onAbort)
      fn()
    }

    const destroyAll = () => {
      try { req?.destroy() } catch { /* ignore */ }
      try { activeRes?.destroy() } catch { /* ignore */ }
      try { proxyTlsSocket?.destroy() } catch { /* ignore */ }
    }

    const onAbort = () => {
      destroyAll()
      finish(() => reject(options.signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError')))
    }
    if (options.signal?.aborted) {
      onAbort()
      return
    }
    options.signal?.addEventListener('abort', onAbort, { once: true })

    // 1) 建连与首包响应头超时
    const connectTimer = setTimeout(() => {
      destroyAll()
      finish(() => reject(makeAttemptError('connect/headers timed out', {
        stage: gotHeaders ? 'body' : 'connect',
        errorCode: 'ETIMEDOUT',
        host: parsed.hostname,
        hadAuth: forwardKey,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })))
    }, options.connectTimeoutMs)
    connectTimer.unref?.()

    // 2) 流式无数据卡死超时（每次收到数据块都会重置）
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    const armIdleTimer = () => {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        destroyAll()
        finish(() => reject(makeAttemptError('image stream stalled', {
          stage: 'body',
          errorCode: 'BODY_IDLE_TIMEOUT',
          host: parsed.hostname,
          hadAuth: forwardKey,
          receivedBytes: state.receivedBytes,
          totalBytes: state.expectedTotalBytes,
        })))
      }, options.idleTimeoutMs)
      idleTimer.unref?.()
    }

    // 3) 单次尝试兜底墙钟上限
    const hardTimer = setTimeout(() => {
      destroyAll()
      finish(() => reject(makeAttemptError('download attempt exceeded max duration', {
        stage: gotHeaders ? 'body' : 'connect',
        errorCode: 'ATTEMPT_TIMEOUT',
        host: parsed.hostname,
        hadAuth: forwardKey,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })))
    }, options.maxAttemptMs)
    hardTimer.unref?.()

    const onResponse = (res: http.IncomingMessage) => {
      activeRes = res
      gotHeaders = true
      clearTimeout(connectTimer)
      const status = res.statusCode ?? 0

      // 跟随重定向（捕获非法 Location 避免崩进程，并在跳转前显式释放旧 HTTPS 代理套接字）
      if ([301, 302, 303, 307, 308].includes(status) && typeof res.headers.location === 'string') {
        if (redirectsLeft <= 0) {
          destroyAll()
          finish(() => reject(makeAttemptError('图片下载地址重定向次数过多', {
            stage: 'invalid',
            httpStatus: status,
            errorCode: 'ERR_TOO_MANY_REDIRECTS',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
          return
        }
        const rawLocation = res.headers.location.trim()
        let nextUrl: string
        try {
          if (!rawLocation) throw new TypeError('Empty redirect location')
          nextUrl = new URL(rawLocation, parsed).toString()
        } catch {
          destroyAll()
          finish(() => reject(makeAttemptError('图片下载重定向 Location 头格式无效', {
            stage: 'invalid',
            httpStatus: status,
            errorCode: 'ERR_INVALID_REDIRECT_URL',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
          return
        }
        finish(() => {
          res.on('error', () => {})
          if (proxyTlsSocket) {
            proxyTlsSocket.on('error', () => {})
            try { res.destroy() } catch { /* ignore */ }
            try { req?.destroy() } catch { /* ignore */ }
            try { proxyTlsSocket.destroy() } catch { /* ignore */ }
          } else {
            res.resume()
          }
          resolve({ redirect: nextUrl })
        })
        return
      }

      if (status !== 200 && status !== 206) {
        const errChunks: Buffer[] = []
        let errLen = 0
        armIdleTimer()
        res.on('data', (chunk: Buffer) => {
          armIdleTimer()
          if (errLen < 2048) {
            errChunks.push(chunk)
            errLen += chunk.length
          }
        })
        res.on('end', () => {
          const excerpt = Buffer.concat(errChunks).toString('utf8').slice(0, 1000)
          finish(() => reject(makeAttemptError(`HTTP ${status}`, {
            stage: 'http',
            httpStatus: status,
            bodyExcerpt: excerpt,
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
        })
        res.on('error', err => {
          finish(() => reject(makeAttemptError(err.message, {
            stage: 'http',
            httpStatus: status,
            errorCode: (err as NodeJS.ErrnoException).code,
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
        })
        return
      }

      // 处理 Range 续传响应头或普通 200 响应头
      const acceptRangesHeader = String(res.headers['accept-ranges'] ?? '').toLowerCase()
      const contentRange = parseContentRange(typeof res.headers['content-range'] === 'string' ? res.headers['content-range'] : undefined)
      const contentLength = typeof res.headers['content-length'] === 'string' ? Number(res.headers['content-length']) : Number.NaN
      const etag = typeof res.headers.etag === 'string' ? res.headers.etag : undefined
      const contentType = typeof res.headers['content-type'] === 'string' ? res.headers['content-type'] : undefined

      if (status === 206 && contentRange && contentRange.start === state.receivedBytes) {
        state.resumed = true
        state.acceptsRanges = true
        if (contentRange.total !== undefined) state.expectedTotalBytes = contentRange.total
      } else {
        // 服务端返回 200（不支持 Range 或资源已更新）或起始偏移不匹配时，从头安全重建缓冲
        state.partialChunks = []
        state.receivedBytes = 0
        state.finalUrl = rawUrl
        state.acceptsRanges = acceptRangesHeader.includes('bytes')
        state.expectedTotalBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : undefined
      }
      if (etag) state.etag = etag
      if (contentType) state.contentType = contentType

      const declaredTotal = state.expectedTotalBytes
      if (declaredTotal !== undefined && declaredTotal > MAX_DOWNLOAD_BYTES) {
        destroyAll()
        finish(() => reject(makeAttemptError(`图片体积超出上限（${Math.round(declaredTotal / 1024 / 1024)}MB）`, {
          stage: 'invalid',
          host: parsed.hostname,
          hadAuth: forwardKey,
          receivedBytes: state.receivedBytes,
          totalBytes: declaredTotal,
        })))
        return
      }

      armIdleTimer()
      res.on('data', (chunk: Buffer) => {
        armIdleTimer()
        state.partialChunks.push(chunk)
        state.receivedBytes += chunk.length
        if (state.receivedBytes > MAX_DOWNLOAD_BYTES) {
          destroyAll()
          finish(() => reject(makeAttemptError('图片体积超出 64MB 上限', {
            stage: 'invalid',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
        }
      })
      res.on('end', () => {
        if (!res.complete) {
          finish(() => reject(makeAttemptError('response stream ended prematurely', {
            stage: 'body',
            errorCode: 'ERR_STREAM_PREMATURE_CLOSE',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
          return
        }
        if (state.expectedTotalBytes !== undefined && state.receivedBytes < state.expectedTotalBytes) {
          finish(() => reject(makeAttemptError('downloaded bytes shorter than content-length', {
            stage: 'body',
            errorCode: 'BODY_TRUNCATED',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
          return
        }
        finish(() => resolve({ buffer: Buffer.concat(state.partialChunks) }))
      })
      res.on('error', err => {
        finish(() => reject(makeAttemptError(err.message, {
          stage: 'body',
          errorCode: (err as NodeJS.ErrnoException).code,
          host: parsed.hostname,
          hadAuth: forwardKey,
          receivedBytes: state.receivedBytes,
          totalBytes: state.expectedTotalBytes,
        })))
      })
      res.on('close', () => {
        if (!settled && !res.complete) {
          finish(() => reject(makeAttemptError('response stream closed before end', {
            stage: 'body',
            errorCode: 'ERR_STREAM_PREMATURE_CLOSE',
            host: parsed.hostname,
            hadAuth: forwardKey,
            receivedBytes: state.receivedBytes,
            totalBytes: state.expectedTotalBytes,
          })))
        }
      })
    }

    if (options.proxy && !isHttps) {
      const proxyHeaders: Record<string, string> = {
        ...headers,
        host: parsed.host,
        'proxy-connection': 'close',
        ...(options.proxy.auth
          ? { 'proxy-authorization': `Basic ${Buffer.from(options.proxy.auth, 'utf8').toString('base64')}` }
          : {}),
      }
      req = http.request({
        host: options.proxy.host,
        port: options.proxy.port,
        method: 'GET',
        path: parsed.toString(),
        headers: proxyHeaders,
      }, onResponse)
    } else if (proxyTlsSocket) {
      req = https.request({
        hostname: parsed.hostname,
        port: targetPort,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers,
        agent: false,
        createConnection: () => proxyTlsSocket!,
      }, onResponse)
    } else {
      const transport = isHttps ? https : http
      const lookup = options.address
        ? ((
            _host: string,
            opts: { all?: boolean } | ((err: NodeJS.ErrnoException | null, addr: unknown, fam?: number) => void),
            cb?: (err: NodeJS.ErrnoException | null, addr: unknown, fam?: number) => void,
          ) => {
            const callback = typeof opts === 'function' ? opts : cb!
            const wantAll = typeof opts === 'object' && opts !== null && opts.all === true
            if (wantAll) {
              callback(null, [{ address: options.address!.address, family: options.address!.family }])
            } else {
              callback(null, options.address!.address, options.address!.family)
            }
          })
        : undefined
      req = transport.request({
        hostname: parsed.hostname,
        port: targetPort,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers,
        agent: false,
        ...(isHttps && !net.isIP(parsed.hostname) ? { servername: parsed.hostname } : {}),
        ...(lookup ? { lookup: lookup as never } : {}),
      }, onResponse)
    }

    req.on('error', err => {
      finish(() => reject(makeAttemptError(err.message, {
        stage: gotHeaders ? 'body' : 'connect',
        errorCode: (err as NodeJS.ErrnoException).code,
        host: parsed.hostname,
        hadAuth: forwardKey,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })))
    })
    req.on('close', () => {
      if (!settled && !gotHeaders) {
        finish(() => reject(makeAttemptError('connection closed before response headers', {
          stage: 'connect',
          errorCode: 'ECONNRESET',
          host: parsed.hostname,
          hadAuth: forwardKey,
          receivedBytes: state.receivedBytes,
          totalBytes: state.expectedTotalBytes,
        })))
      }
    })
    req.end()
  })

  if (outcome.redirect) {
    let nextParsed: URL
    try {
      nextParsed = new URL(outcome.redirect)
    } catch {
      throw makeAttemptError('图片下载重定向目标地址无效', {
        stage: 'invalid',
        errorCode: 'ERR_INVALID_REDIRECT_URL',
        host: parsed.hostname,
        hadAuth: forwardKey,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
    }
    if (nextParsed.protocol !== 'http:' && nextParsed.protocol !== 'https:') {
      throw makeAttemptError('图片下载重定向协议不受支持', {
        stage: 'invalid',
        errorCode: 'ERR_INVALID_REDIRECT_PROTOCOL',
        host: nextParsed.hostname,
        hadAuth: false,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
    }
    if (options.requireHttps && nextParsed.protocol !== 'https:') {
      throw makeAttemptError('图片下载重定向需要使用 HTTPS', {
        stage: 'invalid',
        errorCode: 'ERR_INSECURE_REDIRECT',
        host: nextParsed.hostname,
        hadAuth: false,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
    }
    // 防重定向 SSRF：若初始 URL 非回环/私网地址，禁止 301/302 跳往回环/链路本地/私网 IP
    if (!options.allowPrivateRedirects && isPrivateOrLoopbackHostname(nextParsed.hostname)) {
      throw makeAttemptError(`禁止重定向到本机或私网地址（${nextParsed.hostname}）`, {
        stage: 'invalid',
        errorCode: 'REDIRECT_BLOCKED_PRIVATE',
        host: nextParsed.hostname,
        hadAuth: false,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
    }

    const crossHost = nextParsed.hostname.toLowerCase() !== parsed.hostname.toLowerCase()
    const crossProtocol = nextParsed.protocol !== parsed.protocol
    let nextAddress = options.address
    let nextProxy = options.proxy
    if (crossHost || crossProtocol) {
      // 跨域名重定向必须清空旧域名 IP，按新目标域名重新决定直连 IP 与代理策略
      nextAddress = undefined
      const [resolvedNext, detectedNextProxy] = await Promise.all([
        options.resolveHost(nextParsed.hostname),
        options.detectProxy(nextParsed),
      ])
      if (!options.allowPrivateRedirects && resolvedNext.some(row => isPrivateOrLoopbackIp(row.address))) {
        throw makeAttemptError(`禁止重定向到解析为本机或私网 IP 的域名（${nextParsed.hostname}）`, {
          stage: 'invalid',
          errorCode: 'REDIRECT_BLOCKED_PRIVATE',
          host: nextParsed.hostname,
          hadAuth: false,
          receivedBytes: state.receivedBytes,
          totalBytes: state.expectedTotalBytes,
        })
      }
      nextProxy = options.preferProxy ? detectedNextProxy : undefined
      if (!nextProxy && resolvedNext.length > 0) {
        nextAddress = resolvedNext[options.ipIndex % resolvedNext.length]
      }
    }

    // 重定向到新地址时重置缓冲，使用针对新目标重新计算的 IP 与代理策略
    state.partialChunks = []
    state.receivedBytes = 0
    state.expectedTotalBytes = undefined
    state.acceptsRanges = false
    state.etag = undefined
    state.finalUrl = outcome.redirect
    state.usedProxy = Boolean(nextProxy)
    return executeDownloadAttempt(outcome.redirect, state, {
      ...options,
      address: nextAddress,
      proxy: nextProxy,
    }, redirectsLeft - 1)
  }
  return outcome.buffer!
}

/** 将字节数格式化为可读体积（用于错误提示中的已收进度）。 */
function formatMB(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)}KB`
  return `${bytes}B`
}

/** 延迟等待，支持中途取消。 */
function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * 工业级下载远程图片：
 * - 多 IP 轮换 + 25s 建连 + 25s 流式无数据保活 + HTTP Range 断点续传 + 自动系统代理兜底；
 * - 无代理电脑自动跳过代理步骤，不报错、免配置。
 */
export async function downloadResultImageBuffer(
  rawUrl: string,
  options: ResultDownloadOptions,
): Promise<ResultDownloadSuccess> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new ResultDownloadError('模型返回了无效的图片地址', {
      host: '',
      stage: 'invalid',
      recoverable: false,
    })
  }

  const totalTimeoutMs = options.totalTimeoutMs ?? 180_000
  const connectTimeoutMs = options.connectTimeoutMs ?? 25_000
  const idleTimeoutMs = options.idleTimeoutMs ?? 25_000
  const maxAttemptMs = options.maxAttemptMs ?? 135_000
  const deadline = Date.now() + totalTimeoutMs

  const addressCache = new Map<string, Array<{ address: string; family: 4 | 6 }>>()
  const proxyCache = new Map<string, ProxyEndpoint | undefined>()
  const getAddresses = async (hostname: string): Promise<Array<{ address: string; family: 4 | 6 }>> => {
    const key = hostname.toLowerCase()
    const cached = addressCache.get(key)
    if (cached !== undefined) return cached
    const resolved = await resolveAddresses(hostname)
    addressCache.set(key, resolved)
    return resolved
  }
  const getProxyFor = async (url: URL): Promise<ProxyEndpoint | undefined> => {
    const key = `${url.protocol}//${url.hostname.toLowerCase()}`
    if (proxyCache.has(key)) return proxyCache.get(key)
    const detected = await detectProxyForUrl(url, options.proxyOverride)
    proxyCache.set(key, detected)
    return detected
  }

  const [initialAddresses, initialProxy] = await Promise.all([
    getAddresses(parsed.hostname),
    getProxyFor(parsed),
  ])
  const allowPrivateRedirects = isHostLocalOrPrivate(parsed.hostname, initialAddresses)

  // 组装最多 4 轮渐进式策略（仅定义策略位，不固化初始域名 IP，避免跨域名重定向后外层重试仍连旧 IP）：
  // - 有系统代理时：先直连尝试 -> 若失败/超时立即切系统代理 -> 再轮换直连 IP -> 再试代理
  // - 无系统代理时：在全部解析 IP 间轮换直连，保留断点续传与流式活跃保活
  interface PlanStep {
    preferProxy: boolean
    ipIndex: number
    connectMs: number
    idleMs: number
    closeConnection: boolean
  }
  const plan: PlanStep[] = initialProxy
    ? [
        { preferProxy: false, ipIndex: 0, connectMs: Math.min(connectTimeoutMs, 18_000), idleMs: idleTimeoutMs, closeConnection: false },
        { preferProxy: true, ipIndex: 0, connectMs: connectTimeoutMs, idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
        { preferProxy: false, ipIndex: 1, connectMs: connectTimeoutMs, idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
        { preferProxy: true, ipIndex: 1, connectMs: connectTimeoutMs, idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
      ]
    : [
        { preferProxy: false, ipIndex: 0, connectMs: connectTimeoutMs, idleMs: idleTimeoutMs, closeConnection: false },
        { preferProxy: false, ipIndex: 1, connectMs: connectTimeoutMs, idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
        { preferProxy: false, ipIndex: 0, connectMs: Math.max(connectTimeoutMs, 30_000), idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
        { preferProxy: false, ipIndex: 1, connectMs: Math.max(connectTimeoutMs, 30_000), idleMs: Math.max(idleTimeoutMs, 30_000), closeConnection: true },
      ]

  const state: SingleAttemptState = {
    partialChunks: [],
    receivedBytes: 0,
    acceptsRanges: false,
    finalUrl: rawUrl,
    resumed: false,
    usedProxy: false,
  }

  let lastErr: SingleAttemptError | undefined
  let attemptCount = 0

  for (let i = 0; i < plan.length; i++) {
    options.signal?.throwIfAborted()
    const remaining = deadline - Date.now()
    if (remaining < 1000) break
    const step = plan[i]!
    const startedAt = Date.now()
    attemptCount++
    let currentUrl: URL
    try {
      currentUrl = new URL(state.finalUrl)
    } catch {
      lastErr = makeAttemptError('无效图片下载地址', {
        stage: 'invalid',
        host: parsed.hostname,
        hadAuth: false,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
      break
    }
    const [currentAddresses, currentProxy] = await Promise.all([
      getAddresses(currentUrl.hostname),
      getProxyFor(currentUrl),
    ])
    if (!allowPrivateRedirects && isHostLocalOrPrivate(currentUrl.hostname, currentAddresses)) {
      lastErr = makeAttemptError(`禁止重定向到本机或私网地址（${currentUrl.hostname}）`, {
        stage: 'invalid',
        errorCode: 'REDIRECT_BLOCKED_PRIVATE',
        host: currentUrl.hostname,
        hadAuth: false,
        receivedBytes: state.receivedBytes,
        totalBytes: state.expectedTotalBytes,
      })
      break
    }
    // 若重定向到了需要代理的新域名，偶数重试轮次（i=1/3）同样允许走代理兜底
    const wantProxy = step.preferProxy || (!initialProxy && Boolean(currentProxy) && (i === 1 || i === 3))
    const stepProxy = wantProxy ? currentProxy : undefined
    const stepAddress = stepProxy
      ? undefined
      : (currentAddresses.length > 0 ? currentAddresses[step.ipIndex % currentAddresses.length] : undefined)
    state.usedProxy = Boolean(stepProxy)

    try {
      const buffer = await executeDownloadAttempt(state.finalUrl, state, {
        apiUrl: options.apiUrl,
        apiKey: options.apiKey,
        requireHttps: options.requireHttps,
        address: stepAddress,
        proxy: stepProxy,
        preferProxy: wantProxy,
        ipIndex: step.ipIndex,
        allowPrivateRedirects,
        resolveHost: getAddresses,
        detectProxy: getProxyFor,
        closeConnection: step.closeConnection,
        connectTimeoutMs: Math.min(step.connectMs, remaining),
        idleTimeoutMs: Math.min(step.idleMs, remaining),
        maxAttemptMs: Math.min(maxAttemptMs, remaining),
        signal: options.signal,
      })
      return {
        buffer,
        contentType: state.contentType,
        finalUrl: state.finalUrl,
        usedProxy: state.usedProxy,
        resumed: state.resumed,
        attempts: attemptCount,
      }
    } catch (error) {
      if (options.signal?.aborted) throw error
      const attemptErr = error as SingleAttemptError
      lastErr = attemptErr
      const routeTag = stepProxy
        ? `系统代理 ${stepProxy.host}:${stepProxy.port}`
        : stepAddress
          ? `直连 ${stepAddress.address}`
          : '直连'
      const progressTag = attemptErr.receivedBytes > 0
        ? ` · 已收 ${formatMB(attemptErr.receivedBytes)}${attemptErr.totalBytes ? `/${formatMB(attemptErr.totalBytes)}` : ''}`
        : ''
      options.onAttemptFailure?.({
        url: sanitizeDisplayUrl(state.finalUrl),
        host: attemptErr.host || currentUrl.hostname,
        status: attemptErr.httpStatus,
        errorCode: attemptErr.errorCode,
        message: `[${routeTag}] ${attemptErr.message}${progressTag}`,
        bodyExcerpt: attemptErr.bodyExcerpt,
        durationMs: Date.now() - startedAt,
        hadAuth: Boolean(attemptErr.hadAuth),
        usedProxy: state.usedProxy,
        receivedBytes: attemptErr.receivedBytes ?? 0,
        totalBytes: attemptErr.totalBytes,
      })

      // 明确不可恢复的 4xx（除 408/429 外）立即停止，不再空等
      const st = attemptErr.httpStatus
      if (st && st !== 408 && st !== 429 && st < 500) {
        // 例外：直连遇到 403/451 且本机配有代理，给代理一次机会
        let latestProxy = currentProxy
        if (state.finalUrl !== currentUrl.toString()) {
          try { latestProxy = await getProxyFor(new URL(state.finalUrl)) } catch { /* ignore */ }
        }
        const hasLaterProxy = Boolean(latestProxy) && (
          plan.slice(i + 1).some(p => p.preferProxy) || (!initialProxy && i < 3)
        )
        const canTryProxyAfter403 = (st === 403 || st === 451) && !state.usedProxy && hasLaterProxy
        if (!canTryProxyAfter403) break
      }
      if (attemptErr.stage === 'invalid') break
      if (i < plan.length - 1 && deadline - Date.now() > 1500) {
        await sleepAbortable(Math.min(600 * (i + 1), 1500), options.signal)
      }
    }
  }

  const host = lastErr?.host || parsed.hostname
  const st = lastErr?.httpStatus
  const received = lastErr?.receivedBytes ?? 0
  const total = lastErr?.totalBytes
  const expiredHttp = st === 404 || st === 410
  const recoverable = !expiredHttp && lastErr?.stage !== 'invalid'

  let reason: string
  if (lastErr?.stage === 'invalid' && lastErr.message) {
    reason = host && !lastErr.message.includes(host) ? `${lastErr.message} · ${host}` : lastErr.message
  } else if (st) {
    reason = st === 403 || st === 410 || st === 404
      ? `链接已失效或拒绝访问 HTTP ${st} · ${host}`
      : `图床返回 HTTP ${st} · ${host}`
  } else if (lastErr?.errorCode === 'ETIMEDOUT' || lastErr?.errorCode === 'BODY_IDLE_TIMEOUT' || lastErr?.errorCode === 'ATTEMPT_TIMEOUT' || lastErr?.errorCode === 'PROXY_CONNECT_TIMEOUT' || /timed out|timeout|stalled/i.test(lastErr?.message ?? '')) {
    const progress = received > 0 ? `，已收 ${formatMB(received)}${total ? `/${formatMB(total)}` : ''}` : ''
    reason = `图床拉取超时 · ${host}${progress}`
  } else {
    const progress = received > 0 ? `，已收 ${formatMB(received)}${total ? `/${formatMB(total)}` : ''}` : ''
    reason = `图床连接中断 · ${host}${progress}`
  }

  throw new ResultDownloadError(reason, {
    host,
    stage: lastErr?.stage ?? 'connect',
    httpStatus: st,
    errorCode: lastErr?.errorCode,
    receivedBytes: received,
    totalBytes: total,
    recoverable,
  })
}

/* --------------------------------------------------------------------------
 * 短期免费重下原图保险箱（仅驻留宿主内存，绝不落盘，绝不返回给前端）
 * -------------------------------------------------------------------------- */

export interface RecoverableDownloadEntry {
  url: string
  apiUrl: string
  apiKey: string
  channelName?: string
  host: string
  createdAt: number
  expiresAt: number
}

const REDOWNLOAD_TTL_MS = 30 * 60 * 1000
const REDOWNLOAD_MAX_ENTRIES = 120
const recoverableVault = new Map<string, RecoverableDownloadEntry>()

function pruneRecoverableVault(): void {
  const now = Date.now()
  for (const [key, entry] of recoverableVault.entries()) {
    if (entry.expiresAt <= now) recoverableVault.delete(key)
  }
  while (recoverableVault.size > REDOWNLOAD_MAX_ENTRIES) {
    const oldest = recoverableVault.keys().next().value
    if (oldest === undefined) break
    recoverableVault.delete(oldest)
  }
}

/** 暂存一条刚由上游返回但下载失败的图片链接（仅宿主内存，默认保留 30 分钟）。 */
export function rememberRecoverableDownload(
  key: string,
  entry: { url: string; apiUrl: string; apiKey: string; channelName?: string },
  ttlMs = REDOWNLOAD_TTL_MS,
): void {
  pruneRecoverableVault()
  let host = ''
  try { host = new URL(entry.url).hostname } catch { /* ignore */ }
  const now = Date.now()
  recoverableVault.set(key, {
    url: entry.url,
    apiUrl: entry.apiUrl,
    apiKey: entry.apiKey,
    ...(entry.channelName ? { channelName: entry.channelName } : {}),
    host,
    createdAt: now,
    expiresAt: now + Math.max(1000, ttlMs),
  })
}

/** 检查指定键是否有尚未过期的免费重下句柄。 */
export function hasRecoverableDownload(key: string): boolean {
  const entry = recoverableVault.get(key)
  if (!entry) return false
  if (entry.expiresAt <= Date.now()) {
    recoverableVault.delete(key)
    return false
  }
  return true
}

/** 读取指定键的免费重下句柄（不移除）。 */
export function getRecoverableDownload(key: string): RecoverableDownloadEntry | undefined {
  const entry = recoverableVault.get(key)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    recoverableVault.delete(key)
    return undefined
  }
  return entry
}

/** 取出并移除指定键的免费重下句柄（用于从 taskId 转交到 product:imageId）。 */
export function takeRecoverableDownload(key: string): RecoverableDownloadEntry | undefined {
  const entry = getRecoverableDownload(key)
  if (entry) recoverableVault.delete(key)
  return entry
}

/** 清理单个重下句柄。 */
export function clearRecoverableDownload(key: string): void {
  recoverableVault.delete(key)
}

/** 按前缀批量清理项目下所有重下句柄（删除项目或取消任务时调用）。 */
export function clearRecoverableDownloadsByPrefix(prefix: string): void {
  for (const key of recoverableVault.keys()) {
    if (key.startsWith(prefix)) recoverableVault.delete(key)
  }
}
