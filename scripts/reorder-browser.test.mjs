// 使用隔离的 Chrome 和模拟生图回调，验证默认路径不会提交任何模型请求。
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { rolldown } from 'rolldown'
import configs from '../tsdown.config.ts'

const load = createRequire(import.meta.url)
let chromium
try { ({ chromium } = load(process.env.PLAYWRIGHT_MODULE || 'playwright')) }
catch (error) { if (process.env.PLAYWRIGHT_MODULE || error.code !== 'MODULE_NOT_FOUND') throw error }
const evidence = process.env.REORDER_EVIDENCE
const entry = fileURLToPath(new URL('./reorder-sandbox.jsx', import.meta.url))
const fixture = `
  import { createRoot } from 'react-dom/client'
  import { ReorderStudio } from '../src/client/ReorderStudio.tsx'
  import { downloadImages } from '../src/client/metadata-download.ts'
  window.generations = []
  const records = []
  const root = createRoot(document.getElementById('root'))
  const generate = async input => {
    window.generations.push(input)
    const record = { id:'mock', images:[{url:input.subject}], subject:input.subject, title:'合图', createdAt:Date.now(), pending:false }
    records.push(record); window.renderStudio(true)
    return record
  }
  window.renderStudio = active => root.render(<ReorderStudio active={active} generate={generate} busy={false} history={records}
    download={(url, name) => downloadImages([{url, name}])} />)
  window.renderStudio(true)
`
const build = await rolldown({
  input: entry, platform: 'browser', transform: { jsx: { runtime: 'automatic' }, define: configs[1].define },
  plugins: [
    { name: 'reorder-test', resolveId(id) { return id === entry ? entry : null }, load(id) { return id === entry ? fixture : null } },
    ...configs[1].plugins,
  ],
})
const { output } = await build.generate({ format: 'iife' })
await build.close()

