// 离线回归测试：严格验证生图通道与分析模型通道的「余额/额度不足」与「暂时拥挤/限流」区分，
// 以及对本地调用次数上限与凭据/签名 URL 的防误杀和脱敏边界。绝不发起真实外网请求。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  EtsyWorkflow,
  EtsyStore,
  EtsyHostModel,
  GenerationTaskQueue,
  createEtsyModels,
  generateImage,
  chatComplete,
  enhancePrompt,
  classifyUpstreamError,
} from '../.etsy-test/host.js'
import { facts, input, modelConfig, pixel } from './etsy-fixture.mjs'

const pngDataUrl = `data:image/png;base64,${pixel}`
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
})

test('生图通道：402 / 429 insufficient_quota / 中文用户额度不足 / Gemini RESOURCE_EXHAUSTED+quota / Qwen / MiniMax / Chat 均返回「生图余额不足」且不泄露凭据', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })

  const baseReq = {
    mode: 'text',
    model: 'gpt-image-2',
    prompt: 'a cute felt cat',
    size: '1:1',
    quality: '1k',
    detail: 'auto',
    n: 1,
  }

  const cases = [
    {
      name: 'OpenAI Images HTTP 402 JSON',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'images', channelName: 'TokenFree生图' },
      req: baseReq,
      res: () => jsonRes({ error: { message: 'Payment required: https://cdn.example/a.png?X-Amz-Signature=secret-sig-123&token=tok999' } }, 402),
    },
    {
      name: 'OpenAI Images HTTP 402 非 JSON 纯文本',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'images', channelName: 'TokenFree生图' },
      req: baseReq,
      res: () => new Response('Payment Required: balance is zero', { status: 402, headers: { 'content-type': 'text/plain' } }),
    },
    {
      name: 'OpenAI Images HTTP 429 insufficient_quota',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'images', channelName: '主渠道' },
      req: baseReq,
      res: () => jsonRes({ error: { code: 'insufficient_quota', type: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' } }, 429),
    },
    {
      name: 'OneAPI / TokenFree 中文用户额度不足',
      upstream: { apiUrl: 'https://relay.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'images', channelName: 'TokenFree中转' },
      req: baseReq,
      res: () => jsonRes({ error: { code: 'insufficient_user_quota', message: '用户额度不足，请先充值（sk-live-leakshouldhide123456）' } }, 403),
    },
    {
      name: 'Gemini 原生 RESOURCE_EXHAUSTED + quota',
      upstream: { apiUrl: 'https://gemini.example', apiKey: 'AIzaSyFakeSecretKey1234567890abcdef', protocol: 'gemini-native', channelName: '香蕉原生' },
      req: { ...baseReq, model: 'gemini-3.1-flash-image' },
      res: () => jsonRes({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota for model gemini-3.1-flash-image.' } }, 429),
    },
    {
      name: 'Chat Completions 协议 402 / 余额不足',
      upstream: { apiUrl: 'https://chat-img.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'chat-completions', channelName: 'Chat生图' },
      req: { ...baseReq, model: 'gemini-3.1-flash-image' },
      res: () => jsonRes({ error: { message: '当前账户余额不足，请充值后重试' } }, 402),
    },
    {
      name: 'Chat Completions 协议 HTTP 200 文本返回额度不足',
      upstream: { apiUrl: 'https://chat-img.example/v1', apiKey: 'sk-test-secret-key-99999', protocol: 'chat-completions', channelName: 'Chat生图' },
      req: { ...baseReq, model: 'gemini-3.1-flash-image' },
      res: () => jsonRes({ choices: [{ message: { content: '用户额度不足，无法继续生图' } }] }, 200),
    },
    {
      name: 'Qwen DashScope 欠费/免费额度用完',
      upstream: { apiUrl: 'https://dashscope.example/api/v1', apiKey: 'sk-test-secret-key-99999' },
      req: { ...baseReq, model: 'qwen-image-2.0' },
      res: () => jsonRes({ code: 'Arrearage', message: 'Access denied, please make sure your account is in good standing.' }, 403),
    },
    {
      name: 'MiniMax 原生 status_code 1008 余额不足',
      upstream: { apiUrl: 'https://minimax.example/v1', apiKey: 'sk-test-secret-key-99999' },
      req: { ...baseReq, model: 'image-01' },
      res: () => jsonRes({ id: 'mm-1', data: null, base_resp: { status_code: 1008, status_msg: 'insufficient balance' } }, 200),
    },
  ]

  for (const item of cases) {
    globalThis.fetch = async () => item.res()
    await assert.rejects(
      generateImage(item.upstream, item.req),
      err => {
        assert.equal(err.code, 'upstream-quota', `${item.name} 应返回 upstream-quota`)
        assert.ok(err.message.startsWith('生图余额不足'), `${item.name} 应以「生图余额不足」开头，实际：${err.message}`)
        assert.ok(!err.message.includes('分析模型额度不足'), `${item.name} 不应混入分析模型字样`)
        assert.ok(!err.message.includes('secret-sig-123'), `${item.name} 不得泄露签名参数`)
        assert.ok(!err.message.includes('sk-live-leakshouldhide123456'), `${item.name} 不得泄露 API Key`)
        return true
      },
    )
  }
})

test('生图通道：普通 429 限流 / 503 overloaded / 529 过载 / Gemini RPM 限流 返回「生图渠道暂时拥挤」，绝不误判为「生图余额不足」', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })

  const baseReq = {
    mode: 'text',
    model: 'gpt-image-2',
    prompt: 'a cute felt cat',
    size: '1:1',
    quality: '1k',
    detail: 'auto',
    n: 1,
  }

  const cases = [
    {
      name: 'HTTP 429 rate_limit_exceeded（无余额词）',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-key', protocol: 'images', channelName: '主渠道' },
      req: baseReq,
      res: () => jsonRes({ error: { code: 'rate_limit_exceeded', message: 'Too many requests, RPM limit reached. Please retry after 15s.' } }, 429),
    },
    {
      name: 'HTTP 503 model is overloaded',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-key', protocol: 'images', channelName: '主渠道' },
      req: baseReq,
      res: () => jsonRes({ error: { message: 'The model is overloaded due to high demand. Please try again later.' } }, 503),
    },
    {
      name: 'HTTP 529 过载',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-key', protocol: 'images', channelName: '主渠道' },
      req: baseReq,
      res: () => jsonRes({ error: { type: 'overloaded_error', message: 'Overloaded' } }, 529),
    },
    {
      name: '中转网关 500 当前分组上游负载已饱和',
      upstream: { apiUrl: 'https://img.example/v1', apiKey: 'sk-test-key', protocol: 'images', channelName: 'TokenFree' },
      req: baseReq,
      res: () => jsonRes({ error: { message: '当前分组上游负载已饱和，请稍后再试' } }, 500),
    },
    {
      name: 'Gemini 原生 429 RESOURCE_EXHAUSTED + RPM 速率限流（无余额/账单词）',
      upstream: { apiUrl: 'https://gemini.example', apiKey: 'AIzaSyTest1234567890abcdefghijk', protocol: 'gemini-native', channelName: '香蕉原生' },
      req: { ...baseReq, model: 'gemini-3.1-flash-image' },
      res: () => jsonRes({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Requests per minute (RPM) rate limit exceeded.' } }, 429),
    },
    {
      name: 'Qwen DashScope Throttling.RateQuota 限流',
      upstream: { apiUrl: 'https://dashscope.example/api/v1', apiKey: 'sk-test-key' },
      req: { ...baseReq, model: 'qwen-image-2.0' },
      res: () => jsonRes({ code: 'Throttling.RateQuota', message: 'Requests rate limit exceeded, please try again later.' }, 429),
    },
  ]

  for (const item of cases) {
    globalThis.fetch = async () => item.res()
    await assert.rejects(
      generateImage(item.upstream, item.req),
      err => {
        assert.notEqual(err.code, 'upstream-quota', `${item.name} 不应返回 upstream-quota`)
        assert.ok(err.message.startsWith('生图渠道暂时拥挤'), `${item.name} 应以「生图渠道暂时拥挤」开头，实际：${err.message}`)
        assert.ok(err.message.includes('稍等 10～30 秒后重试'), `${item.name} 应给出重试等待建议`)
        assert.ok(!err.message.includes('生图余额不足'), `${item.name} 不得误判为生图余额不足`)
        assert.ok(!err.message.includes('分析模型'), `${item.name} 不得混入分析模型文案`)
        return true
      },
    )
  }
})

test('分析模型独立 API（chatComplete / enhancePrompt）：余额不足与拥挤限流准确区分', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })

  const cfg = { apiUrl: 'https://analysis.example/v1', apiKey: 'sk-analysis-secret-123456', model: 'deepseek-chat' }

  const quotaCases = [
    () => jsonRes({ error: { message: 'Insufficient Balance' } }, 402),
    () => jsonRes({ error: { code: 'insufficient_balance', message: 'Your account balance is too low.' } }, 429),
    () => jsonRes({ error: { message: '令牌额度不足，请补充额度' } }, 403),
    () => jsonRes({ error: { status: 'RESOURCE_EXHAUSTED', message: 'Resource has been exhausted.' } }, 429),
  ]

  for (const makeRes of quotaCases) {
    globalThis.fetch = async () => makeRes()
    await assert.rejects(
      chatComplete(cfg, { system: 'test', content: 'hello' }),
      err => err.message.startsWith('分析模型额度不足') && err.message.includes('deepseek-chat') && !err.message.includes('生图余额不足'),
    )
  }

  // enhancePrompt 走 chatComplete，也应命中「分析模型额度不足」
  globalThis.fetch = async () => jsonRes({ error: { message: 'Insufficient Balance' } }, 402)
  await assert.rejects(
    enhancePrompt(cfg, 'felt cat'),
    err => err.message.startsWith('分析模型额度不足') && !err.message.includes('生图余额不足'),
  )

  // 分析模型 429 限流 / 503 繁忙 → 「分析模型暂时拥挤」（绝不误判为额度不足）
  const overloadCases = [
    () => jsonRes({ error: { code: 'rate_limit_exceeded', message: 'Too many requests per minute (RPM)' } }, 429),
    () => jsonRes({ error: { message: 'Server is busy, service temporarily unavailable.' } }, 503),
    () => jsonRes({ error: { message: '当前模型繁忙，请稍后再试' } }, 529),
  ]
  for (const makeRes of overloadCases) {
    globalThis.fetch = async () => makeRes()
    await assert.rejects(
      chatComplete(cfg, { system: 'test', content: 'hello' }),
      err => err.message.startsWith('分析模型暂时拥挤') && err.message.includes('稍等 10～30 秒后重试') && !err.message.includes('分析模型额度不足') && !err.message.includes('生图'),
    )
  }
})

