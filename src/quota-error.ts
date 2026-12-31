/**
 * 上游余额/额度不足 与 模型拥挤/限流 识别及友好文案格式化工具。
 *
 * 严格区分四类上游状态，并排除项目本地调用上限：
 * 1. 生图通道余额/额度不足 → 明确以「生图余额不足」开头
 * 2. 分析模型（读图规划、质检、文案、形象/材质分析、提示词增强、宿主默认模型）额度/余额不足 → 明确以「分析模型额度不足」开头
 * 3. 生图通道拥挤/限流/负载过高/暂时不可用 → 明确以「生图渠道暂时拥挤」开头
 * 4. 分析模型拥挤/限流/负载过高/暂时不可用 → 明确以「分析模型暂时拥挤」开头
 * 5. 项目本地调用次数上限（maxCalls）→ 不误判为上游余额不足或上游拥挤
 */

import { redactDiagnosticText } from './diagnostics-store.ts'

export interface QuotaErrorInput {
  status?: number
  code?: string | number
  type?: string
  errorStatus?: string
  message?: string
  payload?: unknown
}

export type UpstreamErrorKind = 'quota' | 'overloaded' | 'other'

export interface UpstreamErrorFields {
  code?: string
  numericCode?: number
  type?: string
  errorStatus?: string
  message?: string
  details?: string
}

/** 已格式化为明确区分的上游文案前缀。 */
export const IMAGE_QUOTA_PREFIX = '生图余额不足'
export const ANALYSIS_QUOTA_PREFIX = '分析模型额度不足'
export const IMAGE_OVERLOADED_PREFIX = '生图渠道暂时拥挤'
export const ANALYSIS_OVERLOADED_PREFIX = '分析模型暂时拥挤'

export function isAlreadyQuotaFormatted(message: string): boolean {
  const trimmed = message.trim()
  return trimmed.startsWith(IMAGE_QUOTA_PREFIX) || trimmed.startsWith(ANALYSIS_QUOTA_PREFIX)
}

export function isAlreadyFriendlyUpstreamError(message: string): boolean {
  const trimmed = message.trim()
  return trimmed.startsWith(IMAGE_QUOTA_PREFIX)
    || trimmed.startsWith(ANALYSIS_QUOTA_PREFIX)
    || trimmed.startsWith(IMAGE_OVERLOADED_PREFIX)
    || trimmed.startsWith(ANALYSIS_OVERLOADED_PREFIX)
}

/** 项目本地调用次数/重试上限报错（绝不能误判为上游账户余额不足或上游拥挤）。 */
const LOCAL_BUDGET_RE = /(?:达到商品调用次数上限|当前项目调用额度|调整当前项目上限|提高本轮调用上限|本轮调用上限|重试次数上限|分析调用额度不足|主设计分析调用额度不足|主图材质分析额度不足|材质分析调用额度已耗尽|调用额度已耗尽，已有图片和修改要求已保留|剩余调用额度不足以补齐本组文案|本次多角度需要约\d+次调用，剩余额度不足|调用上限须为|至少需要\s*\d+\s*次调用额度)/

