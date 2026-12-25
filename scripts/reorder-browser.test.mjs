// 验证新版智能批量贴纸排版工作台：多图自动识别（整齐网格/不等列平铺 vs 错综叠放 AI）、整批合并为 1 条记录、原地换版式、右上角删除、新创作重置与整组回开。
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { mkdir } from 'node:fs/promises'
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
  window.slotRegenerations = []
  window.openRecord = undefined
  window.records = []
  const root = createRoot(document.getElementById('root'))
  const generate = async input => {
    window.generations.push(input)
    const id = 'mock-batch-' + window.generations.length
    const batch = input.batch ?? [{ fileName: '合图.png', engine: 'ai', subject: input.subject, layout: input.layout }]
    const reorderBatch = batch.map((slot, index) => ({
      index,
      fileName: slot.fileName,
      engine: slot.engine,
      subject: slot.subject,
      layout: slot.layout,
      count: slot.count,
      status: 'completed',
      phase: 'completed',
      url: slot.engine === 'ai' ? slot.subject : slot.localResult,
      model: slot.engine === 'ai' ? 'gpt-image-2.6' : undefined,
      quality: slot.engine === 'ai' ? '2k' : undefined,
      durationMs: slot.engine === 'ai' ? 14000 : undefined,
      metadata: { status: slot.engine === 'ai' ? 'cleaned' : 'unchanged', reason: '已清理常规元数据', removedBlocks: 0, protectedBlocks: 0, format: 'png' },
    }))
    const record = {
      id,
      title: batch.length > 1 ? '贴纸批量重排 · ' + batch.length + '张' : '贴纸创意排版',
      createdAt: Date.now(),
      pending: false,
      subject: batch[0]?.subject,
      reorderLayout: batch.find(s => s.engine === 'ai')?.layout,
      reorderBatch,
      images: reorderBatch.map(s => ({ url: s.url, metadata: s.metadata })),
    }
    window.records = [record, ...window.records]
    window.renderStudio(true)
    return record
  }
  const regenerateSlot = async input => {
    window.slotRegenerations.push(input)
    const target = window.records.find(r => r.id === input.id)
    const updatedBatch = target.reorderBatch.map((s, idx) => idx === input.slotIndex ? { ...s, layout: input.layout } : s)
    const updated = { ...target, reorderBatch: updatedBatch }
    window.records = window.records.map(r => r.id === input.id ? updated : r)
    window.renderStudio(true)
    return updated
  }
  window.renderStudio = (active = true, openRecord = window.openRecord) => {
    window.openRecord = openRecord
    root.render(<ReorderStudio active={active} openRecord={openRecord} generate={generate} regenerateSlot={regenerateSlot} busy={false} history={window.records}
      download={(url, name) => downloadImages([{url, name}])}
      downloadBatch={items => downloadImages(items)} />)
  }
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

