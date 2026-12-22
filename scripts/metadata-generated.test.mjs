// 从生图返回、写入历史到预览与导出的整链路回归，全程使用本地图片和模拟模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { ImageGenerationRuntime, imageDataRoot, setImageDataRoot, listHistory, exportProduct, makeEtsyRoutes } from '../.etsy-test/host.js'
import { fixture, input } from './etsy-fixture.mjs'
import { source, addMetadata, c2paPng } from './metadata-fixtures.mjs'
import { cleanImageMetadata } from '../src/metadata/aimeta.ts'
import { prepareGeneratedImage } from '../src/metadata/generated.ts'
import { metadataLabel, metadataHint } from '../src/metadata/status.ts'
import { readZipDirectory, readZipEntry } from '../src/zip.ts'

async function temporaryRoot(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'metadata-generated-'))
  t.after(async () => {
    const actual = await fs.realpath(dir)
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()))
    assert.ok(path.basename(actual).startsWith('metadata-generated-'))
    await fs.rm(actual, { recursive: true, force: true })
  })
  return dir
}
const encoded = data => Buffer.from(data).toString('base64')
const png = data => ({ mime: 'image/png', b64: encoded(data) })

for (const [file, format] of [['base.jpg', 'jpeg'], ['base.png', 'png'], ['base.webp', 'webp']]) {
  test(`${format} 生成完成即清理，下载复检不改变字节与色彩方向信息`, async () => {
    const original = Buffer.from(addMetadata(await source(file), format))
    const before = Buffer.from(original)
    const received = { mime: 'image/png', b64: encoded(original), revisedPrompt: '原来模型的描述' }
    const { image, report } = await prepareGeneratedImage(received)
    assert.equal(image.mime, `image/${format}`)
    assert.equal(report.status, 'cleaned')
    assert.equal(metadataLabel(image.metadata), '已清理元数据')
    assert.equal(image.revisedPrompt, received.revisedPrompt)
    assert.equal(received.b64, encoded(before))
    const bytes = Buffer.from(image.b64, 'base64'), snapshot = Buffer.from(bytes)
    assert.doesNotMatch(bytes.toString('latin1'), /PRIVATE_CAMERA|PRIVATE_COMMENT|PRIVATE_PROMPT|PRIVATE_GPS/)
    assert.match(bytes.toString('latin1'), /Test Artist/)
    assert.deepEqual(Buffer.from((await cleanImageMetadata(bytes)).data), snapshot)
    assert.deepEqual(bytes, snapshot)
    assert.deepEqual(original, before)
  })
}

test('带 C2PA 凭证的图生成后即清理并显示已清理，缺少报告的旧记录不声称已清理', async () => {
  const original = await source('base.png')
  for (const allowPartial of [true, false]) {
    const bytes = c2paPng(original, allowPartial)
    const { image, report } = await prepareGeneratedImage(png(bytes))
    assert.equal(report.status, 'cleaned')
    assert.equal(metadataLabel(image.metadata), '已清理元数据')
    assert.doesNotMatch(metadataHint(image.metadata), /平台仍可能显示 AI/)
    const saved = Buffer.from(image.b64, 'base64')
    assert.deepEqual(saved, Buffer.from((await cleanImageMetadata(bytes)).data))
    assert.doesNotMatch(saved.toString('latin1'), /caBX|PRIVATE_SIGNED_PROMPT/)
  }
  assert.equal(metadataLabel(), '')
  assert.equal(metadataHint(), '')
})