test('排序工作台｜自动换位、手动分格、粘贴、重排与下载', { timeout: 60_000, skip: chromium ? false : '请安装 Playwright 或使用 PLAYWRIGHT_MODULE 指定包目录' }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1180, height: 840 }, acceptDownloads: true })
    const page = await context.newPage(), errors = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push('测试中发生意外网络请求') })
    await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{margin:0;padding:22px;background:#f6f7f4}</style><div id="root"></div></html>')
    await page.addScriptTag({ content: output[0].code })
    const button = name => page.getByRole('button', { name, exact: true })
    const original = page.locator('[data-reorder-original]')
    const result = page.locator('[data-reorder-result]')
    const input = page.locator('[data-reorder-input]')
    const screenshot = async file => {
      if (!evidence) return
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: resolve(evidence, file + '.png'), fullPage: true })
    }
    const inspect = async () => page.evaluate(async () => {
      const source = document.querySelector('[data-reorder-original]'), target = document.querySelector('[data-reorder-result]')
      await Promise.all([source.decode(), target.decode()])
      const pixels = img => {
        const canvas = document.createElement('canvas')
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer)
      }
      const a = pixels(source), b = pixels(target)
      const changed = a.some((value, i) => value !== b[i])
      a.sort(); b.sort()
      const contained = [source, target].every(img => {
        const rect = img.getBoundingClientRect()
        const box = img.closest('article, aside').getBoundingClientRect()
        return rect.width > 0 && rect.height > 0 && rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1
      })
      return { source: [source.naturalWidth, source.naturalHeight], result: [target.naturalWidth, target.naturalHeight], changed, contained,
        samePixels: a.length === b.length && a.every((v, i) => v === b[i]), noOverflow: document.documentElement.scrollWidth <= innerWidth }
    })
    const check = async (width, height = width) => {
      await result.waitFor()
      assert.deepEqual(await inspect(), { source: [width, height], result: [width, height], changed: true, contained: true, samePixels: true, noOverflow: true })
    }
    await button('选择贴纸图片').waitFor()
    await screenshot('排序入口')
    await button('试用示例').click()
    await check(1032)
    await page.getByText('本机已换位 9 格', { exact: true }).waitFor()
    await screenshot('示例排序')
    const url = await result.getAttribute('src')
    await button('再打乱一次').click()
    await page.waitForFunction(previous => { const element = document.querySelector('[data-reorder-result]'); return !!element && element.src !== previous }, url)
    await check(1032)
    await page.getByLabel('分格线', { exact: true }).check()
    const vertical = page.getByRole('slider', { name: '第 1 条竖分格线' })
    const position = Number(await vertical.getAttribute('aria-valuenow'))
    await vertical.press('ArrowRight')
    assert.equal(Number(await vertical.getAttribute('aria-valuenow')), position + 1)
    assert.equal(await result.count(), 0)
    const box = await vertical.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + 20)
    await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 7, box.y + 20); await page.mouse.up()
    assert.ok(Number(await vertical.getAttribute('aria-valuenow')) > position + 1)
    await button('按分格重排').click()
    await check(1032)
    await page.getByLabel('行数').selectOption('4')
    await page.getByLabel('列数').selectOption('4')
    await button('等分').click()
    await button('按分格重排').click()
    await page.getByText('本机已换位 16 格', { exact: true }).waitFor()
    await check(1032)
    await button('自动识别').click()
    await page.getByText('本机已换位 9 格', { exact: true }).waitFor()
    await check(1032)
    await button('放大排序结果').click()
    await page.getByRole('dialog', { name: '创作图片预览' }).waitFor()
    await page.keyboard.press('Escape')
    await button('移除合图').click()
    const paste = async () => page.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.height = canvas.width = 140
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 140, 140)
      const transfer = new DataTransfer()
      transfer.items.add(new File([await new Promise(resolve => canvas.toBlob(resolve))], '空白.png', { type: 'image/png' }))
      window.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }))
    })
    await page.evaluate(() => window.renderStudio(false))
    await page.waitForTimeout(50)
    await paste()
    assert.equal(await original.count(), 0)
    await page.evaluate(() => window.renderStudio(true))
    await page.waitForTimeout(50)
    await paste()
    await original.waitFor()
    await page.getByText('请先确认左侧分格线', { exact: true }).waitFor()
    assert.equal(await result.count(), 0)
    assert.equal(await button('下载图片').isDisabled(), true)
    for (const [columns, rows] of [[7, 3], [3, 7]]) {
      await page.evaluate(async ([cols, rows]) => {
        const canvas = document.createElement('canvas')
        canvas.width = cols * 112; canvas.height = rows * 112
        const ctx = canvas.getContext('2d')
        for (let i = 0; i < cols * rows; i++) {
          ctx.fillStyle = 'hsl(' + (i * 23) + 'deg 48% 47% / .95)'
          ctx.beginPath(); ctx.arc((i % cols + 0.5) * 112, (Math.floor(i / cols) + 0.5) * 112, 32 + i % 11, 0, Math.PI * 2); ctx.fill()
        }
        const transfer = new DataTransfer()
        transfer.items.add(new File([await new Promise(resolve => canvas.toBlob(resolve))], cols + '列透明.png', { type: 'image/png' }))
        const target = document.querySelector('[data-reorder-studio]')
        target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
      }, [columns, rows])
      await page.getByText(columns + '列透明.png', { exact: true }).waitFor()
      await page.getByText('本机已换位 21 格', { exact: true }).waitFor()
      await check(112 * columns, 112 * rows)
    }
    await page.addStyleTag({content: 'body.dark{--dsw-alias-bg-layer-1:#23282a;--dsw-alias-label-primary:#e9efed;--dsw-alias-label-secondary:#b8c4be;background:#181d1e}'})
    await page.evaluate(() => document.body.classList.add('dark'))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-reorder-studio] select')).backgroundColor === 'rgb(35, 40, 42)')
    await screenshot('透明图深色模式')
    await page.evaluate(() => document.body.classList.remove('dark'))
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-reorder-studio] select')).backgroundColor === 'rgb(255, 255, 255)')
    for (const [key, side, crop] of [['REORDER_MONKEY', 400, '400:400:118:305'], ['REORDER_TEXT', 157, '157:157:67:379']]) {
      if (!process.env[key]) continue
      const source = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', process.env[key], '-vf', 'crop=' + crop, '-frames:v', '1', '-c:v', 'png', '-f', 'image2pipe', '-'], { windowsHide: true })
      assert.equal(source.status, 0)
      await input.setInputFiles({ name: key + '.png', mimeType: 'image/png', buffer: source.stdout })
      await page.getByText(key + '.png', { exact: true }).waitFor()
      await page.getByText('本机已换位 25 格', { exact: true }).waitFor()
      await check(side)
      await screenshot(key + '-对照')
      await page.getByLabel('分格线', { exact: true }).check()
      await screenshot(key + '-分格')
      const waitDownload = page.waitForEvent('download')
      await button('下载图片').click()
      const download = await waitDownload
      assert.equal(download.suggestedFilename(), key + '_重新排序.png')
      const data = await readFile(await download.path())
      assert.equal(data.readUInt32BE(16), side); assert.equal(data.readUInt32BE(20), side)
      if (evidence) await download.saveAs(resolve(evidence, key + '-排序.png'))
      await page.locator('[data-export-notice]').click()
      await page.setViewportSize({ width: 390, height: 720 })
      await check(side)
      await screenshot(key + '-窄屏')
      await page.setViewportSize({ width: 1180, height: 840 })
    }
    assert.equal(await page.evaluate(() => window.generations.length), 0)
    await button('AI 重排 1 张').click()
    await result.waitFor()
    await page.waitForFunction(() => document.querySelector('[data-reorder-result]')?.src.startsWith('data:'))
    const finalRatio = process.env.REORDER_MONKEY || process.env.REORDER_TEXT ? '1:1' : '9:16'
    assert.deepEqual(await page.evaluate(() => window.generations.map(g => [g.ratio, g.subject.startsWith('data:image/png;base64,')])), [[finalRatio, true]])
    await button('对比原图').click()
    await button('看结果').click()
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})

