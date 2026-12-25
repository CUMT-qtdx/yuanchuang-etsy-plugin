// 通过构建时所用的 CSS 插件挂载真实组件，只提供本地模拟的生图、归档和下载回调。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import configs from '../tsdown.config.ts'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const entry = fileURLToPath(new URL('./hoop-sandbox.jsx', import.meta.url))
const fixture = `
import { createRoot } from 'react-dom/client'
import { HoopStudio } from '../src/client/HoopStudio.tsx'
const root = createRoot(document.querySelector('main'))
window.inputs = []
window.saves = []
const board = document.createElement('canvas')
board.width = 128; board.height = 96
const pen = board.getContext('2d')
pen.fillStyle = 'bisque'; pen.fillRect(0,0,128,96)
pen.fillStyle = '#216557'; pen.fillRect(32,32,64,32)
window.png = board.toDataURL('image/png')
window.rows = []
window.renderHoop = (active=true, key='original') => root.render(<HoopStudio key={key} active={active} openRecord={window.openRecord}
  history={window.rows} download={async (url, name) => window.saves.push({ url, name })} busy={false}
  generate={async input => {
    window.inputs.push(input)
    if (window.mockFail) throw new Error('模拟返回失败')
    const item = { ...input, id:String(window.inputs.length), title:'模拟绣绷 ' + window.inputs.length, createdAt:Date.now(), pending:false,
       images:Array.from({length:input.settings.count}, (_,i) => ({url:window.png+'#'+i,metadata:{status:'cleaned',reason:'已检查常规元数据'}})) }
    window.rows = [item, ...window.rows]; window.renderHoop()
    return item
  }} />)
window.pasteTest = async () => {
  const file = new File([await (await fetch(window.png)).blob()], '参考.png', { type:'image/png' })
  const files = new DataTransfer()
  files.items.add(file)
  document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData:files, bubbles:true, cancelable:true }))
}
window.renderHoop()
`
const build = await rolldown({
  input: entry, platform: 'browser', transform: { jsx: { runtime: 'automatic' }, define: configs[1].define },
  plugins: [{ name: 'hoop-fixture', resolveId: id => id === entry ? entry : null, load: id => id === entry ? fixture : null }, ...configs[1].plugins],
})
const { output } = await build.generate({ format: 'iife' })
await build.close()

