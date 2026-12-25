import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CHARM_RULES_VERSION, charmLightings, charmMaterials, charmPrompt, charmRevisePrompt,
  charmScenes, charmTitle, defaultCharmSettings, normalizeCharmSettings, STUDIO_MODULES,
} from '../.etsy-test/host.js'

test('挂饰工作台内置 8 种对标场景与 2 档光线，参数归一化严格兜底', () => {
  assert.equal(CHARM_RULES_VERSION, 'charm_rules_v1')
  assert.equal(charmScenes.length, 8)
  assert.equal(charmLightings.length, 2)
  assert.deepEqual(normalizeCharmSettings({ scene: 'unknown', lighting: 'bad', count: 99, notes: '  银色蝴蝶结\u0007  ' }), {
    ...defaultCharmSettings,
    notes: '银色蝴蝶结',
  })
  assert.equal(normalizeCharmSettings({ scene: 'hand-hold', lighting: 'warm-window', count: 3 }).count, 3)
  assert.match(charmTitle({ scene: 'hand-hold', notes: '蓝蛋白石银饰' }), /挂饰 · 指尖轻提悬垂/)
  assert.equal(charmMaterials({ scene: 'bag-black' }).scene.id, 'bag-black')
})

test('挂饰提示词严格锁定零件结构、无大牌 Logo 且独立于羊毛毡/绣绷规则', () => {
  const bagPrompt = charmPrompt({ scene: 'bag-black', lighting: 'bright-minimal', notes: '把蓝色蛋白石转正面' }, true)
  assert.match(bagPrompt, /100% HARDWARE FIDELITY/)
  assert.match(bagPrompt, /ZERO logos/)
  assert.match(bagPrompt, /Image 2 is a secondary close-up angle/)
  assert.match(bagPrompt, /把蓝色蛋白石转正面/)
  assert.doesNotMatch(bagPrompt, /needle-felted|embroidery hoop|羊毛毡|绣绷/i)

  const handPrompt = charmPrompt({ scene: 'hand-hold', lighting: 'warm-window' }, false)
  assert.match(handPrompt, /FINGERTIP-HELD DANGLING SHOT/)
  assert.match(handPrompt, /5%–10%/)

  const revise = charmRevisePrompt({ scene: 'bag-black' }, '链条自然垂顺展开')
  assert.match(revise, /LOCAL REFINEMENT/)
  assert.match(revise, /链条自然垂顺展开/)
  assert.throws(() => charmRevisePrompt({}, '   '), /请写下想修改的细节/)
})

test('五工作台模块化注册表独立维护模块版本与新创作文案', () => {
  assert.deepEqual(STUDIO_MODULES.map(item => item.id), ['felt', 'hoop', 'reorder', 'charm', 'leather'])
  assert.ok(STUDIO_MODULES.every(item => /^\d+\.\d+\.\d+$/.test(item.moduleVersion) && item.newLabel === '新创作'))
})