test('模拟一次上游生成，所有结果先清理再返回并落盘，异常单图不触发重试', async t => {
  const root = await temporaryRoot(t), old = imageDataRoot()
  setImageDataRoot(root)
  const inputPng = await source('base.png')
  const rows = [addMetadata(inputPng, 'png'), inputPng.subarray(0, 34), c2paPng(inputPng, false), Buffer.from('GIF89a')]
  let calls = 0
  const channel = { id: 'test', name: '离线测试', auth: 'subscription', subscription: 'chatgpt-sub', apiUrl: '', apiKey: '', models: [] }
  const runtime = new ImageGenerationRuntime(() => ({ defaultChannelId: 'test', channels: [channel] }), undefined, {
    generate: async () => { calls++; return rows.map(row => ({ b64_json: encoded(row) })) },
  })
  try {
    const result = await runtime.run({ ...input().generation, n: 1, channelId: 'test' })
    assert.equal(calls, 1)
    assert.equal(result.historyError, undefined)
    const [saved] = await listHistory()
    assert.deepEqual(result.images.map(row => row.metadata.status), ['cleaned', 'failed', 'cleaned', 'unsupported'])
    assert.deepEqual(saved.images.map(row => row.metadata), result.images.map(row => row.metadata))
    for (let i = 0; i < rows.length; i++) {
      const bytes = await fs.readFile(path.join(root, 'images', path.basename(saved.images[i].url)))
      assert.equal(encoded(bytes), result.images[i].b64)
      if (i === 1 || i === 3) assert.equal(encoded(bytes), encoded(rows[i]))
      else assert.notEqual(encoded(bytes), encoded(rows[i]))
      if (i === 0) assert.doesNotMatch(bytes.toString('latin1'), /PRIVATE_CAMERA|PRIVATE_PROMPT|PRIVATE_GPS|DigitalSourceType/)
      if (i === 2) assert.doesNotMatch(bytes.toString('latin1'), /caBX|PRIVATE_SIGNED_PROMPT/)
    }
  } finally { setImageDataRoot(old) }
})

test('羊毛毡归档、预览与 ZIP 共用处理后的像素，参考图和旧档案仅处理内存副本', async t => {
  const root = await temporaryRoot(t)
  const raw = Buffer.from(addMetadata(await source('base.png'), 'png'))
  const clean = Buffer.from((await cleanImageMetadata(raw)).data)
  const f = fixture(root, { generate: async () => ({ images: [png(raw)] }) })
  const created = await f.workflow.start(input({ count: 1, generation: { ...input().generation, image: 'data:image/png;base64,' + encoded(raw) } }))
  await f.workflow.idle()
  const p = await f.workflow.get(created.id)
  const image = p.images[0], file = image.files[0], reference = p.referenceFiles[0]
  assert.equal(f.counts.generation, 1)
  assert.equal(image.metadata.status, 'cleaned')
  assert.deepEqual((await f.workflow.store.readImage(p.id, file)).data, clean)
  assert.deepEqual((await f.workflow.store.readImage(p.id, reference)).data, raw)
  const preview = async (workflow, name) => {
    const route = makeEtsyRoutes({ workflow, guard: () => true }).find(row => row.path.endsWith('/image'))
    const headers = {}, res = { setHeader: (key, value) => { headers[key] = value }, end: bytes => { res.body = bytes } }
    await route.handler({ url: `${route.path}?id=${p.id}&file=${name}&preview=2` }, res)
    assert.equal(headers['x-image-metadata-status'], 'cleaned')
    assert.deepEqual(res.body, clean)
  }
  await preview(f.workflow, file)
  await preview(f.workflow, reference)
  const zip = await exportProduct(p, f.workflow.store), entries = readZipDirectory(zip)
  const report = JSON.parse(readZipEntry(zip, entries.find(e => e.name === '图片元数据处理报告.json')).toString())
  assert.equal(report.images.find(row => row.file === file).atGeneration.status, 'cleaned')
  assert.equal(report.images.find(row => row.file === reference).atGeneration, undefined)
  for (const name of [file, reference]) {
    assert.deepEqual(readZipEntry(zip, entries.find(e => e.name === 'images/' + name)), clean)
  }
  f.workflow.dispose()
  // 模拟旧版记录缺少报告、目录中仍是含隐私字段的原图。
  delete image.metadata
  await f.workflow.store.save(p)
  await fs.writeFile(path.join(root, p.id, file), raw)
  const reopened = fixture(root)
  try {
    await reopened.workflow.ready
    await preview(reopened.workflow, file)
    assert.deepEqual((await reopened.workflow.store.readImage(p.id, file)).data, raw)
    assert.deepEqual((await reopened.workflow.store.readImage(p.id, reference)).data, raw)
    assert.equal(reopened.counts.generation, 0)
  } finally { reopened.workflow.dispose(); await reopened.workflow.idle() }
})