test('绣绷界面｜选材、粘贴、上传、历史复用、失败提示、窄屏显示和下载', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 910 }, colorScheme: 'light' })
    const errors = []
    page.setDefaultTimeout(4000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push('出现外部请求') })
    await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"/><style>body{margin:0;padding:20px;background:#f7f7f3}</style><main></main></html>')
    await page.addScriptTag({ content: output[0].code })
    const button = name => page.getByRole('button', { name, exact: true })
    const generate = page.locator('[data-hoop-generate]')
    const screenshot = async name => {
      if (!process.env.HOOP_EVIDENCE) return
      await mkdir(process.env.HOOP_EVIDENCE, { recursive: true })
      await page.screenshot({ path: resolve(process.env.HOOP_EVIDENCE, name + '.png'), fullPage: true })
    }
    await generate.waitFor()
    assert.equal(await generate.isDisabled(), true)
    for (const [name, count] of [['绣绷底布', 12], ['顶部蝴蝶结', 5], ['绣绷拍摄背景', 8], ['绣绷形状', 3], ['图案风格', 2], ['图案范围', 3]]) {
      const group = page.getByRole('group', { name, exact: true })
      assert.equal(await group.locator('button').count(), count)
      assert.equal(await group.locator('[aria-pressed=true]').count(), 1)
    }
    // 确认无小鸭占位、无画幅选项
    assert.equal(await page.getByText('小鸭为示例图案').count(), 0)
    assert.equal(await page.getByRole('group', { name: '绣绷画幅' }).count(), 0)
    await screenshot('绣绷选材')
    const png = Buffer.from((await page.evaluate(() => window.png)).split(',')[1], 'base64')
    await page.getByLabel('工艺样图', { exact: true }).setInputFiles({ name: '针毡.png', mimeType: 'image/png', buffer: png })
    await button('移除工艺样图').waitFor()
    assert.ok(await generate.isDisabled())
    await page.evaluate(() => window.pasteTest())
    await button('移除主体图').waitFor()
    await button('不带蝴蝶结').click()
    assert.equal(await page.locator('[data-hoop-preview-bow]').count(), 0)
    await screenshot('绣绷无蝴蝶结模板')
    for (const name of ['圆形','写实','8 号 芥黄格','A 款 碎花欧根纱','头肩像']) await button(name).click()
    await page.getByRole('button', { name: /浅色墙板/ }).click()
    assert.equal(await page.locator('[data-hoop-preview-bow="floral"]').count(), 1)
    await page.getByLabel('绣字', { exact: true }).fill('Cookie')
    await page.getByLabel('绣绷生成数量').fill('2')
    await page.getByLabel('刺绣点缀').selectOption('daisy')
    await screenshot('绣绷切换搭配')
    await generate.click()
    await button('查看第 2 张绣绷').click()
    const [submitted] = await page.evaluate(() => window.inputs)
    assert.equal(submitted.settings.fabric, 'mustard-plaid')
    assert.equal(submitted.settings.bow, 'floral')
    assert.equal(submitted.settings.shape, 'round')
    assert.equal(submitted.settings.style, 'realistic')
    assert.equal(submitted.settings.crop, 'portrait')
    assert.equal(submitted.settings.name, 'Cookie')
    assert.equal(submitted.settings.ratio, '1:1')
    assert.equal(submitted.settings.accent, 'daisy')
    assert.equal(submitted.settings.count, 2)
    assert.match(submitted.subject, /^data:image\/png;base64,/)
    assert.match(submitted.craft, /^data:image\/png;base64,/)
    await page.getByText('已清理元数据', { exact: true }).waitFor()
    await button('下载').click()
    assert.match(await page.evaluate(() => window.saves[0].name), /-2$/)
    await button('看大图').click()
    await page.getByRole('dialog', { name: '创作图片预览' }).waitFor()
    await page.keyboard.press('Escape')
    await page.locator('[data-creation-lightbox]').waitFor({ state: 'hidden' })
    // 验证从羊毛毡搬来的「继续修改当前成品」精修链路
    await page.getByLabel('绣绷修改要求').fill('把小花移到下方')
    await button('修改这张图').click()
    await button('对比修改前').waitFor()
    assert.equal(await page.evaluate(() => window.inputs[1].reviseInstruction), '把小花移到下方')
    await button('重新设计').click()
    assert.ok(await generate.isDisabled())
    assert.ok(await button('生成结果').isDisabled())
    assert.equal(await button('预览绣绷成品大图').count(), 0)
    await page.getByLabel('绣绷图案描述').fill('浅黄小鸭，橙色小脚')
    await generate.click()
    await button('预览绣绷成品大图').waitFor()
    assert.equal(await page.evaluate(() => window.inputs[2].subject), undefined)
    const openRecord = (id, key = 'reopen') => page.evaluate(([id, key]) => { window.openRecord = { id }; window.renderHoop(true, key) }, [id, key])
    await openRecord('1')
    await page.waitForFunction(() => document.querySelector('input[maxlength="30"]').value === 'Cookie')
    await button('移除主体图').waitFor()
    await page.evaluate(() => { window.mockFail = true })
    await generate.click()
    await page.getByText('模拟返回失败', { exact: true }).waitFor()
    assert.ok(await generate.isEnabled())
    await page.evaluate(() => { window.mockFail = false; window.openRecord = undefined; window.renderHoop(true, 'reopen2') })
    await page.waitForFunction(() => document.querySelector('textarea').value === '浅黄小鸭，橙色小脚')
    await openRecord('1', 'reopen2')
    await button('移除主体图').waitFor()
    await page.getByLabel('绣字', { exact: true }).fill('正在编辑')
    await page.evaluate(() => { window.rows = [...window.rows]; window.renderHoop(true, 'reopen2') })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.getByLabel('绣字', { exact: true }).inputValue(), '正在编辑')
    await openRecord('1', 'reopen2')
    await page.waitForFunction(() => document.querySelector('input[maxlength="30"]').value === 'Cookie')
    await openRecord('', 'reopen2')
    await button('生成结果').waitFor()
    assert.equal(await button('预览绣绷成品大图').count(), 0)
    assert.equal(await button('移除主体图').count(), 0)
    assert.ok(await generate.isDisabled())
    await page.evaluate(() => {
      window.openRecord = { id:'pending' }
      window.rows = [{ ...window.rows[0], id:'pending', pending:true, progress:{ phase:'generating', startedAt:Date.now()-18000, done:0, total:2, model:'gemini-nano-banana-3' }, images:[] }, ...window.rows]
      window.renderHoop(true, 'reopen2')
    })
    await page.getByText('正在生成绣绷…', { exact:true }).waitFor()
    await page.locator('[data-studio-progress="generating"]').waitFor()
    await screenshot('绣绷进度条')
    assert.ok(await generate.isDisabled())
    await page.evaluate(() => {
      window.rows = [{ ...window.rows[1], id:'pending', pending:false }, ...window.rows.slice(1)]
      window.renderHoop(true, 'reopen2')
    })
    await button('预览绣绷成品大图').waitFor()
    assert.equal(await page.evaluate(() => window.inputs.length), 4)
    await openRecord('', 'reopen2')
    await button('生成结果').waitFor()
    await page.evaluate(() => window.renderHoop(false, 'reopen2'))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.evaluate(() => window.pasteTest())
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await button('移除主体图').count(), 0)
    await page.evaluate(() => window.renderHoop(true, 'reopen2'))
    for (const width of [1040, 912, 805, 768, 520, 375, 320]) {
      await page.setViewportSize({ width, height: 850 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, '出现横向溢出 ' + width)
      if (width === 805 || width === 375) await screenshot('绣绷宽度' + width)
    }
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.setViewportSize({ width: 1100, height: 850 })
    await page.evaluate(async () => {
      void document.documentElement.offsetWidth
      await Promise.all(document.getAnimations().filter(item => item instanceof CSSTransition).map(item => item.finished.catch(() => {})))
    })
    await screenshot('绣绷深色')
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})