test('宿主默认分析模型（EtsyHostModel）：余额不足与拥挤限流准确区分，且保留原始错误码便于诊断', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'quota-host-model-'))
  t.after(() => rm(root, { recursive: true, force: true }))

  const makeBridge = streamImpl => {
    const bridge = new EtsyHostModel(() => root)
    bridge.attach({
      selection: { currentSelection: () => ({ provider: 'deepseek-account', model: 'deepseek-vision' }) },
      llm: {
        resolveModelInfo: async () => ({ inputModalities: ['text', 'image'] }),
        stream: streamImpl,
      },
      attachments: {
        async saveImage(inputData) {
          return { attachmentId: 'att-1', mediaType: inputData.mediaType, bytes: inputData.data.length, width: 1, height: 1 }
        },
      },
    })
    return bridge
  }

  // 1. finish chunk 报告额度不足
  for (const failure of [
    { code: 'ACCOUNT_QUOTA', message: '账号额度已用完' },
    { code: 'RESOURCE_EXHAUSTED', message: 'Resource has been exhausted' },
    { code: 'insufficient_balance', message: 'Insufficient balance on account' },
  ]) {
    const bridge = makeBridge(async function* () {
      yield { type: 'finish', reason: { kind: 'error', failure } }
    })
    await assert.rejects(
      bridge.complete(bridge.config(), { system: '规划', content: '测试' }),
      err => err.message.startsWith('分析模型额度不足')
        && err.message.includes('deepseek-account/deepseek-vision')
        && err.message.includes(failure.code)
        && !err.message.includes('生图余额不足'),
    )
  }

  // 2. stream 直接抛出 HTTP 402 异常
  {
    const bridge = makeBridge(async function* () {
      const err = new Error('HTTP 402 Payment Required')
      err.status = 402
      throw err
    })
    await assert.rejects(
      bridge.complete(bridge.config(), { system: '规划', content: '测试' }),
      err => err.message.startsWith('分析模型额度不足') && !err.message.includes('生图余额不足'),
    )
  }

  // 3. finish chunk 报告 429 限流 / 503 繁忙 → 「分析模型暂时拥挤」
  for (const failure of [
    { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests, RPM limit exceeded' },
    { code: 'OVERLOADED', message: 'Model is overloaded, server is busy' },
  ]) {
    const bridge = makeBridge(async function* () {
      yield { type: 'finish', reason: { kind: 'error', failure } }
    })
    await assert.rejects(
      bridge.complete(bridge.config(), { system: '规划', content: '测试' }),
      err => err.message.startsWith('分析模型暂时拥挤') && !err.message.includes('分析模型额度不足') && !err.message.includes('生图'),
    )
  }
})

