/**
 * Host-side generation diagnostics: a bounded, in-memory ring buffer of the
 * request attempts behind every generation, so a failed call is explainable
 * after the fact (#38).
 *
 * The reporter of #38 reverse-engineered an image API, verified it against
 * new-api, and then watched every call from this plugin fail — while neither
 * side had a log entry, because the request never reached their gateway. The
 * plugin surfaced a single sentence ("无法连接上游接口") and kept no record, so
 * there was nothing to inspect: not the URL it actually called, not the HTTP
 * status, not the network error code, not the upstream body.
 *
 * Captures the facts that separate the usual causes:
 *   - the FINAL request URL (a missing /v1 or a stray "exact URL" toggle is the
 *     most common cause of "the request never arrived"),
 *   - HTTP status + a bounded, redacted body excerpt,
 *   - the network error code (ECONNREFUSED / ENOTFOUND / CERT_* / timeout),
 *   - elapsed time and the request body size (a huge multipart edit can be
 *     rejected before it reaches the application),
 *   - whether an Authorization header was sent, never its value.
 *
 * Secrets never enter this store: the API key is reduced to a boolean, and
 * every recorded string passes through redaction.
 */

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { DiagnosticEntry, DiagnosticPhase } from './protocol.ts'

export type { DiagnosticEntry, DiagnosticPhase }

/** What the caller supplies when recording an attempt. */
export type DiagnosticInput = Omit<DiagnosticEntry, 'id' | 'at' | 'durationMs' | 'hadAuth'> & {
  durationMs?: number
  hadAuth?: boolean
}

/** How many attempts to retain. Bounded so a long session cannot grow. */
export const DIAGNOSTIC_MAX = 200

/** Cap on any recorded excerpt, in characters. */
export const DIAGNOSTIC_EXCERPT_MAX = 2000

/** 强制去除诊断记录 URL 中的查询参数、哈希与 userinfo，仅保留 origin + pathname。 */
export function sanitizeDiagnosticUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    const stripped = trimmed.split(/[?#]/, 1)[0] ?? trimmed
    return redactDiagnosticText(stripped)
  }
}

/**
 * Mask anything that looks like a credential. The store is meant to be copied
 * into a public issue thread, so this runs on every string it keeps: Bearer
 * tokens, common key prefixes, query-string secrets and long base64 blobs
 * (image payloads would otherwise swamp the buffer).
 */
