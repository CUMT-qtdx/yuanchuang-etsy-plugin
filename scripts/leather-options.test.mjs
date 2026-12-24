import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LEATHER_RULES_VERSION, defaultLeatherSettings, leatherBlankStyles, leatherColors, leatherDisplays,
  leatherModes, leatherProducts, leatherPrompt, leatherRevisePrompt, leatherScenes, leatherTitle,
  normalizeLeatherSettings, STUDIO_MODULES, isAuxiliaryWorkroom,
} from '../.etsy-test/host.js'

test('皮革雕刻工作台已注册为正式工作台并配备规则版本', () => {
  assert.equal(LEATHER_RULES_VERSION, 'leather_rules_v1')
  assert.equal(isAuxiliaryWorkroom('leather'), true)
  const meta = STUDIO_MODULES.find(m => m.id === 'leather')
  assert.ok(meta)
  assert.equal(meta.ruleVersion, 'leather_rules_v1')
  assert.equal(leatherModes.length, 2)
  assert.equal(leatherProducts.length, 3)
  assert.equal(leatherBlankStyles.length, 6)
  assert.equal(leatherDisplays.length, 2)
  assert.equal(leatherColors.length, 10)
  assert.equal(leatherScenes.length, 5)
})

test('默认与异常配置归一化安全落回有效值，张数严格限制 1～4 张', () => {
  const normalized = normalizeLeatherSettings({ mode: 'bad', product: 'bad', blankStyle: 'x', display: 'y', color: 'z', scene: 'none', count: 99 })
  assert.deepEqual(normalized, defaultLeatherSettings)
  assert.equal(normalizeLeatherSettings({ count: 3 }).count, 3)
  assert.equal(normalizeLeatherSettings({ count: 0 }).count, 1)
})

test('素胚刻图 + 十字纹礼盒提示词严格锁定同色微凹无黑棕焦色、自动扶正礼盒并剥离白底', () => {
  const prompt = leatherPrompt({
    mode: 'blank',
    product: 'travel_set',
    blankStyle: 'saffiano_elastic_square',
    display: 'single',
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
  assert.match(prompt, /IMAGE 2 \(UPLOADED ENGRAVING ARTWORK/)
  assert.match(prompt, /NEVER paste a rectangular cutout/)
  assert.match(prompt, /WHOLESALE SAFFIANO SET C/)
  assert.match(prompt, /"XANDER"/)
})

test('参考图改款 + 多色平铺合集提示词强制去除参考图中的烫金/烫银', () => {
  const prompt = leatherPrompt({
    mode: 'redesign',
    product: 'luggage_tag',
    blankStyle: 'crazy_horse_classic',
    display: 'multi_color',
    color: 'caramel',
    scene: 'rustic_wood',
  }, { hasBase: true, hasPattern: false })
  assert.match(prompt, /BENCHMARK REFERENCE PHOTO FOR REDESIGN/)
  assert.match(prompt, /MULTI-COLOR FLAT-LAY COLLECTION/)
  assert.match(prompt, /WILDERMARKGOODS/)
  assert.match(prompt, /convert ALL lettering and artwork into pure matte dark tonal laser-burned grooves/)
})

test('局部精修提示词保留纯激光雕刻铁律且拒绝空修改要求', () => {
  assert.throws(() => leatherRevisePrompt(defaultLeatherSettings, '   '), /请写下想修改的细节/)
  const revise = leatherRevisePrompt(defaultLeatherSettings, '激光刻痕再深一些')
  assert.match(revise, /激光刻痕再深一些/)
  assert.match(revise, /PURE LASER-BURNED ENGRAVING/)
  assert.match(leatherTitle({ product: 'travel_set', display: 'multi_color', scene: 'oak_giftbox' }), /护照夹 \+ 行李牌礼盒/)
})