/** 强信号：明确指向账户余额/配额/计费耗尽的错误码或类型。 */
const QUOTA_STRONG_CODE_RE = /(?:^|[\s.:,/"'(\[])(?:insufficient_quota|insufficient_balance|insufficient_user_quota|insufficient_credit|insufficient_credits|insufficient_funds|quota_not_enough|user_quota_not_enough|billing_hard_limit(?:_reached)?|billing_not_active|credit_balance_too_low|out_of_quota|out_of_credit|out_of_credits|account_quota|account_arrears|account_overdue|accountoverdueerror|arrearage|balance_not_enough|balancenotenough|payment_required|allocationquota(?:\.freetieronly)?|free_tier_exhausted|quota_exhausted)(?:$|[\s.:,/"')\]])/i

/** 强信号：明确指向余额/额度/计费耗尽的中英文报错正文。 */
const QUOTA_STRONG_TEXT_RE = /(?:\b(?:insufficient[\s_-]+(?:user[\s_-]+)?quota|insufficient[\s_-]+balance|insufficient[\s_-]+credit(?:s)?|insufficient[\s_-]+fund(?:s)?|quota[\s_-]+not[\s_-]+enough|billing[\s_-]+hard[\s_-]+limit|credit[\s_-]+balance[\s_-]+too[\s_-]+low|out[\s_-]+of[\s_-]+credit(?:s)?|exceeded[\s_-]+(?:your[\s_-]+)?(?:current[\s_-]+)?quota|not[\s_-]+enough[\s_-]+(?:balance|credit(?:s)?|quota|funds?)|account[\s_-]+balance|check[\s_-]+your[\s_-]+plan[\s_-]+and[\s_-]+billing|payment[\s_-]+required|balance[\s_-]+(?:is[\s_-]+)?(?:too[\s_-]+low|insufficient|not[\s_-]+enough|exhausted|depleted|zero)|credit(?:s)?[\s_-]+(?:exhausted|depleted|insufficient|too[\s_-]+low)|please[\s_-]+(?:recharge|top[\s_-]+up)|free[\s_-]+tier[\s_-]+(?:quota[\s_-]+)?(?:exhausted|exceeded|limit)|quota[\s_-]+exhausted)\b|余额不足|余额已用完|余额已耗尽|余额耗尽|余额为\s*0|余额为零|账户余额(?:不足|为\s*0|为零|已用完|已耗尽|过低)|额度不足|额度已用完|额度已耗尽|额度耗尽|用户额度不足|可用额度不足|剩余额度不足|令牌额度不足|分组额度不足|配额不足|配额已用完|配额已耗尽|配额耗尽|超出配额|超过配额|欠费|积分不足|点数不足|算力不足|点券不足|资源包已用完|资源包不足|免费额度已用完|试用额度已用完|请充值|请先充值|请续费|请补充额度)/i

/** 弱/通用配额耗尽信号（如 Gemini RESOURCE_EXHAUSTED 或泛化 quota exceeded）：仅在非纯速率/并发限流时命中。 */
const QUOTA_SOFT_RE = /(?:\b(?:resource_exhausted|quota[\s_-]+exceeded|out[\s_-]+of[\s_-]+quota)\b)/i

/** 纯速率/并发限流与过载信号（RPM/TPM/并发/频率过高/拥挤/繁忙）。 */
const RATE_LIMIT_RE = /(?:\b(?:rate[\s_-]*limit(?:[\s_-]*exceeded)?|too[\s_-]+many[\s_-]+requests|requests?[\s_-]+per[\s_-]+(?:minute|second|min|sec)|tokens?[\s_-]+per[\s_-]+(?:minute|second|min|sec)|rpm|tpm|qps|qpm|concurrency|concurrent[\s_-]+requests?|throttl(?:ed|ing))\b|并发|频率过高|频次超限|请求过于频繁|触发限流|速率限制|限流)/i

/** 模型拥挤 / 负载过高 / 限流 / 暂时不可用信号。 */
const OVERLOADED_TEXT_RE = /(?:\b(?:overloaded(?:[\s_-]+error)?|high[\s_-]+demand|model[\s_-]+is[\s_-]+overloaded|service[\s_-]+(?:temporarily[\s_-]+)?unavailable|temporarily[\s_-]+unavailable|server[\s_-]+is[\s_-]+busy|system[\s_-]+is[\s_-]+busy|too[\s_-]+many[\s_-]+requests|rate[\s_-]*limit(?:[\s_-]*exceeded)?|requests?[\s_-]+per[\s_-]+(?:minute|second|min|sec)|tokens?[\s_-]+per[\s_-]+(?:minute|second|min|sec)|rpm|tpm|qps|qpm|capacity|concurrency|concurrent[\s_-]+requests?|throttl(?:ed|ing)|resource_exhausted)\b|拥挤|繁忙|负载过高|当前分组上游负载已饱和|上游负载已饱和|负载已饱和|负载饱和|并发|频率过高|频次超限|请求过于频繁|限流|速率限制|无可用渠道|服务暂不可用|服务暂时不可用)/i

/** 从上游嵌套 JSON 错误体中提取状态码、错误码、类型与消息字段（覆盖 OpenAI / OneAPI / TokenFree / Gemini / DeepSeek / DashScope / MiniMax / 火山方舟）。 */
export function extractUpstreamErrorInfo(payload: unknown): UpstreamErrorFields {
  if (payload === null || payload === undefined || typeof payload !== 'object') return {}
  const record = payload as Record<string, unknown>
  const out: UpstreamErrorFields = {}
  const codes: string[] = []
  const types: string[] = []
  const statuses: string[] = []
  const messages: string[] = []
  const details: string[] = []

  const pushStr = (arr: string[], value: unknown): void => {
    if (typeof value === 'string' && value.trim() !== '') arr.push(value.trim())
  }

  const visitErrorObject = (obj: Record<string, unknown>): void => {
    if (typeof obj.code === 'number') out.numericCode ??= obj.code
    if (typeof obj.code === 'string' || typeof obj.code === 'number') pushStr(codes, String(obj.code))
    pushStr(types, obj.type)
    pushStr(statuses, obj.status)
    pushStr(messages, obj.message)
    if (typeof obj.status_code === 'number') {
      out.numericCode ??= obj.status_code
      pushStr(codes, String(obj.status_code))
    }
    pushStr(messages, obj.status_msg)
    if (Array.isArray(obj.details)) {
      for (const item of obj.details) {
        if (typeof item === 'string') pushStr(details, item)
        else if (item !== null && typeof item === 'object') {
          const entry = item as Record<string, unknown>
          pushStr(details, entry.reason)
          pushStr(details, entry.description)
          pushStr(details, entry.message)
          pushStr(details, entry['@type'])
          if (Array.isArray(entry.violations)) {
            for (const violation of entry.violations) {
              if (violation !== null && typeof violation === 'object') {
                const v = violation as Record<string, unknown>
                pushStr(details, v.subject)
                pushStr(details, v.description)
                pushStr(details, v.quotaMetric)
              }
            }
          }
        }
      }
    }
  }

  visitErrorObject(record)
  if (typeof record.error === 'string') pushStr(messages, record.error)
  else if (record.error !== null && typeof record.error === 'object') visitErrorObject(record.error as Record<string, unknown>)

  if (record.base_resp !== null && typeof record.base_resp === 'object') {
    visitErrorObject(record.base_resp as Record<string, unknown>)
  }

  const dataEntries = Array.isArray(record.data) ? record.data : record.data !== null && typeof record.data === 'object' ? [record.data] : []
  for (const entry of dataEntries) {
    if (entry === null || typeof entry !== 'object') continue
    const item = entry as Record<string, unknown>
    visitErrorObject(item)
    if (item.error !== null && typeof item.error === 'object') visitErrorObject(item.error as Record<string, unknown>)
  }

  if (codes.length > 0) out.code = [...new Set(codes)].join(' ')
  if (types.length > 0) out.type = [...new Set(types)].join(' ')
  if (statuses.length > 0) out.errorStatus = [...new Set(statuses)].join(' ')
  if (messages.length > 0) out.message = [...new Set(messages)].join(' | ')
  if (details.length > 0) out.details = [...new Set(details)].join(' | ')
  return out
}

/** 剥离可能夹带的签名 URL 参数与密钥，并压缩空白，防止错误提示泄露任何凭据。 */
export function sanitizeErrorDetail(value: string | undefined, maxLen = 220): string {
  if (!value) return ''
  const strippedSigned = value.replace(
    /(https?:\/\/[^\s"'<>)\]}]+)\?([^\s"'<>)\]}]+)/gi,
    (full, base: string, query: string) => (
      /(?:signature|credential|security-token|googleaccessid|awsaccesskeyid|ossaccesskeyid|q-signature|key-pair-id|api[_-]?key|apikey|token|sig=|auth|expires)/i.test(query)
        ? `${base}?<redacted>`
        : full
    ),
  )
  const compact = strippedSigned.replace(/\s+/g, ' ').trim()
  return redactDiagnosticText(compact, maxLen)
}

/** 统一分类上游失败：优先判余额/额度不足（quota），未命中再判拥挤/限流（overloaded），其余为 other。 */
export function classifyUpstreamError(input: QuotaErrorInput): UpstreamErrorKind {
  const extracted = extractUpstreamErrorInfo(input.payload)
  const status = input.status
  const rawMessage = [input.message, extracted.message, extracted.details]
    .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
    .join(' ')
  const rawCode = [
    input.code === undefined ? undefined : String(input.code),
    input.type,
    input.errorStatus,
    extracted.code,
    extracted.type,
    extracted.errorStatus,
  ].filter((part): part is string => typeof part === 'string' && part.trim() !== '').join(' ')

  // 本地项目调用上限（无 HTTP 状态码且命中本地预算文案）绝不误判为上游余额不足或上游拥挤。
  if (status === undefined && LOCAL_BUDGET_RE.test(rawMessage)) return 'other'

  // 1. 优先判定：余额/额度不足
  if (status === 402 || /\bHTTP\s+402\b/i.test(rawMessage)) return 'quota'
  if (extracted.numericCode === 1008 || input.code === 1008 || input.code === '1008') return 'quota'

  const combined = `${rawCode} ${rawMessage}`.trim()
  if (combined !== '') {
    if (QUOTA_STRONG_CODE_RE.test(rawCode) || QUOTA_STRONG_TEXT_RE.test(combined)) return 'quota'
    if (QUOTA_SOFT_RE.test(combined) && !RATE_LIMIT_RE.test(combined)) return 'quota'
  }

  // 2. 其次判定：模型拥挤 / 限流 / 负载过高 / 暂时不可用
  if (status === 429 || status === 503 || status === 529 || /\bHTTP\s+(?:429|503|529)\b/i.test(rawMessage)) {
    return 'overloaded'
  }
  if (combined !== '' && OVERLOADED_TEXT_RE.test(combined)) return 'overloaded'

  return 'other'
}

/** 判断报错是否明确属于上游余额/额度不足（优先排除普通速率限流与本地调用次数上限）。 */
export function isUpstreamQuotaError(input: QuotaErrorInput): boolean {
  return classifyUpstreamError(input) === 'quota'
}

/** 判断报错是否属于上游模型拥挤/限流/负载过高/暂时不可用（且不属于余额不足）。 */
export function isUpstreamOverloadedError(input: QuotaErrorInput): boolean {
  return classifyUpstreamError(input) === 'overloaded'
}

function buildDetailSuffix(status: number | undefined, detail: string | undefined): string {
  const safeDetail = sanitizeErrorDetail(detail)
  const suffixParts: string[] = []
  if (typeof status === 'number' && status > 0) suffixParts.push(`HTTP ${status}`)
  if (safeDetail && safeDetail !== `HTTP ${status}`) suffixParts.push(safeDetail)
  return suffixParts.length > 0 ? `（${suffixParts.join(' · ')}）` : ''
}

function imageHint(channelName?: string, model?: string): string {
  const parts = [channelName?.trim(), model?.trim()].filter((item): item is string => Boolean(item))
  return parts.length > 0 ? [...new Set(parts)].join(' / ') : '当前生图渠道'
}

function analysisHint(model?: string): string {
  return model?.trim() || '当前分析模型'
}

/** 构造清晰友好的「生图余额不足」文案（零凭据/零签名 URL 泄露）。 */
export function formatImageQuotaError(options: {
  channelName?: string
  model?: string
  status?: number
  detail?: string
}): string {
  const hint = imageHint(options.channelName, options.model)
  return `${IMAGE_QUOTA_PREFIX}（${hint}）：当前生图渠道余额或额度已耗尽，请充值或切换到其他可用生图渠道后再重试。${buildDetailSuffix(options.status, options.detail)}`
}

/** 构造清晰友好的「生图渠道暂时拥挤」文案（零凭据/零签名 URL 泄露）。 */
export function formatImageOverloadedError(options: {
  channelName?: string
  model?: string
  status?: number
  detail?: string
}): string {
  const hint = imageHint(options.channelName, options.model)
  return `${IMAGE_OVERLOADED_PREFIX}（${hint}）：当前模型排队或请求较多，建议稍等 10～30 秒后重试，或在模型选择中切换其他可用模型/渠道。${buildDetailSuffix(options.status, options.detail)}`
}

/** 构造清晰友好的「分析模型额度不足」文案（零凭据/零签名 URL 泄露）。 */
export function formatAnalysisQuotaError(options: {
  model?: string
  status?: number
  detail?: string
}): string {
  const hint = analysisHint(options.model)
  return `${ANALYSIS_QUOTA_PREFIX}（${hint}）：当前读图/分析通道额度或余额已用尽，请补充额度或在模型设置中切换其他分析模型后再试。${buildDetailSuffix(options.status, options.detail)}`
}

/** 构造清晰友好的「分析模型暂时拥挤」文案（零凭据/零签名 URL 泄露）。 */
export function formatAnalysisOverloadedError(options: {
  model?: string
  status?: number
  detail?: string
}): string {
  const hint = analysisHint(options.model)
  return `${ANALYSIS_OVERLOADED_PREFIX}（${hint}）：当前读图/分析通道排队较多，建议稍等 10～30 秒后重试，或在模型设置中切换其他分析模型。${buildDetailSuffix(options.status, options.detail)}`
}
