import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readdir, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  ImageGenError,
  ImageGenerationRuntime,
  applyRemoteRulePack,
  clearRulePackCache,
  creativeStart,
  defaultPhotography,
  exportProduct,
  imageDataRoot,
  makeEtsyRoutes,
  makeFeltContext,
  productStages,
  resetRulePack,
  selectedCopy,
  setImageDataRoot,
  validateCopy,
  validateQuality,
} from '../.etsy-test/host.js'
import { copyValue, facts, fixture, input, pixel } from './etsy-fixture.mjs'

const pngDataUrl = `data:image/png;base64,${pixel}`
const norm = req => ({ ok: true, request: req })

function unzipEntries(zip) {
  const found = new Map()
  for (let offset = 0; offset + 4 <= zip.length && zip.readUInt32LE(offset) === 0x04034b50;) {
    const size = zip.readUInt32LE(offset + 18)
    const nameLen = zip.readUInt16LE(offset + 26)
    const extraLen = zip.readUInt16LE(offset + 28)
    const start = offset + 30 + nameLen + extraLen
    found.set(zip.subarray(offset + 30, offset + 30 + nameLen).toString('utf8'), zip.subarray(start, start + size).toString('utf8'))
    offset = start + size
  }
  return found
}

function makeCreativeListingCopy(copyFacts, overrides = {}) {
  return validateCopy({
    titles: [
      ['Handmade Wool Felt Embroidery Hoop Wall Art Decor', '核心关键词'],
      ['Custom Pet Portrait Needle Felted Hoop Nursery Decor', '材质工艺'],
      ['Cozy Cotton Linen Framed Wool Art Handmade Wall Hanging', '礼赠场景'],
      ['Artisan Resin Framed Needle Felted Animal Hoop Gift', '手工框架'],
      ['Minimalist Needle Felted Wool Painting Wall Decor', '简洁直给'],
    ].map(([title, strategy]) => ({
      title,
      titleZh: `${strategy}：手工针毡绣绷装饰画`,
      strategy,
      explanationZh: `突出${strategy}`,
      keywords: ['felt hoop'],
    })),
    description: 'Handmade needle felted wool wall hanging crafted on woven cotton linen with a vintage resin display frame.',
    sellingPoints: ['Needle felted wool artwork', 'Woven cotton linen backing'],
    tags: [
      'felt hoop art', 'wool painting', 'nursery decor', 'pet portrait',
      'wall hanging', 'handmade gift', 'needle felted', 'cottage decor',
      'embroidery hoop', 'animal wall art', 'baby room art', 'cozy home', 'custom pet art',
    ],
    factsUsed: { name: copyFacts.name },
    humanConfirmation: ['请核对实际尺寸与发货周期'],
    ...overrides,
  }, copyFacts)
}

test('B7：羊毛毡热更规则包在 ImageGenerationRuntime 重组后保留并真实发往上游', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'p0-b7-rulepack-'))
  const prevRoot = imageDataRoot()
  setImageDataRoot(dir)
  clearRulePackCache()
  t.after(async () => {
    resetRulePack('felt')
    clearRulePackCache()
    setImageDataRoot(prevRoot)
    await rm(dir, { recursive: true, force: true })
  })

  await applyRemoteRulePack('felt', {
    localPack: {
      schema: 1,
      workroom: 'felt',
      ruleVersion: 'needle_felt_v2_1',
      updatedAt: '2026-12-30T12:00:00Z',
      summary: '羊毛毡热更测试条款',
      promptAppendix: 'FELT_HOTFIX_GLOBAL: Keep short dense fibers crisp.',
      sceneAppendices: {
        'natural-tabletop': 'FELT_HOTFIX_TABLE: Keep subtle oak grain matte.',
      },
    },
  })

  const outbound = []
  const history = []
  const runtime = new ImageGenerationRuntime(
    () => ({
      defaultChannelId: 'sub',
      channels: [{
        id: 'sub',
        name: '模拟订阅渠道',
        apiKey: '',
        apiUrl: '',
        apiUrlFull: false,
        preset: '',
        auth: 'subscription',
        subscription: 'google-sub',
        models: [{ alias: 'felt-model', id: 'gemini-3-pro-image' }],
      }],
    }),
    { append: async entry => { history.push(entry); return [] } },
    { generate: async req => { outbound.push(req); return [{ b64_json: pixel }] } },
  )

  const feltContext = makeFeltContext({
    basePrompt: 'Needle-felted red scarf cat figurine.',
    stage: 'generation',
    task: 'redesign',
    photography: defaultPhotography(),
  })
  const result = await runtime.run({
    ...input().generation,
    channelId: 'sub',
    model: 'felt-model',
    feltContext,
  })

  assert.equal(outbound.length, 1)
  assert.match(outbound[0].prompt, /\[RULE_PACK needle_felt_v2_1\]/)
  assert.match(outbound[0].prompt, /FELT_HOTFIX_GLOBAL: Keep short dense fibers crisp\./)
  assert.match(outbound[0].prompt, /FELT_HOTFIX_TABLE: Keep subtle oak grain matte\./)
  assert.equal(result.visualRules.prompt, outbound[0].prompt)
  assert.equal(history[0].prompt, outbound[0].prompt)
})

