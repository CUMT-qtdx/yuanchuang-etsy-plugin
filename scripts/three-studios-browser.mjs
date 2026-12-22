// 三个入口使用同一个真实工作流和 HTTP 路由，只替换外部模型与更新源。
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fixture } from './etsy-fixture.mjs'
import { makeRoutes, PLUGIN_VERSION } from '../.etsy-test/host.js'
import { mockDesignImage } from './mock-design-image.mjs'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const root = await mkdtemp(join(tmpdir(), 'yc-studios-'))
const out = process.env.STUDIO_EVIDENCE || join(root, 'screens')
await mkdir(out, { recursive: true })
const paths = [], errors = [], calls = []
const demo = process.env.STUDIO_PREVIEW_JPEG ? await readFile(process.env.STUDIO_PREVIEW_JPEG) : undefined
const f = fixture(root, { generationDelay: 120, generate: async req => {
  calls.push(req)
  if (demo && req.prompt.includes('embroidery hoop')) return { images: [{ mime: 'image/jpeg', b64: demo.toString('base64') }] }
  return { images: [{ mime: 'image/png', b64: mockDesignImage(1).toString('base64') }] }
} })
const group = { id: 'mock', name: '本地验收', models: [{ alias: 'mock-image', id: 'mock-image' }, { alias: 'mock-alt', id: 'mock-alt' }] }
let saved = { channelId: group.id, model: 'mock-image' }
const read = async () => ({ imageGroups: [{ id: group.id, name: group.name, models: group.models.map(m => m.alias) }],
  image: saved, analysis: { provider: '', model: '' }, analysisLabel: '本地模拟', writable: true, warnings: [], analysisModels: [] })
const routes = makeRoutes({ etsy: f.workflow, runtime: { queue: f.queue }, settings: { describe: () => [] },
  resolveChannels: () => ({ channels: [group], defaultChannelId: group.id }),
  etsyModelControls: { read, save: async input => { saved = input.image; return read() } } })