export function redactDiagnosticText(value: string, limit = DIAGNOSTIC_EXCERPT_MAX): string {
  let text = value
  // Authorization headers of every common shape.
  text = text.replace(/\b(bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 <redacted>')
  // Google API Key、GitHub Token 及常见 sk-/rk-/pk-/api-/key-/token-/secret- 前缀密钥。
  text = text.replace(/\b(?:AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,})/g, '<redacted-key>')
  text = text.replace(/\b(sk|rk|pk|api|key|token|secret)[-_][A-Za-z0-9._-]{8,}/gi, '<redacted-key>')
  // Query-string secrets（覆盖 AWS S3 / GCS / Aliyun OSS / Tencent COS / Azure SAS / CloudFront 等签名查询参数，兼容 &、&amp;、\u0026）。
  text = text.replace(
    /((?:[?&]|\\u0026|&amp;)(?:x-amz-signature|x-amz-credential|x-amz-security-token|x-goog-signature|x-goog-credential|x-goog-api-key|googleaccessid|awsaccesskeyid|ossaccesskeyid|x-oss-signature|x-oss-credential|x-oss-security-token|security-token|q-signature|q-ak|q-sign-time|q-key-time|x-cos-security-token|key-pair-id|signature|sig|auth_key|api[_-]?key|apikey|key|token|access_token|secret|authorization)=)[^&\s"'<>)\]}\\`]+/gi,
    '$1<redacted>',
  )
  // JSON / JS 对象与 HTTP 头中的密钥字段（含 x-goog-api-key、x-api-key、apiKey 等）。
  text = text.replace(/("(?:x-goog-api-key|x-api-key|api[_-]?key|apikey|key|token|secret|authorization)"\s*:\s*")[^"]*(")/gi, '$1<redacted>$2')
  text = text.replace(/('(?:x-goog-api-key|x-api-key|api[_-]?key|apikey|key|token|secret|authorization)'\s*:\s*')[^']*(')/gi, '$1<redacted>$2')
  text = text.replace(/(?<!["'])\b(x-goog-api-key|x-api-key)(\s*[:=]\s*)[^\s"',;}\]]+/gi, '$1$2<redacted>')
  // Inline image data would dominate any excerpt; keep only its shape.
  text = text.replace(/data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, (match) => {
    const header = match.slice(0, match.indexOf(','))
    return `${header},<${match.length} chars of base64 redacted>`
  })
  // A long unbroken base64 run outside a data URL (raw b64_json responses).
  // 先线性匹配连续段，再判断长度，避免大图片触发有界重复正则的栈溢出。
  text = text.replace(/[A-Za-z0-9+/=]+/g, match => match.length >= 200 ? '<long-base64 redacted>' : match)
  return text.length > limit ? `${text.slice(0, limit)}…[truncated ${text.length - limit} chars]` : text
}

/** Bounded excerpt of a body value (object → JSON, string → as-is). */
function excerptOf(value: unknown, limit = DIAGNOSTIC_EXCERPT_MAX): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (Buffer.isBuffer(value)) return `<${value.byteLength} bytes of binary>`
  let text: string
  if (typeof value === 'string') {
    text = value
  } else {
    try {
      text = JSON.stringify(value)
    } catch {
      text = String(value)
    }
  }
  if (text === '') return undefined
  return redactDiagnosticText(text, limit)
}

/** Byte length of a request body without materialising it twice. */
export function bodyByteLength(body: unknown): number | undefined {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') return Buffer.byteLength(body, 'utf8')
  if (Buffer.isBuffer(body)) return body.byteLength
  // FormData / Blob / streams: the size is not cheaply known; skip rather than
  // force a conversion that would defeat the streaming upload.
  return undefined
}

/**
 * The process-wide diagnostics buffer. One instance per host: generation runs
 * in a single queue, so a module-level singleton keeps every entry reachable
 * from the routes without threading a dependency through the engine.
 */
class DiagnosticStore {
  private entries: DiagnosticEntry[] = []
  private sequence = 0
  private persistPath?: string
  private flushTimer?: ReturnType<typeof setTimeout>

  /** 配置本机脱敏持久化路径（启动时回读历史记录，写入前全部经过脱敏）。 */
  configurePersistence(filePath?: string): void {
    const normalized = filePath?.trim() || undefined
    if (this.persistPath === normalized) return
    this.persistPath = normalized
    clearTimeout(this.flushTimer)
    this.flushTimer = undefined
    if (!normalized) return
    try {
      const raw = readFileSync(normalized, 'utf8')
      const parsed: unknown = JSON.parse(raw)
      if (!Array.isArray(parsed)) return
      const loaded: DiagnosticEntry[] = []
      for (const item of parsed) {
        if (!item || typeof item !== 'object') continue
        const row = item as Record<string, unknown>
        if (typeof row.id !== 'string' || typeof row.message !== 'string' || typeof row.url !== 'string') continue
        loaded.push({
          ...(row as unknown as DiagnosticEntry),
          url: sanitizeDiagnosticUrl(String(row.url)),
          message: redactDiagnosticText(String(row.message)),
          ...typeof row.bodyExcerpt === 'string' ? { bodyExcerpt: redactDiagnosticText(row.bodyExcerpt) } : {},
          ...typeof row.requestExcerpt === 'string' ? { requestExcerpt: redactDiagnosticText(row.requestExcerpt) } : {},
        })
        if (loaded.length >= DIAGNOSTIC_MAX) break
      }
      if (loaded.length > 0) {
        const seen = new Set(this.entries.map(e => e.id))
        for (const item of loaded) {
          if (!seen.has(item.id)) {
            this.entries.push(item)
            seen.add(item.id)
          }
        }
        this.entries.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
        if (this.entries.length > DIAGNOSTIC_MAX) this.entries.length = DIAGNOSTIC_MAX
      }
    } catch {
      // 首次启动文件不存在或磁盘临时不可读时静默忽略，绝不影响生图。
    }
  }

  private schedulePersist(): void {
    const target = this.persistPath
    if (!target) return
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined
      this.flushSync()
    }, 300)
    this.flushTimer.unref?.()
  }

  /** 立即原子落盘（用于清空或测试校验）。 */
  flushSync(): void {
    const target = this.persistPath
    if (!target) return
    try {
      mkdirSync(path.dirname(target), { recursive: true })
      const tmp = `${target}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify(this.entries, null, 2), 'utf8')
      renameSync(tmp, target)
    } catch {
      // 磁盘写保护等异常不能影响主流程。
    }
  }

  /** Record one attempt and return the stored entry. */
  record(input: DiagnosticInput): DiagnosticEntry {
    this.sequence += 1
    const entry: DiagnosticEntry = {
      ...input,
      url: sanitizeDiagnosticUrl(input.url),
      id: `diag-${Date.now().toString(36)}-${this.sequence.toString(36)}`,
      at: Date.now(),
      durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
      hadAuth: input.hadAuth ?? false,
      ...input.bodyExcerpt === undefined ? {} : { bodyExcerpt: redactDiagnosticText(input.bodyExcerpt) },
      ...input.requestExcerpt === undefined ? {} : { requestExcerpt: redactDiagnosticText(input.requestExcerpt) },
      message: redactDiagnosticText(input.message),
    }
    // Newest first: the panel reads top-down and the newest failure matters most.
    this.entries.unshift(entry)
    if (this.entries.length > DIAGNOSTIC_MAX) this.entries.length = DIAGNOSTIC_MAX
    this.schedulePersist()
    return entry
  }

  list(): DiagnosticEntry[] {
    return this.entries.map(entry => ({ ...entry }))
  }

  /** Drop everything; the panel's Clear action. */
  clear(): void {
    this.entries = []
    clearTimeout(this.flushTimer)
    this.flushTimer = undefined
    this.flushSync()
  }
}

const store = new DiagnosticStore()

/** 绑定本机脱敏诊断日志落盘路径（传 undefined 关闭持久化）。 */
export function configureDiagnosticsPersistence(filePath?: string): void {
  store.configurePersistence(filePath)
}

/** 立即将当前内存诊断日志同步落盘。 */
export function flushDiagnosticsPersistence(): void {
  store.flushSync()
}

/** Record one upstream attempt. */
export function recordDiagnostic(input: DiagnosticInput): DiagnosticEntry {
  return store.record(input)
}

/** Snapshot the retained attempts, newest first. */
export function listDiagnostics(): DiagnosticEntry[] {
  return store.list()
}

/** Clear the retained attempts. */
export function clearDiagnostics(): void {
  store.clear()
}

/**
 * Pull the most useful diagnostic fields out of a thrown value. Fetch rejects
 * with an AggregateError whose `cause`/`errors` carry the real network code,
 * so the code has to be dug out rather than read off the top-level error.
 */
export function networkErrorFields(error: unknown): { errorCode?: string; detail: string } {
  const codes: string[] = []
  const messages: string[] = []
  const seen = new Set<unknown>()

  const visit = (value: unknown, depth: number): void => {
    if (value === null || value === undefined || depth > 4 || seen.has(value)) return
    if (typeof value === 'object') seen.add(value)
    if (typeof value === 'string') {
      if (value !== '') messages.push(value)
      return
    }
    if (typeof value !== 'object') return
    const record = value as Record<string, unknown>
    for (const key of ['code', 'errno', 'name'] as const) {
      const field = record[key]
      if (typeof field === 'string' && field !== '') codes.push(field)
    }
    if (typeof record.message === 'string' && record.message !== '') messages.push(record.message)
    // undici aggregates every address it tried under `errors`; the cause chain
    // holds the same story for single-address failures.
    if (Array.isArray(record.errors)) for (const item of record.errors) visit(item, depth + 1)
    visit(record.cause, depth + 1)
  }

  visit(error, 0)
  // Prefer a real socket code over generic labels like 'Error' / 'TypeError'.
  const preferred = codes.find(code => /^[A-Z]+_?[A-Z0-9_]*$/.test(code) && code !== 'Error')
  const detail = [...new Set(messages)].join(' | ')
  return {
    ...preferred === undefined ? {} : { errorCode: preferred },
    detail: detail === '' ? String(error) : detail,
  }
}

/**
 * 直接读取响应体原文，不再调用 `response.clone()` 避免大图 `b64_json` 内存翻倍，
 * 也不吞掉 `TimeoutError` / `AbortError` 或流中断异常，让调用方准确区分超时与非 JSON 响应。
 *
 * Returns the RAW text: callers parse it, so it must never be redacted here.
 * Redaction is applied only when the text is stored (see `redactDiagnosticText`
 * and `DiagnosticStore.record`), which keeps generated image payloads intact.
 */
export async function readResponseText(response: Response): Promise<string> {
  return await response.text()
}

/**
 * Read a bounded, REDACTED excerpt of a Response body for the diagnostics
 * record. Only for recording: never feed the result back into parsing.
 */
export async function readResponseExcerpt(response: Response, limit = DIAGNOSTIC_EXCERPT_MAX): Promise<string | undefined> {
  try {
    const text = await response.text()
    if (text === '') return undefined
    return redactDiagnosticText(text, limit)
  } catch {
    return undefined
  }
}

export { excerptOf }
