import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  applyRemoteRulePack, applyRulePackAppendix, checkRemoteRulePacks, clearRulePackCache,
  creativeStart, listRulePackStatuses, resetRulePack, setImageDataRoot, syncRemoteRulePacks, validateCopy,
} from '../.etsy-test/host.js'
import { fixture } from './etsy-fixture.mjs'

const norm = req => ({ ok: true, request: req })

test('独立规则包热更新：按工作台单独生效、附加提示词并支持安全还原内置', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'yc-rulepacks-'))
  try {
    setImageDataRoot(dir)
    clearRulePackCache()
    const initial = listRulePackStatuses()
    assert.equal(initial.items.length, 5)
    assert.ok(initial.items.every(i => i.source === 'builtin'))

    const staleManifest = {
      schema: 1,
      updatedAt: '2026-12-25T12:00:00Z',
      packs: {
        leather: {
          schema: 1,
          workroom: 'leather',
          ruleVersion: 'leather_rules_v1_1',
          updatedAt: '2026-12-25T12:00:00Z',
          summary: '低于内置 v2 的旧版规则包应被防降级拦截',
          promptAppendix: 'STALE_RULE_MUST_NOT_APPLY',
        },
      },
    }
    const staleChecked = await checkRemoteRulePacks('https://mock.local/manifest.json', async () => new Response(JSON.stringify(staleManifest), { status: 200 }))
    assert.equal(staleChecked.items.find(i => i.workroom === 'leather')?.updateAvailable, false)
    await assert.rejects(() => applyRemoteRulePack('leather'), /降级/)
    const staleSynced = await syncRemoteRulePacks('https://mock.local/manifest.json', async () => ({ ok: true, json: async () => staleManifest }))
    assert.equal(staleSynced.updated.length, 0)
    assert.equal(applyRulePackAppendix('leather', 'BASE_PROMPT', 'oak_giftbox'), 'BASE_PROMPT')

    const fakeManifest = {
      schema: 1,
      updatedAt: '2026-12-29T12:00:00Z',
      packs: {
        leather: {
          schema: 1,
          workroom: 'leather',
          ruleVersion: 'leather_rules_v2_1',
          updatedAt: '2026-12-29T12:00:00Z',
          summary: '强化十字纹同色微凹立体边缘光',
          promptAppendix: 'HOTFIX_RULE: Keep Saffiano deboss crisp.',
          sceneAppendices: { oak_giftbox: 'HOTFIX_BOX: Keep gift bag softly angled.' },
        },
      },
    }
    const checked = await checkRemoteRulePacks('https://mock.local/manifest.json', async () => new Response(JSON.stringify(fakeManifest), { status: 200 }))
    assert.equal(checked.items.find(i => i.workroom === 'leather')?.updateAvailable, true)
    assert.equal(checked.items.find(i => i.workroom === 'hoop')?.updateAvailable, false)

    await applyRemoteRulePack('leather')
    const after = listRulePackStatuses()
    assert.equal(after.items.find(i => i.workroom === 'leather')?.source, 'hot-updated')
    assert.equal(after.items.find(i => i.workroom === 'leather')?.activeRuleVersion, 'leather_rules_v2_1')
    assert.equal(after.items.find(i => i.workroom === 'charm')?.source, 'builtin')

    const enhanced = applyRulePackAppendix('leather', 'BASE_PROMPT', 'oak_giftbox')
    assert.match(enhanced, /HOTFIX_RULE: Keep Saffiano deboss crisp/)
    assert.match(enhanced, /HOTFIX_BOX: Keep gift bag softly angled/)
    assert.equal(applyRulePackAppendix('charm', 'CHARM_BASE'), 'CHARM_BASE')

    resetRulePack('leather')
    assert.equal(applyRulePackAppendix('leather', 'BASE_PROMPT', 'oak_giftbox'), 'BASE_PROMPT')

    // 验证静默自动同步：一次 syncRemoteRulePacks 自动把新版热写入并立即可用，无需重启
    const synced = await syncRemoteRulePacks('https://mock.local/manifest.json', async () => ({ ok: true, json: async () => fakeManifest }))
    assert.equal(synced.updated.length, 1)
    assert.equal(synced.updated[0].workroom, 'leather')
    assert.match(applyRulePackAppendix('leather', 'BASE_PROMPT', 'oak_giftbox'), /HOTFIX_RULE/)
  } finally {
    clearRulePackCache()
    await rm(dir, { recursive: true, force: true })
  }
})

