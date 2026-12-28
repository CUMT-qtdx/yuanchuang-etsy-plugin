import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LEATHER_MULTI_COLOR_SCENE_IDS, LEATHER_RULES_VERSION, creativeStart, defaultLeatherSettings, isLeatherSceneAllowed,
  leatherBlankStyles, leatherColors, leatherDisplays, leatherEngraveTones, leatherModes, leatherProducts,
  leatherPrompt, leatherRevisePrompt, leatherScenes, leatherScenesFor, leatherTitle, normalizeLeatherSettings,
  STUDIO_MODULES, isAuxiliaryWorkroom,
} from '../.etsy-test/host.js'

const norm = req => ({ ok: true, request: req })
const pngDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=='

test('皮革雕刻工作台已升级至 leather_rules_v2 并注册全品类、三工艺与锁景质感精修模式', () => {
  assert.equal(LEATHER_RULES_VERSION, 'leather_rules_v2')
  assert.equal(isAuxiliaryWorkroom('leather'), true)
  const meta = STUDIO_MODULES.find(m => m.id === 'leather')
  assert.ok(meta)
  assert.equal(meta.ruleVersion, 'leather_rules_v2')
  assert.deepEqual(leatherModes.map(m => m.id), ['blank', 'redesign', 'texture_only'])
  assert.deepEqual(leatherProducts.map(p => p.id), ['any_leather', 'luggage_tag', 'passport_holder', 'travel_set'])
  assert.ok(leatherEngraveTones.some(t => t.id === 'auto' && t.label === '激光雕刻原色'))
  assert.ok(leatherEngraveTones.some(t => t.id === 'gold_foil' && t.label === '金箔色'))
  assert.ok(leatherEngraveTones.some(t => t.id === 'silver_foil' && t.label === '银箔色'))
  assert.equal(leatherBlankStyles.length, 6)
  assert.equal(leatherDisplays.length, 2)
  assert.equal(leatherColors.length, 17)
  assert.equal(leatherScenes.length, 8)
})

test('默认与异常配置归一化安全落回有效值，张数严格限制 1～4 张', () => {
  const normalized = normalizeLeatherSettings({ mode: 'bad', product: 'bad', blankStyle: 'x', display: 'y', color: 'z', scene: 'none', count: 99 })
  assert.deepEqual(normalized, defaultLeatherSettings)
  assert.equal(normalizeLeatherSettings({ count: 3 }).count, 3)
  assert.equal(normalizeLeatherSettings({ count: 0 }).count, 1)
  assert.equal(normalizeLeatherSettings({ mode: 'texture_only' }).ratio, 'auto')
})