test('EtsyWorkflow 端到端：规划分析额度不足 / 拥挤 vs 生图余额不足 / 拥挤互不混淆，且本地调用上限不误判', async t => {
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })

  // 场景 A：规划阶段分析模型（chatComplete）额度不足 → product.planning.error 明确写「分析模型额度不足」
  {
    const root = await mkdtemp(path.join(tmpdir(), 'quota-e2e-plan-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    globalThis.fetch = async () => jsonRes({ error: { message: 'Insufficient Balance' } }, 402)
    const queue = new GenerationTaskQueue(async () => ({ images: [{ b64: pixel, mime: 'image/png' }] }))
    const workflow = new EtsyWorkflow({
      queue,
      store: new EtsyStore(root),
      models: () => ({ vision: modelConfig, copy: modelConfig }),
      client: createEtsyModels(chatComplete),
    })
    await workflow.ready
    t.after(async () => { workflow.dispose(); await workflow.idle() })
    const created = await workflow.start(input({ count: 1 }), undefined, { creativity: 'balanced' })
    await workflow.idle()
    const done = await workflow.get(created.id)
    assert.equal(done.planning.status, 'failed')
    assert.ok(done.planning.error.startsWith('分析模型额度不足'), `planning.error 应为分析模型额度不足，实际：${done.planning.error}`)
    assert.ok(!done.planning.error.includes('生图余额不足'))
  }

  // 场景 B：规划阶段分析模型 503 拥挤 → product.planning.error 明确写「分析模型暂时拥挤」
  {
    const root = await mkdtemp(path.join(tmpdir(), 'quota-e2e-plan-busy-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    globalThis.fetch = async () => jsonRes({ error: { message: 'Service temporarily unavailable, high demand' } }, 503)
    const queue = new GenerationTaskQueue(async () => ({ images: [{ b64: pixel, mime: 'image/png' }] }))
    const workflow = new EtsyWorkflow({
      queue,
      store: new EtsyStore(root),
      models: () => ({ vision: modelConfig, copy: modelConfig }),
      client: createEtsyModels(chatComplete),
    })
    await workflow.ready
    t.after(async () => { workflow.dispose(); await workflow.idle() })
    const created = await workflow.start(input({ count: 1 }), undefined, { creativity: 'balanced' })
    await workflow.idle()
    const done = await workflow.get(created.id)
    assert.equal(done.planning.status, 'failed')
    assert.ok(done.planning.error.startsWith('分析模型暂时拥挤'), `planning.error 应为分析模型暂时拥挤，实际：${done.planning.error}`)
    assert.ok(!done.planning.error.includes('分析模型额度不足'))
  }

  // 场景 C：生图阶段生图渠道余额不足（走真实 generateImage）→ image.generation.error 明确写「生图余额不足」
  {
    const root = await mkdtemp(path.join(tmpdir(), 'quota-e2e-img-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    globalThis.fetch = async () => jsonRes({ error: { code: 'insufficient_user_quota', message: '用户额度不足' } }, 429)
    const queue = new GenerationTaskQueue(async (req, signal) => generateImage(
      { apiUrl: 'https://img.example/v1', apiKey: 'sk-img-secret', protocol: 'images', channelName: 'TokenFree香蕉' },
      req,
      { signal },
    ))
    const workflow = new EtsyWorkflow({
      queue,
      store: new EtsyStore(root),
      models: () => ({ vision: modelConfig, copy: modelConfig }),
      client: {
        async plan() {
          return {
            name: '测试方案',
            summary: '测试',
            keep: ['主体'],
            uncertainties: [],
            plans: [{
              id: 'plan-1',
              name: '方案1',
              direction: '配色变化',
              changes: ['新配色'],
              prompt: 'A handmade needle felted cat figurine with soft wool texture on neutral studio tabletop.',
            }],
          }
        },
        async vision() { throw new Error('不应执行质检') },
        async copy() { throw new Error('不应执行文案') },
      },
    })
    await workflow.ready
    t.after(async () => { workflow.dispose(); await workflow.idle() })
    const created = await workflow.start(input({ count: 1 }), undefined, { creativity: 'balanced' })
    await workflow.idle()
    const done = await workflow.get(created.id)
    assert.equal(done.planning.status, 'completed')
    assert.equal(done.images[0].generation.status, 'failed')
    assert.ok(done.images[0].generation.error.startsWith('生图余额不足'), `generation.error 应为生图余额不足，实际：${done.images[0].generation.error}`)
    assert.ok(!done.images[0].generation.error.includes('分析模型额度不足'))
  }

  // 场景 D：生图阶段普通 429 限流 → image.generation.error 明确写「生图渠道暂时拥挤」
  {
    const root = await mkdtemp(path.join(tmpdir(), 'quota-e2e-img-busy-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    globalThis.fetch = async () => jsonRes({ error: { code: 'rate_limit_exceeded', message: 'Too many requests (RPM)' } }, 429)
    const queue = new GenerationTaskQueue(async (req, signal) => generateImage(
      { apiUrl: 'https://img.example/v1', apiKey: 'sk-img-secret', protocol: 'images', channelName: 'TokenFree香蕉' },
      req,
      { signal },
    ))
    const workflow = new EtsyWorkflow({
      queue,
      store: new EtsyStore(root),
      models: () => ({ vision: modelConfig, copy: modelConfig }),
    })
    await workflow.ready
    t.after(async () => { workflow.dispose(); await workflow.idle() })
    const created = await workflow.start(input({ count: 1 }))
    await workflow.idle()
    const done = await workflow.get(created.id)
    assert.equal(done.images[0].generation.status, 'failed')
    assert.ok(done.images[0].generation.error.startsWith('生图渠道暂时拥挤'), `generation.error 应为生图渠道暂时拥挤，实际：${done.images[0].generation.error}`)
    assert.ok(!done.images[0].generation.error.includes('生图余额不足'))
  }

  // 场景 E：本地调用次数上限（maxCalls）绝不误判为上游余额不足或上游拥挤
  for (const localMsg of [
    '达到商品调用次数上限',
    '分析调用额度不足',
    '当前项目调用额度已用完，无法分析设定卡',
    '主设计分析调用额度不足',
    '调用额度不足以自动重试，请提高本轮调用上限。',
  ]) {
    assert.equal(classifyUpstreamError({ message: localMsg }), 'other', `本地上限提示不应误判为上游错误：${localMsg}`)
  }

  // 场景 F：辅工作台 generateCreativeListing 分析模型额度不足时，copyStage.error 与抛错均清晰提示「分析模型额度不足」
  {
    const root = await mkdtemp(path.join(tmpdir(), 'quota-e2e-creative-'))
    t.after(() => rm(root, { recursive: true, force: true }))
    globalThis.fetch = async () => jsonRes({ error: { message: '账户余额不足，请充值' } }, 402)
    const queue = new GenerationTaskQueue(async () => ({ images: [{ b64: pixel, mime: 'image/png' }] }))
    const workflow = new EtsyWorkflow({
      queue,
      store: new EtsyStore(root),
      models: () => ({ vision: modelConfig, copy: modelConfig }),
      client: createEtsyModels(chatComplete),
    })
    await workflow.ready
    t.after(async () => { workflow.dispose(); await workflow.idle() })
    const created = await workflow.start({
      requestKey: crypto.randomUUID(),
      facts: { ...facts, confirmed: false },
      generation: { mode: 'edit', model: 'mock-image', prompt: 'hoop', size: '1:1', quality: '1k', detail: 'auto', n: 1, image: pngDataUrl },
      count: 1,
      maxCalls: 4,
      autoCheck: false,
      creative: { kind: 'hoop', hasSubject: true, hasCraft: false, settings: { display: 'single', sizeMode: 'single', fabric: 'linen', bow: 'none', scene: 'wood' } },
    })
    await workflow.idle()
    await assert.rejects(
      workflow.generateCreativeListing(created.id),
      err => err.message.startsWith('分析模型额度不足') && !err.message.includes('生图余额不足'),
    )
    const after = await workflow.get(created.id)
    assert.ok(after.images[0].copyStage.error.startsWith('分析模型额度不足'))
  }
})
