// 五工作台（羊毛毡 / 绣绷 / 贴纸排版 / 挂饰 / 皮革雕刻）使用同一个真实工作流和 HTTP 路由，覆盖并发建单、陈列台拖拽排序与默认首页持久化。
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
let generationDelayMs = 120
const f = fixture(root, { generationDelay: 120, generate: async req => {
  calls.push(req)
  if (generationDelayMs > 120) await new Promise(resolve => setTimeout(resolve, generationDelayMs - 120))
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
  assert.equal(await page.locator('[data-studio-tab]').count(), 5)
  assert.equal(await page.locator('[data-studio-version]').textContent(), PLUGIN_VERSION)
  await page.locator('[data-studio-models] summary').filter({ hasText: 'mock-image' }).waitFor()
  await capture('羊毛毡')
  await page.locator('[data-studio-models] summary').click()
  await page.locator('[data-studio-models] button[aria-haspopup=menu]').click()
  await page.getByRole('menuitemradio', { name: group.name, exact: true }).hover()
  await page.getByRole('menuitemradio', { name: 'mock-alt', exact: true }).click()
  await page.locator('[data-studio-models] summary').filter({ hasText: 'mock-alt' }).click()
  assert.equal(saved.model, 'mock-alt')

  // 1. 羊毛毡保留草稿，验证生成数量滑块为 1-4 张
  const feltSlider = page.getByLabel('生成图片数量', { exact: true })
  assert.equal(await feltSlider.getAttribute('min'), '1')
  assert.equal(await feltSlider.getAttribute('max'), '4')
  const note = page.getByLabel('补充想法（可不填）')
  await note.fill('保留这次的羊毛毡草稿')
  await page.getByLabel('参考图片', { exact: true }).setInputFiles({ name: '测试.png', mimeType: 'image/png', buffer: mockDesignImage(2) })
  await page.locator('[data-reference-item]').waitFor()

  // 2. 绣绷工作台（验证左侧「新创作」按钮存在 + 生成）
  await tab('hoop').click()
  await page.locator('[data-hoop-studio]').waitFor()
  await page.locator('[data-studio-new="hoop"]').waitFor()
  await capture('绣绷')
  await page.getByLabel('绣绷图案描述').fill('侧身站立的小黄鸭，橙色小脚和金黄色翅膀')
  await button('窗边手持').click()
  await page.getByLabel('刺绣点缀').selectOption('daisy')
  await page.locator('[data-hoop-generate]').click()

  // 3. 贴纸排版工作台（验证左侧「新创作」按钮存在 + 批量上传/本机打乱/AI重排/清空重置）
  await tab('reorder').click()
  await page.locator('[data-studio-new="reorder"]').waitFor()
  await capture('贴纸排版-入口')
  await button('试用示例').click()
  await page.locator('[data-reorder-result]').first().waitFor()
  await capture('贴纸排版-本机重排')
  const download = page.waitForEvent('download')
  await button('下载').click()
  const file = await download
  assert.match(file.suggestedFilename(), /\.png$/i)
  assert.equal((await readFile(await file.path())).subarray(1, 4).toString(), 'PNG')
  await button('改用 AI 重排').click()
  await page.locator('[data-reorder-batch-run]').click()
  await page.locator('[data-reorder-result]').first().waitFor()
  assert.equal(calls.length, 2)
  assert.match(calls[1].prompt, /TARGET CREATIVE LAYOUT|DRAMATIC VISUAL REDESIGN/)
  // 点击最左栏绿色「新创作」应立刻重置贴纸工作台
  await page.locator('[data-studio-new="reorder"]').click()
  await button('选择贴纸图片（可多选）').waitFor()

  // 4. 新建第四工作台「挂饰」（验证左侧「新创作」按钮 + 上传 + 右上角删除 + 切换场景 + 生成 + 精修）
  await tab('charm').click()
  await page.locator('[data-charm-studio]').waitFor()
  await page.locator('[data-studio-new="charm"]').waitFor()
  await capture('挂饰-空态')
  await page.getByLabel('挂饰实物原图', { exact: true }).setInputFiles({ name: '银饰原图.png', mimeType: 'image/png', buffer: mockDesignImage(3) })
  await button('移除挂饰实物原图').waitFor()
  await page.getByRole('button', { name: /指尖轻提悬垂/ }).click()
  await page.getByLabel('挂饰补充要求').fill('蓝蛋白石朝向正面')
  await capture('挂饰-选材')
  await page.locator('[data-charm-generate]').click()
  await page.locator('[data-charm-actual-size]').waitFor()
  await capture('挂饰-成品')
  assert.equal(calls.length, 3)
  assert.match(calls[2].prompt, /FINGERTIP-HELD DANGLING SHOT/)
  await page.locator('[data-studio-new="charm"]').click()
  await button('移除挂饰实物原图').waitFor({ state: 'detached' })

  // 回查绣绷成品 + 羊毛毡生图 + 共享模型一致性
  await tab('hoop').click()
  await page.locator('[data-actual-size]').waitFor()
  await tab('felt').click()
  assert.equal(await note.inputValue(), '保留这次的羊毛毡草稿')
  await page.getByRole('radio', { name: '原封不动', exact: true }).click()
  await button('生成 1 张').click()
  await page.locator('[data-design-plan] img').first().waitFor()
  assert.equal(calls.length, 4)
  assert.ok(calls.every(c => c.channelId === group.id && c.model === 'mock-alt'))
  assert.equal((await f.workflow.list('hoop')).length, 1)
  assert.equal((await f.workflow.list('reorder')).length, 1)
  assert.equal((await f.workflow.list('charm')).length, 1)
  assert.equal((await f.workflow.list('products')).length, 1)

  // 验证绣绷刷新恢复、左侧分组/右键重命名/移动/删除与「新创作」
  await tab('hoop').click()
  await page.reload()
  await page.locator('[data-actual-size]').waitFor()
  await page.locator('[data-creation-history="hoop"]').waitFor()
  await page.locator('[data-creation-history="hoop"] button[aria-label="新建分组"]').waitFor()
  // 右键绣绷历史记录 -> 验证右键菜单与新建分组移入 + 重命名
  const hoopItem = page.locator('[data-creation-history="hoop"] [data-creation-project]').first()
  await hoopItem.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '重新命名', exact: true }).waitFor()
  await page.getByRole('menuitem', { name: '＋ 新建分组并移入…', exact: true }).click()
  await page.getByLabel('分组名称', { exact: true }).fill('小黄鸭系列')
  await button('保存分组').click()
  await page.locator('[data-creation-history="hoop"] [data-creation-group]').filter({ hasText: '小黄鸭系列' }).waitFor()
  await hoopItem.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '重新命名', exact: true }).click()
  await page.getByLabel('创作名称', { exact: true }).fill('测试绣绷·小黄鸭')
  await button('保存名称').click()
  await page.locator('[data-creation-history="hoop"]').getByText('测试绣绷·小黄鸭').waitFor()
  await hoopItem.click({ button: 'right' })
  await capture('绣绷-左侧分组右键')
  await page.keyboard.press('Escape')
  // 切换至挂饰验证分组完全隔离、数量滑块为 1-4 张，以及左栏「新创作」+ 点击标题直接回开成品工作台
  await tab('charm').click()
  await page.locator('[data-creation-history="charm"] button[aria-label="新建分组"]').waitFor()
  assert.equal(await page.locator('[data-creation-history="charm"]').getByText('小黄鸭系列').count(), 0)
  assert.equal(await page.getByLabel('挂饰生成数量', { exact: true }).getAttribute('max'), '4')
  await page.locator('[data-studio-new="charm"]').click()
  await button('移除挂饰实物原图').waitFor({ state: 'detached' })
  const charmItem = page.locator('[data-creation-history="charm"] [data-creation-project]').first()
  await charmItem.click()
  await page.locator('[data-charm-actual-size]').waitFor()
  assert.equal(await charmItem.getAttribute('aria-current'), 'page')
  assert.equal(await page.locator('[role="dialog"]').count(), 0)
  await capture('挂饰-左栏点击回开工作台')
  await charmItem.click({ button: 'right' })
  await capture('挂饰-左侧右键')
  await page.keyboard.press('Escape')
  // 切换至贴纸排版验证左栏「新创作」+ 点击历史标题直接进入双栏工作台（绝不弹大图遮罩），并支持分组与右键菜单
  await tab('reorder').click()
  await page.locator('[data-creation-history="reorder"] button[aria-label="新建分组"]').waitFor()
  await page.locator('[data-studio-new="reorder"]').click()
  await button('选择贴纸图片（可多选）').waitFor()
  const reorderItem = page.locator('[data-creation-history="reorder"] [data-creation-project]').first()
  await reorderItem.click()
  await page.locator('[data-queue-item="1"]').waitFor()
  await page.locator('[data-reorder-result]').first().waitFor()
  assert.equal(await reorderItem.getAttribute('aria-current'), 'page')
  assert.equal(await page.locator('[role="dialog"]').count(), 0)
  await capture('贴纸-左栏点击回开工作台')
  await reorderItem.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '删除本次创作', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  // 回到绣绷点击「新创作」验证重置，再点左栏标题验证回开
  await tab('hoop').click()
  await page.locator('[data-studio-new="hoop"]').click()
  await page.waitForFunction(() => document.querySelector('[aria-label="绣绷图案描述"]')?.value === '')
  await page.locator('[data-creation-history="hoop"] [data-creation-project]').first().click()
  await page.locator('[data-actual-size]').waitFor()
  assert.equal(await page.locator('[role="dialog"]').count(), 0)

  // 5. 验证第五占位工作台「皮革雕刻」
  await tab('leather').click()
  await page.locator('[data-leather-studio]').waitFor()
  await capture('皮革雕刻-预告页')

  // 6. 验证等待期间可以立刻新建并发任务（绣绷提交 1 单后不等待完成，立即点「+ 新创作」提交第 2 单）
  generationDelayMs = 650
  await tab('hoop').click()
  await page.locator('[data-studio-new="hoop"]').click()
  await page.getByLabel('绣绷图案描述').fill('并发任务一：浅黄小鸭')
  await page.locator('[data-hoop-generate]').click()
  await page.locator('[data-studio-progress]').first().waitFor()
  assert.equal(await page.locator('[data-studio-new="hoop"]').isDisabled(), false, '任务进行中「+ 新创作」必须保持可点')
  await page.locator('[data-studio-new="hoop"]').click()
  await page.getByLabel('绣绷图案描述').fill('并发任务二：白耳小兔')
  assert.equal(await page.locator('[data-hoop-generate]').isDisabled(), false, '新建草稿应立即允许提交第二个并发任务')
  await page.locator('[data-hoop-generate]').click()
  await f.workflow.idle()
  await page.waitForFunction(() => document.querySelectorAll('[data-creation-history="hoop"] [data-creation-project]').length === 3)
  generationDelayMs = 120

  // 7. 验证顶部微缩陈列台拖拽排序 + 首位成为下次默认首页
  const charmBox = await tab('charm').boundingBox()
  const feltBox = await tab('felt').boundingBox()
  assert.ok(charmBox && feltBox)
  await page.mouse.move(charmBox.x + charmBox.width / 2, charmBox.y + charmBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(feltBox.x + 8, feltBox.y + feltBox.height / 2, { steps: 10 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('[data-studio-tab="charm"]')?.getAttribute('data-shelf-index') === '0')
  // 清空会话记忆模拟「重新打开软件」，应自动默认进入排在第一位的「挂饰」工作台
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await page.locator('[data-charm-studio]').waitFor()
  assert.equal(await page.locator('[data-studio-tab="charm"]').getAttribute('data-shelf-index'), '0')
  assert.equal(await page.locator('[data-studio-tab="charm"]').getAttribute('aria-pressed'), 'true')
  // 还原默认顺序以便后续截图检查
  await page.evaluate(() => { localStorage.removeItem('etsy-studio-room-order-v1'); sessionStorage.clear() })
  await page.reload()
  await tab('felt').waitFor()

  // 响应式 4 档宽度验证 5 个工作台零横向溢出
  const widths = [1280, 1024, 768, 390]
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 })
    for (const room of ['felt', 'hoop', 'reorder', 'charm', 'leather']) {
      await tab(room).click()
      const bounds = await page.locator('[data-reference-studio]').evaluate(el => ({
        width: el.clientWidth, overflow: el.scrollWidth - el.clientWidth,
        headerOverflow: el.querySelector('header').scrollWidth - el.querySelector('header').clientWidth,
      }))
      assert.ok(bounds.overflow < 3 && bounds.headerOverflow < 3, room + ' ' + width + ' ' + JSON.stringify(bounds))
      if (width === 390 || width === 1280) await capture(room + '-' + width)
    }
  }
  assert.deepEqual(errors, [])
  const result = { version: PLUGIN_VERSION, generation: calls.length, counts: f.counts, rooms: 5, concurrentHoopCreated: 2, shelfReorderVerified: true, sharedModel: saved.model, widths, pageErrors: errors, mock: true }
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
