import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { makeRoutes } from '../.etsy-test/host.js'
import { fixture, pixel } from './etsy-fixture.mjs'

const photo = 'data:image/png;base64,' + pixel
const generation = { channelId: 'test', model: 'studio-model', quality: '2k' }
const hoop = () => ({ kind: 'hoop', requestKey: crypto.randomUUID(), generation, subject: photo,
  settings: { shape: 'oval', fabric: 'blue-stripe', bow: 'crochet', scene: 'hand', name: 'Rio', count: 2 } })
const reorder = () => ({ kind: 'reorder', requestKey: crypto.randomUUID(), generation, subject: photo, ratio: '3:2' })
async function setup(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'studio-job-'))
  const seen = []
  const f = fixture(root, { generate: async req => { seen.push(req); return { images: [{ b64: pixel, mime: 'image/png' }] } }, ...options })
  const channels = [{ id: 'test', name: '本地测试', apiKey: 'no-external-service', models: [{ alias: generation.model, id: 'upstream-studio-model' }] }]
  const routes = makeRoutes({ etsy: f.workflow, settings: { describe: () => [] }, runtime: { queue: f.queue },
    resolveChannels: () => ({ channels, defaultChannelId: 'test' }) })
  const server = createServer(async (req, res) => {
    const route = routes.find(row => row.kind === 'exact' && row.path === req.url)
    if (!route) return res.writeHead(404).end()
    await route.handler(req, res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    f.workflow.dispose()
    await rm(root, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const post = async (name, body = {}) => {
    const res = await fetch(origin + '/api/dsh-imagegen/etsy/' + name, { method: 'POST',
      headers: { 'content-type': 'application/json', origin, referer: origin + '/' }, body: JSON.stringify(body) })
    const json = await res.json()
    if (!json.ok) throw Error(json.message || json.error)
    return json.value
  }
  const start = body => post('creative-start', body)
  return { ...f, post, start, seen, root }
}

test('绣绷从共享渠道提交，固定选材、图片用途、张数，不附加羊毛毡摄影、规划或文案', async t => {
  const f = await setup(t)
  const body = { ...hoop(), craft: photo, count: 8, prompt: 'ignored-unsafe-override' }
  const [a, b] = await Promise.all([f.start(body), f.start(body)])
  assert.equal(a.id, b.id)
  await f.workflow.idle()
  assert.equal(f.seen.length, 2)
  assert.deepEqual(f.counts, { generation: 2, quality: 0, copy: 0 })
  for (const req of f.seen) {
    assert.equal(req.n, 1); assert.equal(req.mode, 'edit'); assert.equal(req.image, photo); assert.deepEqual(req.images, [photo])
    assert.equal(req.feltContext, undefined); assert.equal(req.upstream, 'upstream-studio-model')
    assert.equal(req.channelId, 'test'); assert.equal(req.quality, '2k')
    assert.match(req.prompt, /Image 2 is a craft reference/); assert.match(req.prompt, /crocheted/); assert.match(req.prompt, /indigo-blue/)
    assert.doesNotMatch(req.prompt, /ignored-unsafe-override/)
  }
  const project = await f.post('get', { id: a.id })
  assert.equal(project.creative.settings.name, 'Rio'); assert.equal(project.referenceFiles.length, 2)
  assert.ok(project.images.every(i => i.files.length && i.metadata && i.quality.status === 'skipped'))
  assert.equal(project.copyStage.status, 'skipped'); assert.equal(project.options.maxCalls, 2)
  const saved = await readFile(join(f.root, a.id, 'product.json'), 'utf8')
  assert.ok(!saved.includes('no-external-service') && !saved.includes('data:image/'))
})
test('排序原图与绣绷独立存档，排序只发送一张合图，保留画幅，不进入毛毡逻辑', async t => {
  const f = await setup(t)
  const input = reorder()
  await f.start(input); await f.start({ ...hoop(), settings: { count: 1 } })
  await f.workflow.idle()
  const first = f.seen[0]
  assert.equal(first.size, '3:2'); assert.equal(first.image, photo); assert.equal(first.images, undefined)
  assert.match(first.prompt, /Rearrange/); assert.doesNotMatch(first.prompt, /felt|wool|embroidery/i)
  assert.deepEqual(f.counts, { generation: 2, quality: 0, copy: 0 })
  assert.equal((await f.post('list')).length, 0); assert.equal((await f.workflow.list()).length, 2)
  for (const kind of ['hoop', 'reorder']) {
    const list = await f.post('creative-list', { kind })
    assert.equal(list.length, 1); assert.equal(list[0].creative.kind, kind)
  }
  f.workflow.dispose()
  const again = fixture(f.root)
  try {
    await again.workflow.ready
    assert.equal((await again.workflow.list('hoop')).length, 1)
    assert.equal((await again.workflow.list('reorder')).length, 1)
    assert.equal(again.counts.generation, 0)
  } finally { again.workflow.dispose() }
})
test('无主体图时支持文字设计和只带工艺样图，图片编号保持正确', async t => {
  const f = await setup(t)
  for (const craft of [undefined, photo]) await f.start({ ...hoop(), subject: undefined, craft, settings: { notes: '侧身小鸭子', count: 1 } })
  await f.workflow.idle()
  assert.equal(f.seen[0].mode, 'text'); assert.equal(f.seen[1].mode, 'edit')
  assert.equal(f.seen[1].image, photo); assert.match(f.seen[1].prompt, /Image 1 is a craft reference/)
  assert.ok(f.seen.every(req => req.prompt.includes('侧身小鸭子')))
})
test('无效合图、非法张数和过期渠道均不调用模型', async t => {
  const f = await setup(t)
  for (const body of [
    { ...reorder(), subject: undefined }, { ...reorder(), craft: photo }, { ...reorder(), ratio: '2:999' },
    { ...hoop(), subject: undefined }, { ...hoop(), subject: 'data:image/jpeg;base64,' + pixel },
    { ...hoop(), settings: { count: 6 } }, { ...hoop(), generation: { ...generation, channelId: 'removed' } },
    { ...hoop(), generation: { ...generation, model: 'missing' } }, { ...hoop(), kind: 'thirdparty' },
  ]) await assert.rejects(f.start(body))
  assert.equal(f.counts.generation, 0); assert.equal((await f.workflow.list()).length, 0)
})
test('部分出图时保留成功图片，失败项不自动重试，重启后不重复调用', async t => {
  const f = await setup(t, { failGeneration: index => index === 1 })
  const body = hoop()
  const { id } = await f.start(body)
  await f.workflow.idle()
  const p = await f.workflow.get(id)
  assert.deepEqual(p.images.map(row => row.generation.status), ['failed', 'completed'])
  assert.equal(p.images[1].files.length, 1); assert.equal((await f.start(body)).id, id)
  assert.equal(f.counts.generation, 2); assert.equal(p.calls.length, 2)
})

test('堆叠主图强制方形画布与指定轮廓，只发一张原图，历史保留排版参数并支持多张',async t=>{
  const f=await setup(t)
  const layout={source:'stack',layout:'heart',density:'normal',hero:'keep',removeBadges:true}
  const job=await f.start({...reorder(),layout,batchCount:2})
  await f.workflow.idle()
  const current=await f.workflow.get(job.id)
  assert.deepEqual(current.creative.layout,layout)
  assert.equal(f.seen.length,2)
  assert.equal(f.seen[0].image,photo)
  assert.equal(f.seen[0].size,'1:1')
  assert.equal(f.seen[0].retryStickerDownload,true)
  assert.equal(f.seen[0].images,undefined)
  assert.match(f.seen[0].prompt,/HEART SILHOUETTE/)
  assert.match(f.seen[0].prompt,/超值特惠/)
  assert.doesNotMatch(f.seen[0].prompt,/felt|wool|embroidery/i)
  assert.equal(current.calls.length,2)
  assert.equal(current.referenceFiles.length,1)
  assert.equal(current.copyStage.status,'skipped')
  assert.equal(current.images[0].quality.status,'skipped')
  await assert.rejects(f.start({...reorder(),layout:{source:'stack',layout:'grid'}}))
  await assert.rejects(f.start({...reorder(),layout,batchCount:9}))
  assert.equal(f.counts.generation,2)
})
test('绣绷局部精修锁定原图、单张出图并携带修改指令', async t => {
  const f = await setup(t)
  const job = await f.start({ ...hoop(), reviseInstruction: '把耳朵缩小一点，绣字再细一些' })
  await f.workflow.idle()
  assert.equal(f.seen.length, 1)
  assert.equal(f.seen[0].size, '1:1')
  assert.equal(f.seen[0].mode, 'edit')
  assert.match(f.seen[0].prompt, /LOCAL REFINEMENT/)
  assert.match(f.seen[0].prompt, /把耳朵缩小一点/)
  assert.equal((await f.workflow.get(job.id)).facts.name.endsWith('精修'), true)
})
test('挂饰工作台独立存档、支持实物主图+细节图与局部精修，不混入毛毡/绣绷规则', async t => {
  const f = await setup(t)
  const body = {
    kind: 'charm', requestKey: crypto.randomUUID(), generation, subject: photo, craft: photo,
    settings: { scene: 'hand-hold', lighting: 'bright-minimal', notes: '保持蓝蛋白石通透', count: 2 },
  }
  const job = await f.start(body)
  await f.workflow.idle()
  assert.equal(f.seen.length, 2)
  for (const req of f.seen) {
    assert.equal(req.size, '1:1')
    assert.equal(req.mode, 'edit')
    assert.equal(req.image, photo)
    assert.deepEqual(req.images, [photo])
    assert.match(req.prompt, /FINGERTIP-HELD DANGLING SHOT/)
    assert.match(req.prompt, /保持蓝蛋白石通透/)
    assert.doesNotMatch(req.prompt, /needle-felted|embroidery hoop/i)
  }
  const list = await f.post('creative-list', { kind: 'charm' })
  assert.equal(list.length, 1)
  assert.equal(list[0].creative.kind, 'charm')
  assert.equal((await f.post('list')).length, 0)
  const revised = await f.start({
    kind: 'charm', requestKey: crypto.randomUUID(), generation, subject: photo,
    settings: { scene: 'bag-black' }, reviseInstruction: '把链条自然舒展',
  })
  await f.workflow.idle()
  assert.equal(f.seen.length, 3)
  assert.match(f.seen[2].prompt, /LOCAL REFINEMENT/)
  assert.match(f.seen[2].prompt, /把链条自然舒展/)
  assert.equal((await f.workflow.get(revised.id)).facts.name.endsWith('精修'), true)
  await assert.rejects(f.start({ kind: 'charm', requestKey: crypto.randomUUID(), generation, settings: { scene: 'bag-black' } }))
})
test('贴纸 follow 构图模式保留原图画幅并始终内置角标清理', async t => {
  const f = await setup(t)
  const job = await f.start({ ...reorder(), ratio: '4:5', layout: { source: 'stack', layout: 'follow' } })
  await f.workflow.idle()
  assert.equal(f.seen[0].size, '4:5')
  assert.match(f.seen[0].prompt, /FOLLOW SOURCE COMPOSITION FORMAT/)
  assert.match(f.seen[0].prompt, /超值特惠/)
  assert.equal((await f.workflow.get(job.id)).creative.layout.layout, 'follow')
})
test('生图阶段实时同步：dispatch 后立即进入 generating，并按 fetching -> finalizing -> completed 推进不卡死在 preparing', async t => {
  let releaseGenerating, releaseFetching
  const generatingGate = new Promise(resolve => { releaseGenerating = resolve })
  const fetchingGate = new Promise(resolve => { releaseFetching = resolve })
  const f = await setup(t, {
    generate: async (_req, _index, _signal, reportStage) => {
      reportStage?.('generating')
      await generatingGate
      reportStage?.('fetching')
      await fetchingGate
      reportStage?.('finalizing')
      return { images: [{ b64: pixel, mime: 'image/png' }] }
    },
  })
  const job = await f.start(reorder())
  // 刚提交完成即可在 workflow.get 中观察到 generating，而非卡死在 preparing
  const p1 = await f.post('get', { id: job.id })
  assert.equal(p1.images[0].generation.status, 'running')
  assert.equal(p1.images[0].generation.phase, 'generating')
  releaseGenerating()
  // 等到 fetching 阶段落盘
  let phase2 = p1.images[0].generation.phase
  for (let i = 0; i < 40 && phase2 !== 'fetching'; i++) {
    await new Promise(resolve => setTimeout(resolve, 15))
    phase2 = (await f.post('get', { id: job.id })).images[0].generation.phase
  }
  assert.equal(phase2, 'fetching')
  releaseFetching()
  await f.workflow.idle()
  const p3 = await f.post('get', { id: job.id })
  assert.equal(p3.images[0].generation.status, 'completed')
  assert.equal(p3.images[0].generation.phase, 'completed')
})
test('贴纸多图混排整批合并为一条记录（含本机图+多张AI图），单槽换版式原地更新不裂出散乱记录', async t => {
  const f = await setup(t)
  const batchJob = await f.start({
    kind: 'reorder',
    requestKey: crypto.randomUUID(),
    generation,
    batch: [
      { fileName: '01_整齐平铺.png', engine: 'local-rows', subject: photo, localResult: photo, count: 50 },
      { fileName: '02_叠放图A.png', engine: 'ai', subject: photo, ratio: '1:1', layout: { source: 'stack', layout: 'cloud', density: 'normal', hero: 'change', removeBadges: true } },
      { fileName: '03_叠放图B.png', engine: 'ai', subject: photo, ratio: '1:1', layout: { source: 'stack', layout: 'wreath', density: 'normal', hero: 'change', removeBadges: true } },
      { fileName: '04_叠放图C.png', engine: 'ai', subject: photo, ratio: '1:1', layout: { source: 'stack', layout: 'heart', density: 'normal', hero: 'change', removeBadges: true } },
    ],
  })
  await f.workflow.idle()
  // 左侧列表只有 1 条记录，包含全部 4 张（本机图零 AI 调用，AI 仅调用 3 次）
  const list = await f.post('creative-list', { kind: 'reorder' })
  assert.equal(list.length, 1)
  assert.equal(list[0].id, batchJob.id)
  assert.equal(list[0].facts.name, '贴纸批量重排 · 4张')
  assert.equal(list[0].referenceFiles.length, 4)
  assert.equal(list[0].images.length, 4)
  assert.equal(list[0].creative.batch.length, 4)
  assert.equal(list[0].creative.batch[0].engine, 'local-rows')
  assert.equal(list[0].creative.batch[0].count, 50)
  assert.equal(f.counts.generation, 3)
  assert.ok(list[0].images.every(img => img.generation.status === 'completed' && img.files.length === 1))
  // 原地换第 2 张（slotIndex=1）版式为银杏折扇 fan，不新增左侧记录、不改动其余 3 张
  const prevSlot0File = list[0].images[0].files[0]
  const prevSlot2File = list[0].images[2].files[0]
  await f.post('creative-reorder-slot', {
    id: batchJob.id,
    slotIndex: 1,
    ratio: '1:1',
    layout: { source: 'stack', layout: 'fan', density: 'normal', hero: 'change', removeBadges: true },
    generation,
  })
  await f.workflow.idle()
  const listAfter = await f.post('creative-list', { kind: 'reorder' })
  assert.equal(listAfter.length, 1)
  assert.equal(f.counts.generation, 4)
  assert.equal(listAfter[0].creative.batch[1].layout.layout, 'fan')
  assert.equal(listAfter[0].images[0].files[0], prevSlot0File)
  assert.equal(listAfter[0].images[2].files[0], prevSlot2File)
  assert.equal(listAfter[0].images[1].generation.status, 'completed')
})
