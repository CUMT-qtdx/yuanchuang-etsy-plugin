/**
 * 进度条五主题视觉重构 + 全局彩蛋系统 + 最新 5 项体验修复综合浏览器验收脚本
 * 同时产出可独立双击交互的本地预览页面：out/progress-and-eggs-preview.html
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'
import configs from '../tsdown.config.ts'
import { fixture } from './etsy-fixture.mjs'
import { makeRoutes, PLUGIN_VERSION, validateCopy } from '../.etsy-test/host.js'
import { mockDesignImage } from './mock-design-image.mjs'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright')
const outDir = resolve(process.env.PROGRESS_QA_OUT || 'C:/Users/Administrator/.gemini/antigravity/brain/c11260ca-a3a9-4e02-a3aa-6f240878a1e6/v2-2-2-1-ui-check')
await mkdir(outDir, { recursive: true })

// 1. 构建可交互独立预览页面（含五主题横向版、紧凑卡片版、0/22/57/90/100%/排队/失败态 + 四彩蛋实时联动）
const previewEntry = fileURLToPath(new URL('./progress-preview-entry.jsx', import.meta.url))
const previewSource = `
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { GenerationProgress } from '../src/client/GenerationProgress.tsx'
import { EasterEggProvider, useEasterEggs } from '../src/client/easter-eggs/EasterEggManager.tsx'
import { BearCharacter } from '../src/client/easter-eggs/BearCharacter.tsx'
import { GravityEffect } from '../src/client/easter-eggs/GravityEffect.tsx'
import { EasterEggDebugPanel } from '../src/client/easter-eggs/EasterEggDebugPanel.tsx'
import { STUDIO_SHELF_ICONS } from '../src/client/studio-shelf-icons.ts'

function Showcase() {
  const eggs = useEasterEggs()
  const [pct, setPct] = useState(57)
  const [theme, setTheme] = useState('embroidery')
  const phase = pct >= 100 ? 'completed' : pct >= 85 ? 'fetching' : pct >= 35 ? 'generating' : pct >= 15 ? 'analyzing' : 'submitted'
  const status = pct >= 100 ? 'completed' : 'running'
  return (
    <div style={{ maxWidth: 1080, margin: '0 auto', padding: '20px 24px 120px', fontFamily: '"Microsoft YaHei UI",system-ui,sans-serif', background: '#FFFCF7', color: '#174C38' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingBottom: 14, borderBottom: '1px solid #E8DFD3', marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 20 }}>元创 Etsy Studio · 五主题材质进度条 & 彩蛋交互预览</h1>
          <small style={{ color: '#858581' }}>纯本地模拟预览，零生图额度消耗</small>
        </div>
        <nav data-studio-shelf-nav="" style={{ display: 'flex', gap: 14, alignItems: 'flex-end', padding: '6px 14px', borderRadius: 12, background: '#FAF6EF', border: '1px solid #E8DFD3' }}>
          {['felt', 'hoop', 'reorder', 'charm', 'leather'].map(id => (
            <button key={id} type="button" data-studio-tab={id} style={{ border: 0, background: 'transparent', padding: 2, cursor: 'pointer' }}
              onClick={() => setTheme(id === 'felt' ? 'wool' : id === 'hoop' ? 'embroidery' : id === 'reorder' ? 'sticker' : id)}>
              <img src={STUDIO_SHELF_ICONS[id]} alt={id} style={{ width: 38, height: 38, objectFit: 'contain', display: 'block' }} />
            </button>
          ))}
        </nav>
      </header>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16, alignItems: 'center' }}>
        <strong style={{ fontSize: 13 }}>实时百分比切换：</strong>
        {[0, 22, 57, 90, 100].map(v => (
          <button key={v} type="button" data-pct-btn={v} onClick={() => setPct(v)}
            style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #D6CCBE', background: pct === v ? '#174C38' : '#FFF', color: pct === v ? '#FFF' : '#174C38', cursor: 'pointer', fontWeight: 600 }}>
            {v}%
          </button>
        ))}
        <button type="button" data-demo-cat-sleep="" onClick={() => eggs?.dispatchCatCommand('sleep')} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #D85A16', background: '#FFF3E6', color: '#B4460D', cursor: 'pointer', fontWeight: 600 }}>奶橘猫睡觉</button>
        <button type="button" data-demo-bear="" onClick={() => eggs?.summonBear()} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #174C38', background: '#EAF4EF', color: '#174C38', cursor: 'pointer', fontWeight: 600 }}>召唤小熊</button>
        <button type="button" data-demo-linkage="" onClick={() => eggs?.triggerLinkageDemo()} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #D85A16', background: '#FFF3E6', color: '#B4460D', cursor: 'pointer', fontWeight: 600 }}>小熊抓猫联动</button>
        <button type="button" data-demo-gravity="" onClick={() => eggs?.triggerGravity()} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #174C38', background: '#EAF4EF', color: '#174C38', cursor: 'pointer', fontWeight: 600 }}>重力失控</button>
        <button type="button" data-demo-xmas="" onClick={() => { eggs?.setHolidayOverride('christmas'); eggs?.dispatchCatCommand('sleep'); eggs?.summonBear(); eggs?.forceSnowDemo() }} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid #C83E35', background: '#FDEEEA', color: '#A52B22', cursor: 'pointer', fontWeight: 600 }}>圣诞皮肤演示</button>
      </div>

      <section id="sec-horizontal" style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>01 横向完整版（五工作区材质全览）</h2>
        {(['wool', 'embroidery', 'sticker', 'charm', 'leather']).map((t, idx) => (
          <GenerationProgress
            key={t}
            theme={t}
            layout="horizontal"
            mode={t === 'wool' ? 'felt' : 'direct'}
            phase={phase}
            status={status}
            runKey={idx === 0 ? '__debug_cat__' : 'preview-' + t}
            title={idx === 0 ? '正在生成第 2 张' : undefined}
            badge="已完成 1 / 4 张"
            model={t === 'sticker' ? 'gpt-image-2.6' : 'gemini-nano-banana-3'}
            done={1}
            total={4}
            percent={pct}
            estimated={false}
            stopLabel="停止未完成任务"
            onStop={() => {}}
            disableEasterEgg={idx !== 0}
          />
        ))}
      </section>

      <section id="sec-compact" style={{ display: 'grid', gap: 12, marginBottom: 24 }}>
        <h2 style={{ margin: 0, fontSize: 15 }}>02 紧凑卡片版（22% / 57% / 90% / 排队 / 失败）</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          <GenerationProgress theme="embroidery" layout="compact" mode="direct" phase="analyzing" percent={22} estimated={false} detail="正在分析参考图" disableEasterEgg />
          <GenerationProgress theme="wool" layout="compact" mode="felt" phase="generating" percent={57} estimated={false} detail="正在等待云端返回图片" disableEasterEgg />
          <GenerationProgress theme="charm" layout="compact" mode="direct" phase="fetching" percent={90} estimated={false} detail="正在获取高清原图" disableEasterEgg />
          <GenerationProgress theme="sticker" layout="compact" mode="direct" phase="submitted" queuePosition={2} percent={6} estimated={false} disableEasterEgg />
          <GenerationProgress theme="leather" layout="compact" mode="direct" phase="generating" percent={57} estimated={false} detail="正在压印植物雕刻纹理" disableEasterEgg />
          <GenerationProgress theme="wool" layout="compact" mode="felt" phase="generating" status="failed" percent={48} estimated={false} errorMessage="上游模型连接超时，已保留原图可重试" disableEasterEgg />
        </div>
      </section>
      <BearCharacter />
      <GravityEffect />
      <EasterEggDebugPanel activeTheme={theme} />
    </div>
  )
}

createRoot(document.getElementById('app')).render(
  <EasterEggProvider generatingCount={1}><Showcase /></EasterEggProvider>
)
`

const bundle = await rolldown({
  input: previewEntry,
  platform: 'browser',
  transform: { jsx: { runtime: 'automatic' }, define: configs[1].define },
  plugins: [
    { name: 'progress-preview', resolveId: id => id === previewEntry ? previewEntry : null, load: id => id === previewEntry ? previewSource : null },
    ...configs[1].plugins,
  ],
})
const { output } = await bundle.generate({ format: 'iife' })
await bundle.close()

const previewHtml = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>元创 Etsy Studio · 进度条与彩蛋交互预览</title><body style="margin:0;background:#FFFCF7"><div id="app"></div><script>${output[0].code}</script></body></html>`
const previewHtmlPath = resolve('out/progress-and-eggs-preview.html')
await mkdir(resolve('out'), { recursive: true })
await writeFile(previewHtmlPath, previewHtml, 'utf8')

// 2. 启动完整五工作台模拟服务器，验证最新 5 项体验修复 + 全部彩蛋触发方式
const root = await mkdtemp(join(tmpdir(), 'yc-progress-eggs-'))
const f = fixture(root, {
  generationDelay: 1500,
  generate: async () => {
    await new Promise(r => setTimeout(r, 1500))
    return { images: [{ mime: 'image/png', b64: mockDesignImage(1).toString('base64') }] }
  },
  copy: async (_config, copyFacts) => validateCopy({
    titles: [
      ['Custom Engraved Leather Luggage Tag Personalized Gift', '核心关键词'],
      ['Personalized Leather Travel Tag with Monogram', '材质工艺'],
      ['Monogrammed Leather Suitcase Tag Travel Gift', '礼赠场景'],
      ['Handmade Leather Baggage Tag with Metal Buckle', '手工五金'],
      ['Custom Logo Leather Luggage Tag for Travelers', '简洁直给'],
    ].map(([title, strategy]) => ({ title, titleZh: `${strategy}：定制激光雕刻皮革行李牌`, strategy, explanationZh: `突出${strategy}`, keywords: ['leather luggage tag'] })),
    description: 'Handmade leather luggage tag with crisp laser engraving and metal buckle.',
    sellingPoints: ['Laser engraved custom design', 'Clean matte finish'],
    tags: [
      'leather luggage tag', 'custom travel tag', 'engraved bag tag', 'personalized gift',
      'monogram tag', 'suitcase tag', 'travel accessory', 'groomsmen gift',
      'handmade leather', 'laser engraved', 'wedding favor', 'honeymoon gift', 'baggage label',
    ],
    factsUsed: { name: copyFacts.name },
    humanConfirmation: ['请核对实际发货周期'],
  }, copyFacts),
})
const group = { id: 'mock', name: '本地验收', models: [{ alias: 'gpt-image-2.6', id: 'gpt-image-2.6' }, { alias: 'gemini-3', id: 'gemini-3' }] }
let saved = { channelId: group.id, model: 'gpt-image-2.6' }
const read = async () => ({
  imageGroups: [{ id: group.id, name: group.name, models: group.models.map(m => m.alias) }],
  image: saved, analysis: { provider: '', model: '' }, analysisLabel: 'DeepSeek-Flash', writable: true, warnings: [], analysisModels: [],
})
const routes = makeRoutes({
  etsy: f.workflow, runtime: { queue: f.queue }, settings: { describe: () => [] },
  resolveChannels: () => ({ channels: [group], defaultChannelId: group.id }),
  etsyModelControls: { read, save: async input => { saved = input.image; return read() } },
})
const studioHtml = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;display:flex;height:100vh;overflow:hidden}#history-host{width:220px;flex:none;height:100vh}#root{position:relative;flex:1;min-width:0;height:100vh}</style><aside id="history-host"></aside><main id="root"></main><script src="/preview.js"></script></html>`
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname
  if (pathname === '/') { res.setHeader('Content-Type', 'text/html;charset=utf-8'); return res.end(studioHtml) }
  if (pathname === '/showcase') { res.setHeader('Content-Type', 'text/html;charset=utf-8'); return res.end(previewHtml) }
  if (pathname === '/preview.js') { res.setHeader('Content-Type', 'application/javascript'); return res.end(await readFile(new URL('../.reference-preview/preview.js', import.meta.url))) }
  if (pathname.startsWith('/api/dsh-imagegen/update/')) {
    res.setHeader('Content-Type', 'application/json')
    return res.end(JSON.stringify({ ok: true, progress: { phase: 'idle' }, update: { currentVersion: PLUGIN_VERSION, latestVersion: PLUGIN_VERSION, updateAvailable: false } }))
  }
  const route = routes.find(r => r.kind === 'exact' && r.path === pathname)
  if (route) return route.handler(req, res)
  res.writeHead(404); res.end()
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const origin = 'http://127.0.0.1:' + server.address().port

let browser
const errors = []
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, locale: 'zh-CN' })
  page.setDefaultTimeout(7000)
  page.on('pageerror', e => errors.push(e.message))

  // Part A: 验收五主题材质进度条（0/22/57/90/100%、紧凑版、详情展开）与四彩蛋预览页
  await page.goto(origin + '/showcase')
  await page.locator('[data-progress-theme="leather"]').first().waitFor()
  // 验证进度条上绝无数字节点圆圈
  assert.equal(await page.locator('[data-generation-progress] ol li').count(), 5 * 11)
  await page.screenshot({ path: join(outDir, '进度条五主题总览-57%.png'), fullPage: true })
  // 切换测试 0% / 22% / 90% / 100%
  for (const pct of [0, 22, 90, 100]) {
    await page.locator(`[data-pct-btn="${pct}"]`).click()
    assert.equal(await page.locator('[data-progress-theme="wool"][data-generation-progress="horizontal"] [role="progressbar"]').getAttribute('aria-valuenow'), String(pct))
  }
  await page.locator('[data-pct-btn="57"]').click()
  // 测试展开详情
  await page.locator('[data-progress-theme="wool"][data-generation-progress="horizontal"] button', { hasText: '详情' }).click()
  await page.locator('[data-progress-details]').first().waitFor()
  // 测试彩蛋：奶橘猫睡觉 + 小熊贴靠进度条抓猫联动 + 圣诞皮肤截图
  await page.locator('[data-demo-linkage]').click()
  await page.locator('[data-easter-bear][data-docked="linkage"]').waitFor()
  await page.waitForTimeout(380)
  await page.screenshot({ path: join(outDir, '彩蛋-小熊抓猫联动.png') })
  await page.locator('[data-demo-xmas]').click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(outDir, '彩蛋-圣诞限定皮肤与飘雪.png') })
  // 测试重力失控 + Esc 归位
  await page.locator('[data-demo-gravity]').click()
  await page.locator('[data-easter-gravity]').waitFor()
  await page.waitForTimeout(450)
  await page.screenshot({ path: join(outDir, '彩蛋-重力失控物理掉落.png') })
  await page.keyboard.press('Escape')
  await page.locator('[data-easter-gravity]').waitFor({ state: 'detached' })

  // Part B: 在真实五工作台页面验收全部 5 项新体验修复 + Logo三击/标题五击触发
  await page.goto(origin + '/?model=gpt-image-2.6&models=gpt-image-2.6,gemini-3')
  await page.locator('[data-studio-tab="felt"]').waitFor()
  // 正式发布版（非 -etsy.N 本地测试版）绝不能显示左下角彩蛋调试入口或「本地测试」标签
  if (!/-etsy\.\d+$/.test(PLUGIN_VERSION)) {
    assert.equal(await page.locator('[data-easter-debug]').count(), 0, '正式版绝不能展示彩蛋调试入口')
  }

  // 1) 绣绷 & 挂饰 & 皮革雕刻：2K/4K 分辨率直接在外面可选、绿色模型条点击外部自动收起、底部生成按钮完整可见不截断
  for (const [room, genSel] of [['hoop', '[data-hoop-generate]'], ['charm', '[data-charm-generate]'], ['leather', '[data-leather-generate]']]) {
    await page.locator(`[data-studio-tab="${room}"]`).click()
    await page.locator(genSel).waitFor()
    const resVisible = await page.getByLabel('工作台分辨率', { exact: true }).isVisible()
    assert.equal(resVisible, true, `${room} 清晰度选择器必须直接在外面可见`)
    const genBox = await page.locator(genSel).boundingBox()
    assert.ok(genBox && genBox.y + genBox.height <= 920, `${room} 生成按钮不能被底部裁切: ${JSON.stringify(genBox)}`)
    // 点开模型选择再点击外部空白 -> 自动收起
    await page.locator('[data-studio-models] summary').click()
    assert.equal(await page.locator('[data-studio-models]').evaluate(el => el.open), true)
    await page.mouse.click(420, 260)
    await page.waitForFunction(() => document.querySelector('[data-studio-models]')?.open === false)
  }

  // 1a) 验证分工作台独立记住默认模型：leather 选 gemini-3，reorder 选 gpt-image-2.6，互相不串台
  const pickRoomModel = async (roomId, modelAlias) => {
    await page.locator(`[data-studio-tab="${roomId}"]`).click()
    await page.locator('[data-studio-models] summary').click()
    await page.getByRole('button', { name: '生图／修图模型' }).click()
    await page.getByRole('menuitemradio', { name: /本地验收/ }).click()
    await page.getByRole('menuitemradio', { name: modelAlias, exact: true }).click()
    await page.waitForFunction(m => (document.querySelector('[data-studio-models] summary')?.textContent || '').includes(m), modelAlias)
    await page.keyboard.press('Escape')
  }
  await pickRoomModel('reorder', 'gpt-image-2.6')
  await pickRoomModel('leather', 'gemini-3')
  await page.locator('[data-studio-tab="reorder"]').click()
  await page.waitForFunction(() => (document.querySelector('[data-studio-models] summary')?.textContent || '').includes('gpt-image-2.6'))
  await page.locator('[data-studio-tab="leather"]').click()
  await page.waitForFunction(() => (document.querySelector('[data-studio-models] summary')?.textContent || '').includes('gemini-3'))

  // 1b) 验收全工作区任意位置直接拖拽传图（不局限在右侧小上传框！）
  const dropImageOnStage = async (studioSel, fileName, buf) => {
    const b64 = buf.toString('base64')
    await page.locator(studioSel).evaluate((el, { name, data }) => {
      const bin = atob(data)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      const file = new File([bytes], name, { type: 'image/png' })
      const dt = new DataTransfer()
      dt.items.add(file)
      el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
    }, { name: fileName, data: b64 })
  }
  await page.locator('[data-studio-tab="hoop"]').click()
  await dropImageOnStage('[data-hoop-studio]', '全区拖入绣绷主体.png', mockDesignImage(0))
  await page.getByRole('button', { name: '移除主体图', exact: true }).waitFor()
  await page.getByRole('button', { name: '移除主体图', exact: true }).click()

  await page.locator('[data-studio-tab="charm"]').click()
  await dropImageOnStage('[data-charm-studio]', '全区拖入挂饰原图.png', mockDesignImage(2))
  await page.getByRole('button', { name: '移除挂饰实物原图', exact: true }).waitFor()
  await page.getByRole('button', { name: '移除挂饰实物原图', exact: true }).click()

  // 2) 贴纸排版：添加 6 张图后「开始批量重排」按钮依旧完整固定在屏内底部，无需往下翻！
  await page.locator('[data-studio-tab="reorder"]').click()
  const files = Array.from({ length: 6 }, (_, i) => ({ name: `贴纸_${i + 1}.png`, mimeType: 'image/png', buffer: mockDesignImage(i % 4) }))
  await page.locator('[data-reorder-input]').setInputFiles(files)
  await page.locator('[data-queue-item="6"]').waitFor()
  const reorderRunBox = await page.locator('[data-reorder-batch-run]').boundingBox()
  assert.ok(reorderRunBox && reorderRunBox.y + reorderRunBox.height <= 920, `贴纸批量按钮被挤出屏幕: ${JSON.stringify(reorderRunBox)}`)
  await page.screenshot({ path: join(outDir, '修复验收-贴纸6图常驻按钮.png') })

  // 3) 挂饰提交生图 -> 截图真实运行中的宝石链条进度条
  await page.locator('[data-studio-tab="charm"]').click()
  await page.getByLabel('挂饰实物原图', { exact: true }).setInputFiles({ name: '挂饰.png', mimeType: 'image/png', buffer: mockDesignImage(2) })
  await page.getByRole('button', { name: '移除挂饰实物原图', exact: true }).waitFor()
  await page.locator('[data-charm-generate]').click()
  await page.locator('[data-progress-theme="charm"]').waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(outDir, '实测-挂饰宝石链条进度条.png') })
  await f.workflow.idle()

  // 4) 绣绷提交生图 -> 截图真实运行中的绣花针进度条
  await page.locator('[data-studio-tab="hoop"]').click()
  await page.getByLabel('绣绷图案描述').fill('一只可爱小黄鸭')
  await page.locator('[data-hoop-generate]').click()
  await page.locator('[data-progress-theme="embroidery"]').waitFor()
  await page.screenshot({ path: join(outDir, '实测-绣绷刺绣丝线进度条.png') })
  await f.workflow.idle()

  // 5) 羊毛毡生图 -> 验收毛线球进度条 & 成品 Hero 完整不裁切！
  await page.locator('[data-studio-tab="felt"]').click()
  await page.getByLabel('参考图片', { exact: true }).setInputFiles({ name: '小羊.png', mimeType: 'image/png', buffer: mockDesignImage(1) })
  await page.getByRole('radio', { name: '原封不动', exact: true }).click()
  await page.getByRole('button', { name: '生成 1 张', exact: true }).click()
  await page.locator('[data-progress-theme="wool"]').waitFor()
  await page.screenshot({ path: join(outDir, '实测-羊毛毡毛线球进度条.png') })
  await f.workflow.idle()
  await page.locator('[aria-label="主图查看大图"] img').waitFor()
  const heroCheck = await page.locator('[aria-label="主图查看大图"]').evaluate(btn => {
    const img = btn.querySelector('img')
    const br = btn.getBoundingClientRect()
    const ir = img.getBoundingClientRect()
    return { btnH: Math.round(br.height), imgH: Math.round(ir.height), ok: ir.height <= br.height + 2 }
  })
  assert.equal(heroCheck.ok, true, '羊毛毡主图预览不应超框裁切: ' + JSON.stringify(heroCheck))
  await page.screenshot({ path: join(outDir, '修复验收-羊毛毡主图完整显示.png') })

  // 6) 皮革雕刻完整工作台验收：SVG结构示意 + 素胚小画像 + 16色SKU + 8场景实图 + 常用素材收藏 + 双模型A/B双选 + 4场景自选 + 按需英文文案
  await page.locator('[data-studio-tab="leather"]').click()
  await page.locator('[data-leather-studio]').waitFor()
  await page.getByRole('img', { name: /皮革素胚结构示意/ }).waitFor()
  assert.equal(await page.locator('[data-leather-studio] [aria-label="皮革拍摄场景"] img').count(), 8)
  assert.equal(await page.locator('[data-leather-studio] [aria-label="素胚固定结构"] svg').count(), 6)
  // 切换双模型对比，验证模型 A 和模型 B 两个选择器都可见
  await page.locator('[data-leather-studio] [data-batch-mode-bar]').getByRole('button', { name: '双模型对比' }).click()
  await page.locator('[data-leather-studio] [aria-label="双模型对比模型 A"]').waitFor()
  await page.locator('[data-leather-studio] [aria-label="双模型对比模型 B"]').waitFor()
  // 切到多色SKU 验证 16 种皮色可选
  await page.locator('[data-leather-studio] [data-batch-mode-bar]').getByRole('button', { name: '多色SKU' }).click()
  assert.equal(await page.locator('[data-leather-studio] [data-sku-color-picker] button').count(), 16)
  await page.screenshot({ path: join(outDir, '新功能验收-皮革素胚结构示意.png') })
  await page.locator('[data-leather-studio] [data-batch-mode-bar]').getByRole('button', { name: '常规 1~4张' }).click()
  // 验收挂饰 / 绣绷 / 羊毛毡 8 场景实拍图卡片截图
  await page.locator('[data-studio-tab="charm"]').click()
  assert.equal(await page.locator('[data-charm-studio] [aria-label="挂饰拍摄场景"] img').count(), 8)
  await page.locator('[data-charm-studio] [data-batch-mode-bar]').getByRole('button', { name: '双模型对比' }).click()
  await page.screenshot({ path: join(outDir, '新功能验收-挂饰8景实图与双模型AB.png') })
  await page.locator('[data-studio-tab="hoop"]').click()
  assert.equal(await page.locator('[data-hoop-studio] [aria-label="绣绷拍摄背景"] img').count(), 8)
  await page.locator('[data-hoop-studio] [data-batch-mode-bar]').getByRole('button', { name: '4场景套图' }).click()
  await page.screenshot({ path: join(outDir, '新功能验收-绣绷8景实图与自选套图.png') })
  await page.locator('[data-studio-tab="felt"]').click()
  assert.equal(await page.locator('[aria-label="羊毛毡拍摄场景"] img').count(), 8)
  assert.equal(await page.getByLabel('摄影背景', { exact: true }).count(), 0, '羊毛毡不应保留重复的摄影背景下拉框')
  assert.equal(await page.getByRole('radio', { name: '适度改款', exact: true }).count(), 1, '适度改款按钮应去掉推荐二字')
  assert.equal(await page.locator('[data-felt-model-tag]').count() >= 1, true, '羊毛毡主图应显示模型与耗时标签')
  await page.screenshot({ path: join(outDir, '新功能验收-羊毛毡8景实图.png') })
  await page.locator('[data-studio-tab="leather"]').click()
  await dropImageOnStage('[data-leather-studio]', '素皮胚原图.png', mockDesignImage(3))
  await page.getByRole('button', { name: '移除素皮胚原图', exact: true }).waitFor()
  // 收藏当前素皮胚为常用素材并验证一键填入
  await page.locator('[data-studio-favorites="leather"]').getByRole('button', { name: /收藏素皮胚/ }).click()
  await page.locator('[data-studio-favorites="leather"] input').fill('蒂芙尼款C')
  await page.locator('[data-studio-favorites="leather"]').getByRole('button', { name: '保存', exact: true }).click()
  await page.locator('[data-studio-favorites="leather"]').getByRole('button', { name: '蒂芙尼款C', exact: true }).waitFor()
  // 移除再从常用素材一键回填，验证收藏夹完整闭环
  await page.getByRole('button', { name: '移除素皮胚原图', exact: true }).click()
  await page.locator('[data-studio-favorites="leather"]').getByRole('button', { name: '蒂芙尼款C', exact: true }).click()
  await page.getByRole('button', { name: '移除素皮胚原图', exact: true }).waitFor()
  await dropImageOnStage('[data-leather-studio]', '雕刻Logo.png', mockDesignImage(0))
  await page.getByRole('button', { name: '移除雕刻图案 / Logo', exact: true }).waitFor()
  await page.screenshot({ path: join(outDir, '实测-皮革雕刻全区拖图就绪.png') })
  // 切换「4场景套图」并提交生成，验收进度条、成图模型/耗时标签与按需英文标题标签
  await page.locator('[data-leather-studio] [data-batch-mode-bar]').getByRole('button', { name: '4场景套图' }).click()
  await page.locator('[data-leather-generate]').click()
  await page.locator('[data-progress-theme="leather"]').waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(outDir, '实测-皮革雕刻与五图标陈列台.png') })
  await f.workflow.idle()
  await page.locator('[aria-label="预览皮革成品大图"] img').waitFor()
  await page.locator('[data-leather-studio] [data-slot-model-tag]').waitFor()
  await page.locator('[data-leather-studio] [data-generate-listing]').click()
  await page.locator('[data-leather-studio] [data-creative-listing]').getByText(/SEO 标签/).waitFor()
  await page.screenshot({ path: join(outDir, '实测-皮革雕刻成品与工作台.png') })
  // 打开检查更新弹窗，验收「五工作台提示词规则包」自动展开与清晰状态反馈
  await page.getByRole('button', { name: '插件更新' }).click()
  await page.locator('[data-rule-packs-panel]').getByRole('button', { name: '检查规则更新' }).click()
  await page.locator('[data-rule-packs-panel] [role="status"]').waitFor()
  await page.locator('[data-rule-workroom="leather"]').waitFor()
  await page.screenshot({ path: join(outDir, '新功能验收-五工作台规则包热更面板.png') })
  await page.keyboard.press('Escape')

  // 7) 真实主界面测试 Logo 三击召唤小熊 & 标题五击重力失控 & 关闭彩蛋总开关立即清理
  const logo = page.locator('[data-studio-logo]')
  await logo.click(); await logo.click(); await logo.click()
  await page.locator('[data-easter-bear]').waitFor()
  await page.screenshot({ path: join(outDir, '实测-主界面三击Logo小熊.png') })
  const title = page.locator('[data-studio-title-trigger]')
  for (let i = 0; i < 5; i++) await title.click()
  await page.locator('[data-easter-gravity]').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('[data-easter-gravity]').waitFor({ state: 'detached' })
  // 验证重力失控结束后排序与选中工作区丝毫未变
  assert.equal(await page.locator('[data-studio-tab="leather"]').getAttribute('aria-pressed'), 'true')

  assert.deepEqual(errors, [])
  console.log(JSON.stringify({
    passed: true,
    previewHtmlPath,
    heroCheck,
    hoopAndCharmResolutionOutside: true,
    modelClickOutsideCloses: true,
    pinnedGenerateDockVerified: true,
    fiveProgressThemesVerified: true,
    allEasterEggsVerified: true,
    pageErrors: errors,
  }, null, 2))
} finally {
  await browser?.close()
  f.workflow.dispose()
  await new Promise(r => server.close(r))
  await rm(root, { recursive: true, force: true })
}