test('多槽并发：4场景套图、皮革多色SKU批出与双模型A/B对比均可正确拆槽', () => {
  const baseBody = {
    kind: 'leather',
    requestKey: 'req-12345678',
    generation: { model: 'gemini-nano-banana-3', channelId: 'ch-a', quality: '2k' },
    settings: { mode: 'blank', product: 'luggage_tag', blankStyle: 'crazy_horse_classic', display: 'single', color: 'caramel', scene: 'rustic_wood', count: 1 },
  }
  const suite = creativeStart({ ...baseBody, batchMode: 'suite' }, norm)
  assert.equal(suite.count, 4)
  assert.equal(suite.creativeSlots?.length, 4)
  assert.deepEqual(suite.creativeSlots?.map(s => s.label), ['复古实木桌面', '暖米石材台面', '复古皮箱挂拍', '复古地图平铺'])

  const customSuite = creativeStart({ ...baseBody, batchMode: 'suite', suiteScenes: ['airport_coffee', 'hand_hold', 'clean_studio'] }, norm)
  assert.equal(customSuite.count, 3)
  assert.deepEqual(customSuite.creativeSlots?.map(s => s.label), ['旅途咖啡桌', '手持特写拍', '极简暖白棚拍'])

  const sku = creativeStart({ ...baseBody, batchMode: 'multi-color-sku', skuColors: ['caramel', 'forest', 'dusty_rose', 'sage_green'] }, norm)
  assert.equal(sku.count, 4)
  assert.deepEqual(sku.creativeSlots?.map(s => s.label), ['焦糖棕', '森林墨绿', '干枯玫瑰粉', '鼠尾草绿'])

  const ab = creativeStart({
    ...baseBody,
    batchMode: 'ab-compare',
    compareModelA: { channelId: 'ch-a', model: 'gemini-nano-banana-3' },
    compareModel: { channelId: 'ch-b', model: 'gpt-image-2.6' },
  }, norm)
  assert.equal(ab.count, 2)
  assert.equal(ab.creativeSlots?.[0].request.model, 'gemini-nano-banana-3')
  assert.equal(ab.creativeSlots?.[1].request.model, 'gpt-image-2.6')

  const customBg = creativeStart({
    ...baseBody,
    settings: { ...baseBody.settings, scene: 'custom', customScene: '深绿丝绒礼盒与复古机票' },
  }, norm)
  assert.match(customBg.generation.prompt, /深绿丝绒礼盒与复古机票/)
})

test('单张失败原地补跑不重跑已成功的兄弟图，且按需生成英文标题与标签不自动扣费', async () => {
  const root = await mkdtemp(join(tmpdir(), 'yc-retry-listing-'))
  let genCount = 0
  const f = fixture(root, {
    failGeneration: idx => idx === 2,
    generate: async req => {
      genCount++
      return { images: [{ mime: 'image/png', b64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==' }] }
    },
    copy: async (_config, copyFacts) => validateCopy({
      titles: [
        ['Custom Engraved Leather Luggage Tag Personalized Gift', '核心关键词'],
        ['Personalized Crazy Horse Leather Travel Tag with Monogram', '材质工艺'],
        ['Monogrammed Leather Suitcase Tag Engraved Travel Gift', '礼赠场景'],
        ['Handmade Leather Baggage Tag with Brass Buckle', '手工五金'],
        ['Custom Logo Leather Luggage Tag for Travelers', '简洁直给'],
      ].map(([title, strategy]) => ({ title, titleZh: `${strategy}：定制雕刻皮革行李牌`, strategy, explanationZh: `突出${strategy}`, keywords: ['leather luggage tag'] })),
      description: 'Handmade leather luggage tag with matte laser engraving and metal buckle.',
      sellingPoints: ['Custom laser engraved leather tag', 'Durable metal buckle strap'],
      tags: [
        'leather luggage tag', 'custom travel tag', 'engraved bag tag', 'personalized gift',
        'monogram tag', 'suitcase tag', 'travel accessory', 'groomsmen gift',
        'handmade leather', 'laser engraved', 'wedding favor', 'honeymoon gift', 'baggage label',
      ],
      factsUsed: { name: copyFacts.name },
      humanConfirmation: ['请核对实际尺寸与发货周期'],
    }, copyFacts),
  })
  try {
    const start = creativeStart({
      kind: 'leather',
      requestKey: 'req-retry-001',
      batchMode: 'ab-compare',
      compareModel: { channelId: 'mock', model: 'gpt-image-2.6' },
      generation: { model: 'gemini-nano-banana-3', channelId: 'mock', quality: '2k' },
      settings: { mode: 'blank', product: 'luggage_tag', blankStyle: 'crazy_horse_classic', color: 'caramel', scene: 'rustic_wood', count: 1 },
    }, norm)
    const started = await f.workflow.start(start)
    await f.workflow.idle()
    const afterFirst = await f.workflow.get(started.id)
    assert.equal(afterFirst.images[0].generation.status, 'completed')
    assert.equal(afterFirst.images[1].generation.status, 'failed')
    assert.equal(f.counts.copy, 0, '未点击前绝不自动调用文案模型')

    // 仅补跑失败的第 2 张，已成功的第 1 张文件保持原样
    const origFile0 = afterFirst.images[0].files[0]
    await f.workflow.retryCreativeSlot(started.id, afterFirst.images[1].id)
    await f.workflow.idle()
    const afterRetry = await f.workflow.get(started.id)
    assert.equal(afterRetry.images[0].files[0], origFile0)
    assert.equal(afterRetry.images[1].generation.status, 'completed')
    assert.equal(genCount, 2, '第1次1张成功+第2次只补跑失败的1张，共成功生成2次')

    // 按需生成英文标题与 13 标签
    const withListing = await f.workflow.generateCreativeListing(started.id, afterRetry.images[0].id)
    assert.equal(f.counts.copy, 1)
    assert.ok(withListing.creativeCopies?.[afterRetry.images[0].id]?.titles.length >= 1)
    assert.ok(withListing.creativeCopies?.[afterRetry.images[0].id]?.tags.length >= 1)
  } finally {
    f.workflow.dispose()
    await rm(root, { recursive: true, force: true })
  }
})