const pageHtml = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;display:flex}#history-host{width:220px;flex:none;height:100vh;border-right:1px solid #dee4df}#root{position:relative;flex:1;min-width:0;height:100vh}@media(max-width:880px){#history-host{display:none}}</style><aside id="history-host"></aside><main id="root"></main><script src="/preview.js"></script></html>`
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (path === '/') { res.setHeader('Content-Type', 'text/html;charset=utf-8'); return res.end(pageHtml) }
  if (path === '/preview.js') { res.setHeader('Content-Type', 'application/javascript'); return res.end(await readFile(new URL('../.reference-preview/preview.js', import.meta.url))) }
  if (path.startsWith('/api/dsh-imagegen/update/')) {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify({ ok: true, progress: { phase: 'idle' }, update: { currentVersion: PLUGIN_VERSION, latestVersion: PLUGIN_VERSION, updateAvailable: false } }))
  }
  const route = routes.find(r => r.kind === 'exact' && r.path === path)
  if (route) { paths.push(path); return route.handler(req, res) }
  res.writeHead(404); res.end()
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
let browser, page
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  page = await browser.newPage({ viewport: { width: 1500, height: 1030 }, locale: 'zh-CN' })
  page.setDefaultTimeout(7500)
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => route.request().url().startsWith(origin) || /^(blob:|data:)/.test(route.request().url()) ? route.continue() : route.abort())
  await page.goto(origin)
  const tab = name => page.locator('[data-studio-tab="' + name + '"]')
  const button = name => page.getByRole('button', { name, exact: true })
  const capture = async name => { await page.screenshot({ path: join(out, name + '.png'), animations: 'disabled' }) }
  await tab('felt').waitFor()
  assert.equal(await page.locator('[data-studio-tab]').count(), 3)
  assert.equal(await page.locator('[data-studio-version]').textContent(), PLUGIN_VERSION)
  await page.locator('[data-studio-models] summary').filter({ hasText: 'mock-image' }).waitFor()
  await capture('羊毛毡')
  await page.locator('[data-studio-models] summary').click()
  await page.locator('[data-studio-models] button[aria-haspopup=menu]').click()
  await page.getByRole('menuitemradio', { name: group.name, exact: true }).hover()
  await page.getByRole('menuitemradio', { name: 'mock-alt', exact: true }).click()
  await page.locator('[data-studio-models] summary').filter({ hasText: 'mock-alt' }).click()
  assert.equal(saved.model, 'mock-alt')

  const note = page.getByLabel('补充想法（可不填）')
  await note.fill('保留这次的羊毛毡草稿')
  await page.getByLabel('参考图片', { exact: true }).setInputFiles({ name: '测试.png', mimeType: 'image/png', buffer: mockDesignImage(2) })
  await page.locator('[data-reference-item]').waitFor()
  await tab('hoop').click()
  await page.locator('[data-hoop-studio]').waitFor()
  await capture('绣绷')
  await page.getByLabel('绣绷图案描述').fill('侧身站立的小黄鸭，橙色小脚和金黄色翅膀')
  await button('窗边手持').click()
  await page.getByLabel('刺绣点缀').selectOption('daisy')
  await page.locator('[data-hoop-generate]').click()
  await tab('reorder').click()
  await capture('图片排序')
  await button('试用示例').click()
  await button('再打乱一次').waitFor()
  await button('再打乱一次').click()
  await capture('本机重排')
  const download = page.waitForEvent('download')
  await button('下载图片').click()
  const file = await download
  assert.match(file.suggestedFilename(), /\.png$/i)
  assert.equal((await readFile(await file.path())).subarray(1, 4).toString(), 'PNG')
  await tab('hoop').click()
  await page.locator('[data-actual-size]').waitFor()
  await capture('绣绷成品')
  await button('看大图').click()
  await page.locator('[data-creation-full-image]').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(calls.length, 1)
  await tab('felt').click()
  assert.equal(await note.inputValue(), '保留这次的羊毛毡草稿')
  assert.equal(await page.locator('[data-reference-item]').count(), 1)
  assert.equal(await page.locator('[data-creation-project]').count(), 0)
  await page.getByRole('radio', { name: '原封不动', exact: true }).click()
  await button('生成 1 张').click()
  await page.locator('[data-design-plan] img').first().waitFor()
  await page.locator('[data-metadata-status]').first().waitFor()
  assert.equal(calls.length, 2); assert.ok(calls[1].feltContext)
  await tab('reorder').click()
  await button('AI 重排 1 张').click()
  await page.getByRole('button', { name: 'AI 重排', exact: true, pressed: true }).waitFor()
  assert.equal(calls.length, 3); assert.ok(calls[2].prompt.startsWith('Rearrange'))
  assert.ok(calls.every(c => c.channelId === group.id && c.model === 'mock-alt'))
  assert.equal((await f.workflow.list('hoop')).length, 1)
  assert.equal((await f.workflow.list('reorder')).length, 1)
  assert.equal((await f.workflow.list('products')).length, 1)
  await tab('hoop').click()
  await page.reload()
  await page.locator('[data-actual-size]').waitFor()
  await button('新建绣绷').click()
  await page.waitForFunction(() => document.querySelector('[aria-label="绣绷图案描述"]')?.value === '')
  const widths = [1280, 1024, 768, 390]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 })
    for (const room of ['felt', 'hoop', 'reorder']) {
      await tab(room).click()
      const bounds = await page.locator('[data-reference-studio]').evaluate(el => ({
        width: el.clientWidth, overflow: el.scrollWidth - el.clientWidth,
        headerOverflow: el.querySelector('header').scrollWidth - el.querySelector('header').clientWidth,
      }))
      assert.ok(bounds.overflow < 3 && bounds.headerOverflow < 3, room + ' ' + width + ' ' + JSON.stringify(bounds))
      if (width === 390 && room === 'felt') {
        assert.ok((await page.locator('[data-reference-item]').first().boundingBox()).width > 220)
        assert.ok((await page.getByLabel('创作设置', { exact: true }).boundingBox()).width > 260)
      }
      if (width === 390 || width === 1280) await capture(room + '-' + width)
    }
  }
  assert.deepEqual(errors, [])
  const result = { version: PLUGIN_VERSION, generation: calls.length, counts: f.counts, rooms: 3, sharedModel: saved.model, widths, pageErrors: errors, mock: true }
  await writeFile(join(out, '界面联测.json'), JSON.stringify(result, null, 2))
  console.log(JSON.stringify(result))
} catch (error) {
  await page?.screenshot({ path: join(out, '联测异常.png') }).catch(() => {})
  console.error(errors, paths.slice(-8))
  throw error
} finally {
  await browser?.close(); f.workflow.dispose(); await new Promise(resolve => server.close(resolve))
  await rm(root, { recursive: true, force: true })
}