test('素胚刻图 + 十字纹礼盒提示词严格锁定同色微凹无黑棕焦色、自动扶正礼盒并剥离白底', () => {
  const prompt = leatherPrompt({
    mode: 'blank',
    product: 'travel_set',
    blankStyle: 'saffiano_elastic_square',
    display: 'single',
    engraveTone: 'auto',
    color: 'tiffany',
    scene: 'oak_giftbox',
    engravingText: 'XANDER',
  }, { hasBase: true, hasPattern: true })
  assert.match(prompt, /PURE TONE-ON-TONE RECESSED LASER ENGRAVING/)
  assert.match(prompt, /ZERO FOREIGN BROWN OR BLACK BURNT INK COLOR/)
  assert.match(prompt, /MANDATORY UPRIGHT BOX ORIENTATION/)
  assert.match(prompt, /ZERO gold foil stamping/)
  assert.match(prompt, /ZERO silver foil stamping/)
  assert.match(prompt, /IMAGE 1 \(MAKER’S REAL BLANK LEATHER PHOTO/)
  assert.match(prompt, /IMAGE 2 \(UPLOADED PERSONALIZATION ARTWORK/)
  assert.match(prompt, /NEVER paste a rectangular cutout/)
  assert.match(prompt, /WHOLESALE SAFFIANO SET C/)
  assert.match(prompt, /"XANDER"/)
})

test('不限款任意皮具 + 三种工艺（激光原色 / 金箔色 / 银箔色）准确生成对应物理光学规则', () => {
  const doppLaser = leatherPrompt({
    mode: 'blank',
    product: 'any_leather',
    blankStyle: 'saffiano_elastic_square', // 切到不限款时必须忽略残留的十字纹固定素胚
    engraveTone: 'auto',
    color: 'keep',
    scene: 'rustic_wood',
    engravingText: 'DAVID',
  }, { hasBase: true, hasPattern: false })
  assert.match(doppLaser, /OPEN \/ ANY LEATHER GOOD/)
  assert.match(doppLaser, /dopp kit \/ toiletry bag/)
  assert.match(doppLaser, /ADAPTIVE REALISTIC RECESSED LASER ENGRAVING/)
  assert.match(doppLaser, /ZERO metallic gold or silver foil/)
  assert.doesNotMatch(doppLaser, /WHOLESALE SAFFIANO SET C/)

  const doppDarkBurn = leatherPrompt({
    mode: 'blank',
    product: 'any_leather',
    engraveTone: 'dark_burn',
    color: 'caramel',
    scene: 'rustic_wood',
    notes: '棕色真皮洗漱包',
  }, { hasBase: false, hasPattern: false })
  assert.match(doppDarkBurn, /PURE LASER-BURNED ENGRAVING/)
  assert.match(doppDarkBurn, /ZERO gold foil stamping/)

  const goldPrompt = leatherPrompt({
    mode: 'blank',
    product: 'any_leather',
    engraveTone: 'gold_foil',
    color: 'forest',
    scene: 'suitcase',
    engravingText: 'JFL',
  }, { hasBase: true, hasPattern: false })
  assert.match(goldPrompt, /AUTHENTIC RECESSED GOLD FOIL STAMPING CRAFT/)
  assert.match(goldPrompt, /METALLIC GOLD FOIL DEBOSSING/)
  assert.doesNotMatch(goldPrompt, /ZERO gold foil stamping/)

  const silverPrompt = leatherPrompt({
    mode: 'blank',
    product: 'any_leather',
    engraveTone: 'silver_foil',
    color: 'navy',
    scene: 'hand_hold',
    engravingText: 'A.S.',
  }, { hasBase: true, hasPattern: false })
  assert.match(silverPrompt, /AUTHENTIC RECESSED SILVER FOIL STAMPING CRAFT/)
  assert.match(silverPrompt, /METALLIC SILVER FOIL DEBOSSING/)
  assert.doesNotMatch(silverPrompt, /ZERO silver foil stamping/)
})

test('仅改雕刻质感模式（texture_only）严格锁定原图背景与摆放位置、要求必传原图且支持金银箔/原色切换', () => {
  assert.throws(() => leatherPrompt({ mode: 'texture_only', engraveTone: 'auto' }, { hasBase: false, hasPattern: false }), /请先上传一张已排好场景的原图/)
  assert.throws(() => creativeStart({
    kind: 'leather',
    requestKey: 'req-tex-missing',
    generation: { model: 'gemini-nano-banana-3', channelId: 'ch', quality: '2k' },
    settings: { mode: 'texture_only', engraveTone: 'auto' },
  }, norm), /请先上传一张待精修原图/)

  const texLaser = leatherPrompt({ mode: 'texture_only', engraveTone: 'auto', engraveDepth: 'deep' }, { hasBase: true, hasPattern: false })
  assert.match(texLaser, /STRICT PIXEL-AND-SCENE-LOCKED TEXTURE REALISM RETOUCH/)
  assert.match(texLaser, /DO NOT move, rotate, resize, add, or remove ANY leather item/)
  assert.match(texLaser, /KEEP EXISTING MARK & POSITION 100% IDENTICAL/)
  assert.match(texLaser, /ADAPTIVE REALISTIC RECESSED LASER ENGRAVING/)
  assert.match(texLaser, /MATCH IMAGE 1 LEATHER MATERIAL AUTOMATICALLY/)
  assert.match(texLaser, /DEEP PRONOUNCED IMPRESSION/)

  const texGoldReplace = leatherPrompt({ mode: 'texture_only', engraveTone: 'gold_foil' }, { hasBase: true, hasPattern: true })
  assert.match(texGoldReplace, /IMAGE 2 \(REPLACEMENT ENGRAVING STENCIL\)/)
  assert.match(texGoldReplace, /AUTHENTIC RECESSED GOLD FOIL STAMPING CRAFT/)

  const start = creativeStart({
    kind: 'leather',
    requestKey: 'req-tex-ok-01',
    batchMode: 'suite', // 锁景模式自动忽略换场景 suite，回落标准模式不乱换背景
    subject: pngDataUrl,
    generation: { model: 'gemini-nano-banana-3', channelId: 'ch', quality: '2k' },
    settings: { mode: 'texture_only', engraveTone: 'silver_foil', count: 1 },
  }, norm)
  assert.equal(start.count, 1)
  assert.equal(start.generation.size, 'auto')
  assert.match(start.facts.name, /仅改雕刻质感 · 银箔烫银/)
})

test('参考图改款 + 多色平铺合集与局部精修遵守当前工艺', () => {
  const prompt = leatherPrompt({
    mode: 'redesign',
    product: 'luggage_tag',
    blankStyle: 'crazy_horse_classic',
    display: 'multi_color',
    engraveTone: 'auto',
    color: 'caramel',
    scene: 'rustic_wood',
  }, { hasBase: true, hasPattern: false })
  assert.match(prompt, /BENCHMARK REFERENCE PHOTO FOR REDESIGN/)
  assert.match(prompt, /MULTI-COLOR COLLECTION/)
  assert.match(prompt, /convert ALL lettering and artwork into pure matte dark tonal laser-burned grooves/)

  assert.throws(() => leatherRevisePrompt(defaultLeatherSettings, '   '), /请写下想修改的细节/)
  const reviseGold = leatherRevisePrompt({ ...defaultLeatherSettings, engraveTone: 'gold_foil' }, '金箔边缘再锐利一点')
  assert.match(reviseGold, /金箔边缘再锐利一点/)
  assert.match(reviseGold, /AUTHENTIC RECESSED GOLD FOIL STAMPING CRAFT/)
  assert.match(leatherTitle({ product: 'travel_set', display: 'multi_color', scene: 'oak_giftbox' }), /护照夹 \+ 行李牌礼盒/)
})

test('皮革多色平铺与不限款场景过滤及空输入拦截：自动阻止物理冲突背景', () => {
  assert.deepEqual(LEATHER_MULTI_COLOR_SCENE_IDS, ['rustic_wood', 'warm_stone', 'clean_studio', 'airport_coffee', 'flat_map'])
  for (const forbidden of ['hand_hold', 'suitcase', 'oak_giftbox']) {
    assert.equal(isLeatherSceneAllowed(forbidden, 'luggage_tag', 'multi_color'), false)
    assert.equal(normalizeLeatherSettings({ display: 'multi_color', scene: forbidden }).scene, 'rustic_wood')
  }
  assert.equal(isLeatherSceneAllowed('oak_giftbox', 'any_leather', 'single'), false)
  assert.equal(isLeatherSceneAllowed('oak_giftbox', 'luggage_tag', 'single'), false)
  assert.equal(isLeatherSceneAllowed('oak_giftbox', 'travel_set', 'single'), true)
  assert.equal(normalizeLeatherSettings({ product: 'any_leather', scene: 'oak_giftbox' }).scene, 'rustic_wood')
  assert.equal(leatherScenesFor('any_leather', 'single').some(s => s.id === 'oak_giftbox'), false)
  assert.deepEqual(leatherScenesFor('luggage_tag', 'multi_color').map(s => s.id), ['rustic_wood', 'warm_stone', 'clean_studio', 'airport_coffee', 'flat_map'])

  // 不限款空传图空备注必须拦截
  assert.throws(() => creativeStart({
    kind: 'leather',
    requestKey: 'req-any-empty-01',
    generation: { model: 'gemini-nano-banana-3', channelId: 'ch', quality: '2k' },
    settings: { mode: 'blank', product: 'any_leather', notes: '' },
  }, norm), /请先上传皮具实物图/)

  // 多色平铺的 4 场景套图自动剔除手持/皮箱/礼盒并保留「多色合集」标题
  const multiSuite = creativeStart({
    kind: 'leather',
    requestKey: 'req-multi-suite-01',
    batchMode: 'suite',
    suiteScenes: ['rustic_wood', 'hand_hold', 'warm_stone', 'suitcase'],
    generation: { model: 'gemini-nano-banana-3', channelId: 'ch', quality: '2k' },
    settings: { mode: 'blank', product: 'luggage_tag', display: 'multi_color' },
  }, norm)
  assert.equal(multiSuite.count, 2)
  assert.deepEqual(multiSuite.creativeSlots?.map(s => s.label), ['复古实木桌面', '暖米石材台面'])
  assert.match(multiSuite.facts.name, /多色合集/)
})