test('贴纸批量工作台｜整批合为 1 条记录、原地换版式、整组回开、右上角删图与新创作重置', { timeout: 60_000, skip: chromium ? false : '请安装 Playwright 或使用 PLAYWRIGHT_MODULE 指定包目录' }, async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 880 }, acceptDownloads: true })
    const page = await context.newPage(), errors = []
    page.setDefaultTimeout(6000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push('测试中发生意外网络请求') })
    await page.setContent('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{margin:0;padding:22px;background:#f6f7f4}</style><div id="root"></div></html>')
    await page.addScriptTag({ content: output[0].code })

    const button = name => page.getByRole('button', { name, exact: true })
    const screenshot = async file => {
      if (!evidence) return
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: resolve(evidence, file + '.png'), fullPage: true })
    }

    // 确认已彻底去掉旧版「商品主图 / 内容图」与「自动清除 1688 红色超值特惠」开关
    await button('选择贴纸图片（可多选）').waitFor()
    assert.equal(await page.getByText('商品主图').count(), 0)
    assert.equal(await page.getByText('超值特惠').count(), 0)
    await screenshot('批量贴纸-空状态')

    // 试用示例 -> 自动识别 3×3 并本机免费出图
    await button('试用示例').click()
    await page.locator('[data-reorder-result]').first().waitFor()
    assert.equal(await page.locator('[data-queue-item="1"]').getAttribute('data-queue-mode'), 'local-grid')
    assert.equal(await page.evaluate(() => window.generations.length), 0)

    // 再拖入 2 张合成图：1 张不等列平铺图（4+5+4=13张），1 张重叠圆堆图（AI）
    await page.evaluate(async () => {
      const makePng = async (name, draw) => {
        const c = document.createElement('canvas')
        c.width = 500; c.height = 500
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 500, 500)
        draw(ctx)
        return new File([await new Promise(r => c.toBlob(r, 'image/png'))], name, { type: 'image/png' })
      }
      const rowsSheet = await makePng('不等列平铺13贴.png', ctx => {
        const counts = [4, 5, 4]
        counts.forEach((cols, r) => {
          const cy = (r + 0.5) * (500 / 3)
          for (let i = 0; i < cols; i++) {
            const cx = (i + 0.5) * (500 / cols)
            ctx.fillStyle = `hsl(${(r * 5 + i) * 28}deg 65% 52%)`
            ctx.beginPath(); ctx.arc(cx, cy, 32, 0, Math.PI * 2); ctx.fill()
          }
        })
      })
      const pileSheet = await makePng('错综圆堆主图.png', ctx => {
        ctx.fillStyle = '#d97a54'
        ctx.beginPath(); ctx.arc(250, 250, 200, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = '#2e6f5e'
        ctx.beginPath(); ctx.arc(210, 220, 110, 0, Math.PI * 2); ctx.fill()
      })
      const transfer = new DataTransfer()
      transfer.items.add(rowsSheet)
      transfer.items.add(pileSheet)
      document.querySelector('[data-reorder-studio]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
    })

    // 验证 3 张队列顺序与自动分类：#1 local-grid, #2 local-rows (13张), #3 ai
    await page.locator('[data-queue-item="3"]').waitFor()
    assert.equal(await page.locator('[data-queue-item="1"]').getAttribute('data-queue-mode'), 'local-grid')
    assert.equal(await page.locator('[data-queue-item="2"]').getAttribute('data-queue-mode'), 'local-rows')
    assert.equal(await page.locator('[data-queue-item="3"]').getAttribute('data-queue-mode'), 'ai')
    assert.equal(await page.locator('[data-result-item]').count(), 3)
    assert.equal(await page.getByText('自动清除 1688').count(), 0)
    assert.equal(await page.getByRole('group', { name: 'AI 构图方式' }).count(), 0)
    await page.getByText('AI 主图重排设置', { exact: true }).waitFor()
    await screenshot('批量贴纸-3张混合队列')

    // 点击批量运行：整批 3 张合并为 1 次提交、1 条左侧记录（含 2 张本机图 + 1 张 AI 图）
    await page.locator('[data-reorder-batch-run]').click()
    await page.waitForFunction(() => document.querySelectorAll('[data-reorder-result]').length === 3)
    assert.equal(await page.evaluate(() => window.generations.length), 1)
    assert.equal(await page.evaluate(() => window.records.length), 1)
    assert.equal(await page.evaluate(() => window.generations[0].batch.length), 3)
    const firstLayout = await page.evaluate(() => window.generations[0].batch[2].layout.layout)
    assert.equal(firstLayout, 'square', '贴纸主图未指定形状时必须默认输出方形主图')
    assert.equal(await page.evaluate(() => window.generations[0].batch[2].layout.removeBadges), true)
    await page.locator('[data-result-item="3"] [data-reorder-model-tag]').waitFor()
    await screenshot('批量贴纸-全部3张完成')

    // 点击「换个版式」：默认仍保方形原地重排，记录总数仍为 1 条；填写其他形状时自动切换异形！
    await page.locator('[data-result-item="3"]').getByRole('button', { name: '换个版式', exact: true }).click()
    await page.waitForFunction(() => window.slotRegenerations.length === 1)
    assert.equal(await page.evaluate(() => window.records.length), 1)
    assert.equal(await page.evaluate(() => window.slotRegenerations[0].slotIndex), 2)
    assert.equal(await page.evaluate(() => window.slotRegenerations[0].layout.layout), 'square')
    await page.getByLabel('贴纸排版补充要求', { exact: true }).fill('排成银杏叶扇形并换手轻捏')
    await page.locator('[data-result-item="3"]').getByRole('button', { name: '换个版式', exact: true }).click()
    await page.waitForFunction(() => window.slotRegenerations.length === 2)
    assert.equal(await page.evaluate(() => window.slotRegenerations[1].layout.layout), 'auto')
    assert.equal(await page.evaluate(() => window.slotRegenerations[1].layout.notes), '排成银杏叶扇形并换手轻捏')

    // 验证左栏「新创作」重置指令立即清空回到上传态
    await page.evaluate(() => window.renderStudio(true, { id: '' }))
    await button('选择贴纸图片（可多选）').waitFor()
    assert.equal(await page.locator('[data-queue-item]').count(), 0)

    // 验证点击左栏 1 条批量记录，一次性还原全部 3 张原图与 3 张结果（绝不弹遮罩、不拆成单张）
    await page.evaluate(() => window.renderStudio(true, { id: 'mock-batch-1' }))
    await page.locator('[data-queue-item="3"]').waitFor()
    assert.equal(await page.locator('[data-queue-item]').count(), 3)
    assert.equal(await page.locator('[data-reorder-result]').count(), 3)
    assert.equal(await page.locator('[role="dialog"]').count(), 0)

    // 验证右上角 × 删除第 2 张后，剩下 2 张一一对应
    await button('移除第 2 张原图').click()
    assert.equal(await page.locator('[data-queue-item]').count(), 2)
    assert.equal(await page.locator('[data-result-item]').count(), 2)

    // 验证窄屏无横向溢出
    await page.setViewportSize({ width: 390, height: 820 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    assert.deepEqual(errors, [])
  } finally { await browser.close() }
})
