// 模拟分析模型异常，不接入外部模型或真实图片服务。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fixture, input, facts, pixel, modelConfig } from './etsy-fixture.mjs'
import { createEtsyModels, CURRENT_MATERIAL, EtsyHostModel } from '../.etsy-test/host.js'

const image = `data:image/png;base64,${pixel}`
const row = n => ({ name: `设计${n}`, direction: `方向${n}`, changes: ['新配色'], designBrief: `A hand felted cat in a new colour with a carefully sculpted scarf, version ${n}.` })
const valid = n => JSON.stringify({ keep: ['猫'], plans: Array.from({ length: n }, (_, i) => row(i)) })
const plan = (model, count, mode = 'balanced') => model.plan(modelConfig, facts, image, mode, new AbortController().signal,
  { count, references: [{ role: 'subject', note: '', dataUrl: image }], materialPreset: CURRENT_MATERIAL, task: 'redesign', previousDirections: ['旧方向'] })

test('多给时按顺序取足有效方案，跳过缺字段和重复项，原款允许相同方案', async () => {
  const model = createEtsyModels(async () => JSON.stringify({ keep: ['猫'], plans: [null, row(0), row(0), row(1), row(2), row(3), row(4)] }))
  const selected = await plan(model, 4)
  assert.deepEqual(selected.plans.map(x => x.direction), ['方向0', '方向1', '方向2', '方向3'])
  assert.deepEqual(selected.plans.map(x => x.id), ['plan-1', 'plan-2', 'plan-3', 'plan-4'])
  assert.deepEqual((await plan(model, 2, 'preserve')).plans.map(x => x.direction), ['方向0', '方向0'])
})

test('1 到 8 张按数量设置输出上限，第二轮保留避重方向和全部参考', async () => {
  for (let n = 1; n <= 8; n++) {
    const requests = []
    const model = createEtsyModels(async (_, request) => { requests.push(request); return requests.length === 1 ? valid(n - 1) : valid(n) })
    assert.equal((await plan(model, n)).plans.length, n)
    assert.equal(requests.length, 2)
    for (const request of requests) {
      assert.equal(request.maxTokens, n > 4 ? 12000 : n === 4 ? 8000 : 5000)
      assert.match(request.system, /旧方向/)
      assert.ok(request.system.includes('"designBrief":"..."'))
      assert.ok(!request.system.includes('"prompt":"..."'))
      assert.equal(request.content[1].image_url.url, image)
    }
  }
})
test('重试前取消不会再调用分析模型', async () => {
  const controller = new AbortController()
  let calls = 0
  const model = createEtsyModels(async () => { calls++; return valid(2) })
  await assert.rejects(model.plan(modelConfig, facts, image, 'balanced', controller.signal, {
    count: 4, references: [], task: 'redesign', beforeRetry: async () => controller.abort(new Error('已停止')),
  }), /已停止/)
  assert.equal(calls, 1)
})

test('输出错误分类明确，每种最多两次，鉴权和网络错误不自动重试', async () => {
  for (const [answer, pattern] of [[valid(3), /实际返回了 3 个/], ['{"plans":[{"name":"没写完', /截断/], ['请换一张图', /有效的 JSON/], ['{}', /缺少 plans/], ['', /空内容/]]) {
    let calls = 0
    await assert.rejects(plan(createEtsyModels(async () => { calls++; return answer }), 4), pattern)
    assert.equal(calls, 2)
  }
  for (const message of ['HTTP 401', '网络中断', '不支持图片输入']) {
    let calls = 0
    await assert.rejects(plan(createEtsyModels(async () => { calls++; throw new Error(message) }), 4), new RegExp(message))
    assert.equal(calls, 1)
  }
})

test('分析补救分开记账，未通过前不生图，额度紧张时不挤占生图次数', async t => {
  for (const [success, maxCalls, expectedCalls, expectedImages] of [[true, 10, 2, 4], [false, 10, 2, 0], [true, 5, 1, 0]]) {
    const dir = await mkdtemp(path.join(tmpdir(), 'plan-test-'))
    let requests = 0
    const model = createEtsyModels(async () => { assert.equal(f.counts.generation, 0); return valid(++requests === 2 && success ? 4 : 3) })
    const f = fixture(dir, { plan: model.plan })
    t.after(async () => { f.workflow.dispose(); await f.workflow.idle(); await rm(dir, { recursive: true, force: true }) })
    const created = await f.workflow.start(input({ count: 4, maxCalls, autoCheck: false, copyTiming: 'selected' }), undefined, { creativity: 'balanced' })
    await f.workflow.idle()
    const done = await f.workflow.get(created.id)
    assert.equal(requests, expectedCalls)
    assert.equal(done.planning.attempts, requests)
    assert.equal(done.calls.filter(c => c.stage === 'planning').length, requests)
    assert.equal(done.calls[0].status, 'failed')
    assert.equal(f.counts.generation, expectedImages)
    assert.equal(done.planning.status, expectedImages ? 'completed' : 'failed')
    if (maxCalls === 5) assert.match(done.planning.error, /额度不足/)
  }
})

test('宿主明确报告长度上限时，即使局部 JSON 可解析也重新分析一次', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'plan-host-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const bridge = new EtsyHostModel(() => dir)
  let requests = 0
  bridge.attach({ selection: { currentSelection: () => ({ provider: 'test', model: 'vision' }) }, attachments: { saveImage: async () => ({}) },
    llm: { resolveModelInfo: async () => ({ inputModalities: ['image'] }), async *stream() {
      yield { type: 'text-delta', text: valid(4) }
      yield { type: 'finish', reason: { kind: ++requests === 1 ? 'length' : 'stop' } }
    } } })
  const result = await plan(createEtsyModels((_, opts) => bridge.complete(bridge.config(), opts)), 4)
  assert.equal(result.plans.length, 4)
  assert.equal(requests, 2)
})