test('B8-a：免费重下成功后复位被 skipped 的下游质检与文案并正常跑通', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b8-resume-'))
  let redownloadCalls = 0
  const f = fixture(root, {
    generate: async () => {
      throw new ImageGenError(
        '图床拉取超时，可点免费重下',
        'image-download-failed',
        { url: 'https://img.example.invalid/signed.png?sig=1', apiUrl: 'https://api.example.invalid', apiKey: 'sk-x' },
      )
    },
    redownload: async (_entry, signal) => {
      redownloadCalls++
      assert.ok(signal instanceof AbortSignal, '必须向 redownload 传入 AbortSignal')
      return { b64: pixel, mime: 'image/png' }
    },
  })
  await f.workflow.ready
  t.after(async () => { f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  const started = await f.workflow.start(input({ count: 1, autoCheck: true, copyTiming: 'all' }), undefined, { creativity: 'balanced' })
  await f.workflow.idle()
  const failed = await f.workflow.get(started.id)
  const img = failed.images[0]
  assert.equal(img.generation.status, 'failed')
  assert.equal(img.quality.status, 'skipped')
  assert.equal(img.copyStage.status, 'skipped')
  assert.equal(img.generation.redownloadAvailable, true)
  assert.equal(f.counts.quality, 0)
  assert.equal(f.counts.copy, 0)

  await f.workflow.redownloadImage(started.id, img.id)
  await f.workflow.idle()
  const recovered = await f.workflow.get(started.id)
  assert.equal(redownloadCalls, 1)
  assert.equal(f.counts.generation, 1, '免费重下不得再次发起付费生图')
  assert.equal(recovered.images[0].generation.status, 'completed')
  assert.equal(recovered.images[0].quality.status, 'completed')
  assert.equal(recovered.images[0].copyStage.status, 'completed')
  assert.equal(f.counts.quality, 1)
  assert.equal(f.counts.copy, 1)
})

test('B8-b：免费重下期间取消可中止信号且延迟返回绝不覆盖已取消状态', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b8-cancel-'))
  let entered, release, seenSignal
  const enteredPromise = new Promise(resolve => { entered = resolve })
  const gate = new Promise(resolve => { release = resolve })
  const f = fixture(root, {
    generate: async () => {
      throw new ImageGenError(
        '图床拉取超时',
        'image-download-failed',
        { url: 'https://img.example.invalid/a.png', apiUrl: 'https://api.example.invalid', apiKey: 'sk-x' },
      )
    },
    redownload: async (_entry, signal) => {
      seenSignal = signal
      entered()
      await gate
      return { b64: pixel, mime: 'image/png' }
    },
  })
  await f.workflow.ready
  t.after(async () => { release?.(); f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  const started = await f.workflow.start(input({ count: 1, autoCheck: true }))
  await f.workflow.idle()
  const imgId = (await f.workflow.get(started.id)).images[0].id
  const inflight = f.workflow.redownloadImage(started.id, imgId)
  await enteredPromise

  await f.workflow.cancel(started.id)
  assert.equal(seenSignal.aborted, true, 'cancel() 必须中止在途免费重下信号')
  release()
  await inflight
  await f.workflow.idle()

  const after = await f.workflow.get(started.id)
  assert.equal(after.cancelled, true)
  assert.equal(after.images[0].generation.status, 'cancelled')
  assert.equal(after.images[0].files.length, 0)
  assert.equal(f.counts.quality, 0)
  assert.equal(f.counts.copy, 0)
})

test('B8-c：免费重下 store.save 抛错时回滚 item.files 并清理孤儿图片文件', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b8-rollback-'))
  const f = fixture(root, {
    generate: async () => {
      throw new ImageGenError(
        '图床拉取超时',
        'image-download-failed',
        { url: 'https://img.example.invalid/b.png', apiUrl: 'https://api.example.invalid', apiKey: 'sk-x' },
      )
    },
    redownload: async () => ({ b64: pixel, mime: 'image/png' }),
  })
  await f.workflow.ready
  t.after(async () => { f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  const started = await f.workflow.start(input({ count: 1, autoCheck: false }))
  await f.workflow.idle()
  const before = await f.workflow.get(started.id)
  const imgId = before.images[0].id
  const filesBefore = (await readdir(path.join(root, started.id))).sort()

  const realSave = f.workflow.store.save.bind(f.workflow.store)
  let injectOnce = true
  f.workflow.store.save = async (product, opts) => {
    if (injectOnce && product.images.some(row => row.id === imgId && row.generation.status === 'completed')) {
      injectOnce = false
      throw new Error('注入写盘失败：ENOSPC')
    }
    return realSave(product, opts)
  }

  const after = await f.workflow.redownloadImage(started.id, imgId)
  assert.equal(after.images[0].generation.status, 'failed')
  assert.deepEqual(after.images[0].files, [], '落盘失败必须回滚 item.files')
  assert.equal(after.images[0].generation.redownloadAvailable, true, '落盘失败时保留重下句柄供稍后重试')
  const filesAfter = (await readdir(path.join(root, started.id))).sort()
  assert.deepEqual(filesAfter, filesBefore, '不得在商品目录残留孤儿图片文件')
})

test('B9：羊毛毡 A/B 对比共用 plans[0] 且重试保模型 B；4 场景套图重试保单槽摄影；精修重试补 identityCard', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b9-ab-suite-'))
  const seenGen = []
  let failOnceOnModelB = true
  let failSuiteSlot1 = true
  let failRevisedOnce = true
  const f = fixture(root, {
    plan: async (_config, _facts, _image, _creativity, _signal, opts) => ({
      name: '共享方案测试',
      summary: 'A/B 与套图测试',
      keep: ['保持主体轮廓'],
      uncertainties: [],
      plans: Array.from({ length: opts?.count ?? 2 }, (_, idx) => ({
        id: `plan-${idx + 1}`,
        name: `方案${idx + 1}`,
        direction: `方向${idx + 1}`,
        changes: [`变化${idx + 1}`],
        prompt: idx === 0
          ? 'PLAN_ONE_SHARED_MARKER handcrafted needle-felted wool ornament with crisp proportions.'
          : 'PLAN_TWO_FORBIDDEN_MARKER completely different figurine design variation.',
        designBrief: idx === 0
          ? 'PLAN_ONE_SHARED_MARKER handcrafted needle-felted wool ornament with crisp proportions.'
          : 'PLAN_TWO_FORBIDDEN_MARKER completely different figurine design variation.',
        feltProfile: { productForm: idx === 0 ? 'ornament' : 'figurine', scene: idx === 0 ? 'christmas' : 'autumn' },
      })),
    }),
    generate: async req => {
      seenGen.push(req)
      if (req.model === 'model-b' && failOnceOnModelB) {
        failOnceOnModelB = false
        throw new Error('模拟模型 B 首跑失败')
      }
      const preset = req.feltContext?.photography?.photography_preset ?? req.photography?.photography_preset
      if (preset === 'soft-grey-felt' && failSuiteSlot1) {
        failSuiteSlot1 = false
        throw new Error('模拟套图槽位 1 失败')
      }
      if (req.prompt.includes('把帽子调小一点') && failRevisedOnce) {
        failRevisedOnce = false
        throw new Error('模拟精修首跑失败')
      }
      return { images: [{ b64: pixel, mime: 'image/png' }] }
    },
  })
  await f.workflow.ready

  const channels = [
    { id: 'ch-a', models: [{ alias: 'model-a', id: 'upstream-a' }] },
    { id: 'ch-b', models: [{ alias: 'model-b', id: 'upstream-b' }] },
  ]
  const routes = makeEtsyRoutes({
    workflow: f.workflow,
    guard: () => true,
    parse: body => body,
    normalize: req => {
      const ch = channels.find(c => c.id === req.channelId) ?? channels[0]
      const m = ch.models.find(x => x.alias === req.model) ?? ch.models[0]
      return { ok: true, request: { ...req, channelId: ch.id, model: m.alias, upstream: m.id } }
    },
  })
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname
    const route = routes.find(r => r.path === pathname)
    if (!route) return res.writeHead(404).end()
    await route.handler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    f.workflow.dispose()
    await f.workflow.idle()
    await rm(root, { recursive: true, force: true })
  })
  const base = `http://127.0.0.1:${server.address().port}/api/dsh-imagegen/etsy`
  const post = async (endpoint, body) => {
    const res = await fetch(`${base}/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const json = await res.json()
    if (!json.ok) throw new Error(json.message)
    return json.value
  }

  // 1) A/B 双模型对比：两槽持久化 sharedPlan=true，统一用 plan-1，模型 B 重试不退化为模型 A
  const ab = await post('reference', {
    requestKey: 'ab-compare-001',
    count: 2,
    autoCheck: false,
    copyTiming: 'selected',
    maxCalls: 30,
    batchMode: 'ab-compare',
    image: pngDataUrl,
    generation: { channelId: 'ch-a', model: 'model-a', quality: '2k' },
    compareModelA: { channelId: 'ch-a', model: 'model-a' },
    compareModel: { channelId: 'ch-b', model: 'model-b' },
  })
  await f.workflow.idle()
  const abState = await f.workflow.get(ab.id)
  assert.equal(abState.images[0].sharedPlan, true)
  assert.equal(abState.images[1].sharedPlan, true)
  assert.equal(abState.images[0].planId, 'plan-1')
  assert.equal(abState.images[1].planId, 'plan-1')
  assert.equal(abState.images[1].generation.status, 'failed')
  assert.equal(seenGen.length, 2)
  assert.equal(seenGen[0].model, 'model-a')
  assert.equal(seenGen[1].model, 'model-b')
  assert.match(seenGen[0].prompt, /PLAN_ONE_SHARED_MARKER/)
  assert.match(seenGen[1].prompt, /PLAN_ONE_SHARED_MARKER/)
  assert.doesNotMatch(seenGen[1].prompt, /PLAN_TWO_FORBIDDEN_MARKER/)

  // 不带覆盖参数重试模型 B（走 /retry 路由仅传 quality='4k'）
  await post('retry', { id: ab.id, stage: 'generation', imageId: abState.images[1].id, generation: { quality: '4k' } })
  await f.workflow.idle()
  const retriedB = seenGen.at(-1)
  assert.equal(retriedB.model, 'model-b', '重试模型 B 不得退化为模型 A')
  assert.equal(retriedB.channelId, 'ch-b')
  assert.equal(retriedB.quality, '4k')
  assert.match(retriedB.prompt, /PLAN_ONE_SHARED_MARKER/)
  assert.doesNotMatch(retriedB.prompt, /PLAN_TWO_FORBIDDEN_MARKER/)

  // 2) 4 场景套图单槽失败重试保留单槽 photography
  const suite = await post('reference', {
    requestKey: 'felt-suite-001',
    count: 2,
    autoCheck: false,
    copyTiming: 'selected',
    maxCalls: 30,
    batchMode: 'suite',
    suiteScenes: ['white-studio', 'soft-grey-felt'],
    image: pngDataUrl,
    generation: { channelId: 'ch-a', model: 'model-a', quality: '2k' },
  })
  await f.workflow.idle()
  const suiteState = await f.workflow.get(suite.id)
  assert.equal(suiteState.images[1].generation.status, 'failed')
  await f.workflow.retry(suite.id, 'generation', suiteState.images[1].id)
  await f.workflow.idle()
  const retriedSuiteSlot = seenGen.at(-1)
  assert.equal(retriedSuiteSlot.photography.photography_preset, 'soft-grey-felt')

  // 3) 精修图首跑失败后重试，仍补回 Current identity card
  await f.workflow.confirmDesign(ab.id, abState.images[0].id, '固定红围巾细节')
  await f.workflow.idle()
  const withDesign = await f.workflow.get(ab.id)
  assert.ok(withDesign.finalDesigns?.[0]?.spec)
  await f.workflow.revise(ab.id, '把帽子调小一点', withDesign.request, abState.images[0].id)
  await f.workflow.idle()
  const afterReviseFail = await f.workflow.get(ab.id)
  const failedRev = afterReviseFail.images.find(img => img.editInstruction === '把帽子调小一点')
  assert.equal(failedRev.generation.status, 'failed')
  await f.workflow.retry(ab.id, 'generation', failedRev.id)
  await f.workflow.idle()
  const retriedRevReq = seenGen.at(-1)
  assert.match(retriedRevReq.prompt, /Current identity card:/)
  assert.match(retriedRevReq.prompt, /红围巾小猫主设计/)
})

test('B10：质检排队期间取消并立即重试，单图仅执行一次视觉质检不双扣费', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b10-quality-mutex-'))
  let blockingEntered = 0
  let targetVisionCalls = 0
  let releaseBlocker
  const blocker = new Promise(resolve => { releaseBlocker = resolve })

  const f = fixture(root, {
    vision: async (config, fFacts, _img, refs, _siblings, signal) => {
      if (fFacts.name === 'Blocker Product') {
        blockingEntered++
        await blocker
        if (signal.aborted) throw signal.reason ?? new Error('aborted')
      } else if (fFacts.name === 'Target Product') {
        targetVisionCalls++
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      return validateQuality({ status: 'PASS', summary: '通过', issues: [], uncertainties: [] }, fFacts, refs.length > 0, config.model)
    },
  })
  await f.workflow.ready
  t.after(async () => { releaseBlocker?.(); f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  // 项目 A 的 4 张图占满后台 4 并发质检槽位
  await f.workflow.start(input({ count: 4, autoCheck: true, maxCalls: 30, facts: { ...facts, name: 'Blocker Product' } }))
  for (let i = 0; i < 200 && blockingEntered < 4; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.equal(blockingEntered, 4, '应先占满 4 个后台质检并发槽')

  // 项目 B 完成生图后，其质检闭包进入 this.pending 排队（尚未真正执行）
  const targetProj = await f.workflow.start(input({ count: 1, autoCheck: true, maxCalls: 20, facts: { ...facts, name: 'Target Product' } }))
  let targetMid
  for (let i = 0; i < 200; i++) {
    targetMid = await f.workflow.get(targetProj.id)
    if (targetMid.images[0].generation.status === 'completed' && targetMid.images[0].quality.status === 'running') break
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  const targetImg = targetMid.images[0]
  assert.equal(targetImg.generation.status, 'completed')
  assert.equal(targetMid.calls.filter(c => c.stage === 'quality').length, 0, '此时项目 B 质检应仍在队列中排队')

  // 排队期间取消项目 B 并立刻重试，队列内同时存在新旧两个指向同图的 quality 闭包
  await f.workflow.cancel(targetProj.id)
  await f.workflow.retry(targetProj.id, 'quality', targetImg.id)
  releaseBlocker()
  await f.workflow.idle()

  const final = await f.workflow.get(targetProj.id)
  const qualityCalls = final.calls.filter(c => c.stage === 'quality' && c.target === targetImg.id)
  assert.equal(qualityCalls.length, 1, '取消+立即重试绝不能对同一图片产生并发双扣费质检')
  assert.equal(targetVisionCalls, 1, '目标图片视觉模型只能被调用一次')
  assert.equal(final.images[0].quality.status, 'completed')
})

test('B11：generateCreativeListing 接入账本/互斥/取消、去除虚假材质硬编码，且导出 ZIP 写入文案', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b11-creative-listing-'))
  const capturedFacts = []
  let copyEntered, copyRelease, seenSignal
  let shouldGate = true
  const enteredPromise = new Promise(resolve => { copyEntered = resolve })
  const gate = new Promise(resolve => { copyRelease = resolve })

  const f = fixture(root, {
    copy: async (_config, copyFacts, signal) => {
      capturedFacts.push(structuredClone(copyFacts))
      seenSignal = signal
      if (shouldGate) {
        copyEntered()
        await gate
        if (signal.aborted) throw signal.reason ?? new Error('aborted')
      }
      return makeCreativeListingCopy(copyFacts)
    },
  })
  await f.workflow.ready
  t.after(async () => { copyRelease?.(); f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  // 1) 绣绷工作台：在途互斥、取消支持、如实材质、预算上限与 ZIP 导出
  const hoopStart = creativeStart({
    kind: 'hoop',
    requestKey: 'hoop-b11-001',
    generation: { model: 'mock-image', channelId: 'mock', quality: '2k' },
    subject: pngDataUrl,
    settings: { shape: 'oval', fabric: 'sage-plaid', bow: 'linen', scene: 'wood', count: 1 },
  }, norm)
  const hoopProj = await f.workflow.start(hoopStart)
  await f.workflow.idle()
  const img0 = (await f.workflow.get(hoopProj.id)).images[0]

  const firstCall = f.workflow.generateCreativeListing(hoopProj.id, img0.id)
  await enteredPromise
  // 并发双击必须被互斥拒绝，且运行中禁止删除项目
  await assert.rejects(f.workflow.generateCreativeListing(hoopProj.id, img0.id), /正在生成/)
  await assert.rejects(f.workflow.remove(hoopProj.id), /尚未结束/)
  // cancel() 必须中止在途文案请求且不落盘 creativeCopies
  await f.workflow.cancel(hoopProj.id)
  assert.equal(seenSignal.aborted, true)
  copyRelease()
  await assert.rejects(firstCall)
  const afterCancel = await f.workflow.get(hoopProj.id)
  assert.equal(afterCancel.creativeCopies?.[img0.id], undefined)
  assert.ok(afterCancel.calls.some(c => c.stage === 'copy' && c.target === img0.id && c.status === 'cancelled'))

  // 正常生成绣绷文案
  shouldGate = false
  const withListing = await f.workflow.generateCreativeListing(hoopProj.id, img0.id)
  const hoopFacts = capturedFacts.at(-1)
  assert.doesNotMatch(hoopFacts.materials, /\b(?:bamboo|silk|wood)\b/i, '绣绷不得硬编码 bamboo/silk/wood')
  assert.match(hoopFacts.materials, /resin/)
  assert.throws(() => makeCreativeListingCopy(hoopFacts, { description: 'Framed in natural bamboo hoop with silk bow.' }), /竹纤维|丝/)
  assert.ok(withListing.calls.some(c => c.stage === 'copy' && c.target === img0.id && c.status === 'completed'))
  assert.ok(selectedCopy(withListing), 'selectedCopy 必须兼容读取 creativeCopies')

  // 锁定预算后再次请求被 maxCalls 拦截
  await f.workflow.updateBudget(hoopProj.id, withListing.calls.length)
  await assert.rejects(f.workflow.generateCreativeListing(hoopProj.id, img0.id), /上限/)

  // 导出 ZIP 必须完整写入英文标题与 13 标签
  const zip = await exportProduct(withListing, f.workflow.store)
  const files = unzipEntries(zip)
  assert.match(files.get('listing.txt'), /Handmade Wool Felt Embroidery Hoop Wall Art Decor/)
  assert.match(files.get('listing.txt'), /felt hoop art/)
  assert.equal(files.get(`listings/${img0.id}.txt`), files.get('listing.txt'))
  assert.match(files.get('review-notes.txt'), /人工核对/)

  // 2) 贴纸工作台：不得硬编码「防水」或 confirmed: true，防水宣称被事实校验拦截
  const reorderStart = creativeStart({
    kind: 'reorder',
    requestKey: 'reorder-b11-001',
    generation: { model: 'mock-image', channelId: 'mock', quality: '2k' },
    batch: [{ fileName: 'sheet.png', engine: 'local-rows', subject: pngDataUrl, localResult: pngDataUrl, count: 12 }],
  }, norm)
  const reorderProj = await f.workflow.start(reorderStart)
  await f.workflow.idle()
  const reorderImg = (await f.workflow.get(reorderProj.id)).images[0]
  await assert.rejects(f.workflow.generateCreativeListing(reorderProj.id, reorderImg.id), /与已确认材料不一致|未经确认/)
  const reorderFacts = capturedFacts.at(-1)
  assert.equal(reorderFacts.confirmed, false)
  assert.doesNotMatch(reorderFacts.requirements, /防水/)
  assert.throws(() => validateCopy({
    ...copyValue(reorderFacts),
    titles: [
      ['Cute Cat Sticker Sheet Pack Decor', '核心'],
      ['Illustrated Animal Sticker Set Planner', '用途'],
      ['Kawaii Cat Die Cut Stickers Pack', '风格'],
      ['Colorful Cat Laptop Sticker Sheet', '场景'],
      ['Playful Kitten Sticker Collection Pack', '简洁'],
    ].map(([title, strategy]) => ({ title, titleZh: '猫咪贴纸', strategy, explanationZh: strategy, keywords: ['stickers'] })),
    description: 'Waterproof die-cut cat sticker pack for laptops.',
    tags: ['cat stickers'],
  }, reorderFacts), /防水/)
})

test('B12：贴纸批量入库中途报错与 revise 角度图校验失败不遗留永久僵尸 queued', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'p0-b12-zombie-'))
  const f = fixture(root)
  await f.workflow.ready
  t.after(async () => { f.workflow.dispose(); await f.workflow.idle(); await rm(root, { recursive: true, force: true }) })

  // 1) reorderBatch 第 2 个槽位 localResult 损坏抛错时，剩余槽位全部结算为 failed/skipped，项目可正常删除
  await assert.rejects(f.workflow.start({
    creative: { kind: 'reorder', batch: [{ fileName: 'a.png', engine: 'local-rows' }, { fileName: 'b.png', engine: 'local-rows' }, { fileName: 'c.png', engine: 'ai' }] },
    requestKey: 'reorder-b12-fail',
    facts,
    generation: { ...input().generation, prompt: 'reorder' },
    count: 3,
    maxCalls: 6,
    autoCheck: false,
    reorderBatch: [
      { fileName: 'a.png', engine: 'local-rows', subject: pngDataUrl, localResult: pngDataUrl },
      { fileName: 'b.png', engine: 'local-rows', subject: pngDataUrl, localResult: 'data:image/png;base64,not-a-valid-png' },
      { fileName: 'c.png', engine: 'ai', subject: pngDataUrl, generation: { ...input().generation, prompt: 'reorder c' } },
    ],
  }))
  const reorderList = await f.workflow.list('reorder')
  assert.equal(reorderList.length, 1)
  assert.ok(!productStages(reorderList[0]).some(s => ['queued', 'running'].includes(s.status)), '不得遗留 queued/running 僵尸任务')
  assert.equal(reorderList[0].images[0].generation.status, 'completed')
  assert.equal(reorderList[0].images[1].generation.status, 'failed')
  assert.equal(reorderList[0].images[2].generation.status, 'failed')
  await f.workflow.configureModels(async () => {})
  await f.workflow.remove(reorderList[0].id)

  // 2) revise() 角度图缺少主设计时抛错且不提前 push 僵尸 queued，也不篡改 cancelled
  const p = await f.workflow.start(input({ count: 1, autoCheck: false, maxCalls: 20 }))
  await f.workflow.idle()
  await f.workflow.cancel(p.id)
  const file = path.join(root, p.id, 'product.json')
  const saved = JSON.parse(await readFile(file, 'utf8'))
  saved.images.push({
    id: 'orphan-view-img',
    kind: 'view',
    finalDesignId: 'missing-design-id',
    angle: 'left',
    files: [saved.images[0].files[0]],
    generation: { status: 'completed', attempts: 1 },
    quality: { status: 'completed', attempts: 1 },
    copyStage: { status: 'skipped', attempts: 0 },
  })
  await writeFile(file, JSON.stringify(saved))
  f.workflow.dispose()

  const reloaded = fixture(root)
  t.after(async () => { reloaded.workflow.dispose(); await reloaded.workflow.idle() })
  await reloaded.workflow.ready
  const beforeRevise = await reloaded.workflow.get(p.id)
  await assert.rejects(
    reloaded.workflow.revise(p.id, '微调左侧轮廓', beforeRevise.request, 'orphan-view-img'),
    /主设计不存在/,
  )
  const afterRevise = await reloaded.workflow.get(p.id)
  assert.equal(afterRevise.images.length, beforeRevise.images.length, '校验失败不得提前 push 新图片')
  assert.equal(afterRevise.cancelled, true, '校验失败不得提前重置 cancelled')
  assert.ok(!productStages(afterRevise).some(s => ['queued', 'running'].includes(s.status)))
  await reloaded.workflow.configureModels(async () => {})
  await reloaded.workflow.remove(p.id)
})

test('S5 协同：/rule-packs-apply 拒绝空包、坏格式与低于内置版本的 localPack 降级安装', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'p0-s5-route-'))
  const prevRoot = imageDataRoot()
  setImageDataRoot(dir)
  clearRulePackCache()
  const f = fixture(path.join(dir, 'products'))
  await f.workflow.ready
  const routes = makeEtsyRoutes({
    workflow: f.workflow,
    guard: () => true,
    parse: body => body,
    normalize: req => ({ ok: true, request: req }),
  })
  const server = createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname
    const route = routes.find(r => r.path === pathname)
    if (!route) return res.writeHead(404).end()
    await route.handler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    f.workflow.dispose()
    resetRulePack('leather')
    clearRulePackCache()
    setImageDataRoot(prevRoot)
    await rm(dir, { recursive: true, force: true })
  })
  const applyUrl = `http://127.0.0.1:${server.address().port}/api/dsh-imagegen/etsy/rule-packs-apply`
  const callApply = async body => {
    const res = await fetch(applyUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return res.json()
  }

  const badType = await callApply({ workroom: 'leather', localPack: 'invalid' })
  assert.equal(badType.ok, false)

  const emptyPack = await callApply({
    workroom: 'leather',
    localPack: { schema: 1, workroom: 'leather', ruleVersion: 'leather_rules_v2_5', updatedAt: '2026-12-30T12:00:00Z', summary: '空规则包' },
  })
  assert.equal(emptyPack.ok, false)
  assert.match(emptyPack.message, /缺少有效/)

  const downgrade = await callApply({
    workroom: 'leather',
    localPack: {
      schema: 1,
      workroom: 'leather',
      ruleVersion: 'leather_rules_v1_1',
      updatedAt: '2026-12-30T12:00:00Z',
      summary: '试图降级到旧版',
      promptAppendix: 'OLD_RULE',
    },
  })
  assert.equal(downgrade.ok, false)
  assert.match(downgrade.message, /降级/)

  const upgrade = await callApply({
    workroom: 'leather',
    localPack: {
      schema: 1,
      workroom: 'leather',
      ruleVersion: 'leather_rules_v2_5',
      updatedAt: '2026-12-30T12:00:00Z',
      summary: '合法升级包',
      promptAppendix: 'LEATHER_UPGRADE_RULE',
    },
  })
  assert.equal(upgrade.ok, true)
  assert.equal(upgrade.value.applied.ruleVersion, 'leather_rules_v2_5')
})