test('1688 贴纸排版｜独角兽主图识别、补图、心形主角、错落平铺和导出', {
  timeout:60000, skip: !chromium || !['REORDER_SQUARE','REORDER_HEART','REORDER_NURSE'].every(k=>process.env[k]) ? '需提供三张本地贴纸验收图' : false,
}, async () => {
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try {
    const page=await browser.newPage({viewport:{width:1320,height:960},acceptDownloads:true,locale:'zh-CN'})
    page.setDefaultTimeout(6000)
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    page.on('request',req=>{ if(/^https?:/.test(req.url())) errors.push('本机排版不应联网') })
    await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{margin:0;padding:18px;background:#f6f7f4}</style><div id="root"></div></html>')
    await page.addScriptTag({content:output[0].code})
    const input=page.locator('[data-reorder-input]'), result=page.locator('[data-reorder-result]')
    const button=name=>page.getByRole('button',{name,exact:true})
    const upload=async (element,key,name)=>element.setInputFiles({name,mimeType:/\.jpe?g$/i.test(process.env[key])?'image/jpeg':'image/png',buffer:await readFile(process.env[key])})
    const shot=async name=>{
      if(evidence){await mkdir(evidence,{recursive:true});await page.screenshot({path:resolve(evidence,name+'.png'),fullPage:true,animations:'disabled'})}
    }
    const waitResult=async()=>{
      await result.waitFor()
      await result.evaluate(img=>img.decode())
      assert.ok(await result.evaluate(el=>el.naturalWidth >= 1000))
    }
    await upload(input,'REORDER_SQUARE','独角兽方形主图.jpg')
    await page.locator('[data-stack-guide]').waitFor()
    assert.equal(await button('商品主图').getAttribute('aria-pressed'),'true')
    assert.equal(await button('心形拼贴').getAttribute('aria-pressed'),'true')
    assert.equal(await result.count(),0)
    await shot('独角兽主图-排版设置')
    assert.equal(await button('下载图片').isDisabled(),true)
    await page.locator('[data-stack-generate]').click()
    await result.waitFor()
    const options=await page.evaluate(()=>window.generations.map(g=>g.layout))
    assert.deepEqual(options,[{source:'stack',layout:'heart',density:'normal',hero:'keep',removeBadges:true}])
    await upload(input,'REORDER_HEART','独角兽心形主图.jpg')
    await page.getByText('独角兽心形主图.jpg',{exact:true}).waitFor()
    assert.equal(await button('方形满铺').getAttribute('aria-pressed'),'true')
    await upload(page.getByLabel('补充同款内容图',{exact:true}),'REORDER_NURSE','独立贴纸测试图.jpg')
    await waitResult()
    assert.equal(await page.getByRole('button',{name:/将第 .* 张设为主角/}).count(),25)
    await button('将第 3 张设为主角').click()
    await waitResult()
    assert.equal(await button('将第 3 张设为主角').getAttribute('aria-pressed'),'true')
    await button('本机再排一版').click();await waitResult()
    assert.equal(await button('将第 3 张设为主角').getAttribute('aria-pressed'),'true')
    await button('回原主图').click()
    await page.locator('[data-stack-guide]').waitFor()
    await button('移除合图').click()
    await upload(input,'REORDER_NURSE','护士贴纸内容图.jpg')
    await waitResult()
    assert.equal(await button('内容图').getAttribute('aria-pressed'),'true')
    await page.getByText('本机已换位 25 格',{exact:true}).waitFor()
    await shot('内容图-原格打乱')
    await button('错落平铺').click()
    await waitResult()
    await page.getByLabel('每行贴纸数').selectOption('6')
    await waitResult();await shot('内容图-错落平铺')
    await button('商品主图').click()
    await waitResult()
    await button('将第 3 张设为主角').click()
    await waitResult()
    for(const name of ['心形拼贴','方形满铺','圆形围合','清新散铺']){
      await button(name).click();await waitResult()
      await shot('本机主图-'+name)
      const downloadEvent=page.waitForEvent('download')
      await button('下载图片').click()
      const download=await downloadEvent
      const bytes=await readFile(await download.path())
      assert.ok(bytes.readUInt32BE(16) >= 1000 && bytes.readUInt32BE(20) >= 1000)
      if(evidence)await download.saveAs(resolve(evidence,'导出-'+name+'.png'))
      await page.locator('[data-export-notice]').click()
    }
    await button('轻叠').click()
    await waitResult()
    await page.setViewportSize({width:390,height:820})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
    await shot('贴纸主图-窄屏')
    assert.equal(await page.evaluate(()=>window.generations.length),1)
    assert.deepEqual(errors,[])
  } finally {await browser.close()}
})
