import test from 'node:test'
import assert from 'node:assert/strict'
import {
  HOOP_MULTI_SCENE_IDS, HOOP_RULES_VERSION, defaultHoopSettings, hoopBows, hoopDisplays, hoopFabrics,
  hoopMaterials, hoopPrompt, hoopRevisePrompt, hoopScenes, hoopScenesForDisplay, hoopShapes, hoopSizeModes,
  hoopStyles, hoopTitle, isHoopSceneAllowedForDisplay, normalizeHoopSettings, pickMultiHoopFabrics,
} from '../src/etsy/hoop/options.ts'

test('绣绷选材与实物色卡的编号、蝴蝶结和拍摄背景一致', () => {
  assert.deepEqual(hoopFabrics.map(x => x.label), ['浅蓝','棕色','本色','深绿','粉格','棕格','鼠尾草格','芥黄格','粉条纹','蓝条纹','芥黄条纹','浅蓝条纹'])
  assert.deepEqual(hoopBows.map(x => x.code + x.label), ['A碎花欧根纱','B钩花蕾丝','C蕾丝网纱','D本色棉麻','无不带蝴蝶结'])
  assert.deepEqual(hoopScenes.map(x => x.label), ['暖木桌面','浅色墙板','柔白棉麻','窗边手持','儿童房墙面','桌面木支架','手作桌平铺','牛皮礼盒拍'])
  assert.deepEqual(hoopShapes.map(x => x.label), ['圆形','椭圆形','八角形'])
  assert.deepEqual(hoopStyles.map(x => x.label), ['写实','卡通'])
})

test('1440 种基础搭配均指定针毡浅浮雕羊毛画、顶部绑环蝴蝶结或裸环无蝴蝶结、复古压花仿木框', () => {
  let count = 0
  for (const shape of hoopShapes) for (const fabric of hoopFabrics) for (const bow of hoopBows) for (const style of hoopStyles) for (const scene of hoopScenes) {
    count++
    const input = { shape: shape.id, fabric: fabric.id, bow: bow.id, style: style.id, scene: scene.id }
    const prompt = hoopPrompt(input)
    for (const part of [shape, fabric, bow, style, scene]) assert.ok(prompt.includes(part.words))
    for (const part of ['flat-to-low-relief needle-felted wool', 'vintage faux-wood rubber/resin display hoop']) assert.ok(prompt.includes(part))
    if (bow.id === 'none') {
      assert.match(prompt, /NO BOW/)
      assert.match(prompt, /antiqued-brass D-ring/)
      assert.doesNotMatch(prompt, /MANDATORY TOP BOW/)
    } else {
      assert.match(prompt, /TIED FLUSH ON THE 12 O'CLOCK RIM APEX/)
      assert.match(prompt, /ZERO metal ring poking above the knot AND ZERO brass neck\/stem peeking in a gap below the knot/)
    }
    assert.equal(hoopBows.filter(part => prompt.includes(part.words)).length, 1)
    assert.equal(hoopFabrics.filter(part => prompt.includes(part.words)).length, 1)
  }
  assert.equal(count, 2880)
})

test('主体照片、工艺样图和纯文字模式的图号与角色正确，工艺样图不能单独替代主体', () => {
  assert.throws(() => hoopPrompt({}, false, false), /上传主体图/)
  assert.throws(() => hoopPrompt({ notes: '  ' }, true, false), /上传主体图/)
  assert.match(hoopPrompt({ notes: '小鸭' }, true, false), /Image 1 is a craft reference ONLY/)
  assert.doesNotMatch(hoopPrompt({ notes: '小鸭' }, false, false), /Image [12]/)
  const both = hoopPrompt({ notes: '黑猫', name: 'MisS Kitty' }, true, true)
  assert.match(both, /Image 1 is the subject reference/)
  assert.match(both, /Image 2 is a craft reference ONLY/)
  assert.match(both, /hand-embroider exactly "MisS Kitty" once/)
  assert.match(hoopPrompt({}), /NO TEXT/)
  assert.match(hoopPrompt({ fabric: 'green', name: '毛毛' }), /warm ivory/)
  assert.match(hoopPrompt({ fabric: 'blue-stripe', name: 'Milo' }), /charcoal-black/)
})

test('旧设置和异常输入均回到有效选项，保留可见文字与张数边界', () => {
  assert.deepEqual(normalizeHoopSettings(null), defaultHoopSettings)
  assert.deepEqual(normalizeHoopSettings({ shape: 'square', bow: null, count: 9, scene: [], __proto__: { unrelated: true } }), defaultHoopSettings)
  assert.equal(hoopMaterials({ bow: 'none' }).bow.code, '无')
  assert.equal(hoopMaterials({ bow: 'invalid-bow' }).bow.code, 'D')
  assert.equal(normalizeHoopSettings({ count: 4 }).count, 4)
  assert.equal(normalizeHoopSettings({ count: 1.5 }).count, 1)
  assert.equal(normalizeHoopSettings({ notes: ' a\nb\tc ' }).notes, 'a b c')
  assert.equal(Array.from(normalizeHoopSettings({ name: '猫'.repeat(31) }).name).length, 30)
  assert.equal(normalizeHoopSettings({ notes: 'a'.repeat(620) }).notes.length, 400)
  assert.equal(hoopTitle({ name: '小狗', fabric: 'natural', shape: 'round', style: 'realistic' }), '小狗 · 本色圆形绣绷 · 写实')
})

test('多框组合墙面（v3）：传几张出几个、有大有小、全部12款实拍底布不重复混搭且保留单框兼容', () => {
  assert.equal(HOOP_RULES_VERSION, 'hoop_rules_v3')
  assert.deepEqual(hoopDisplays.map(d => d.id), ['single', 'multi'])
  assert.deepEqual(hoopSizeModes.map(m => m.id), ['varied', 'uniform'])

  // 选 8 个绣绷时，12 款仓库底布分配 8 款完全不重复的真实底布
  const eightFabrics = pickMultiHoopFabrics(8)
  assert.equal(eightFabrics.length, 8)
  assert.equal(new Set(eightFabrics.map(f => f.id)).size, 8)

  const multi = normalizeHoopSettings({ display: 'multi', hoopCount: 8, fabricMix: true, sizeMix: 'varied', bow: 'none', scene: 'panel' })
  assert.equal(multi.display, 'multi')
  assert.equal(multi.hoopCount, 8)
  assert.equal(multi.fabricMix, true)
  const prompt = hoopPrompt(multi, false, true)
  assert.match(prompt, /EXACTLY 8 separate handmade needle-felted wool embroidery hoops/)
  assert.match(prompt, /labeled #1 through #8/)
  assert.match(prompt, /NEVER write or stitch the helper numbers/)
  assert.match(prompt, /ORGANIC MIXED SIZES/)
  assert.match(prompt, /Hoop #8/)
  assert.match(prompt, /MAXIMUM REAL FABRIC VARIETY/)
  assert.match(prompt, /whitewashed vertical shiplap/)
  assert.match(prompt, /antique-brass D-ring hanging loop completely bare/)
  assert.match(hoopTitle(multi), /8框组合绣绷 · 多底布混搭/)

  // 关闭混搭时全套统一底布
  const unified = normalizeHoopSettings({ display: 'multi', hoopCount: 4, fabricMix: false, fabric: 'sage-plaid', sizeMix: 'uniform', bow: 'linen', scene: 'wood' })
  const unifiedPrompt = hoopPrompt(unified, false, true)
  assert.match(unifiedPrompt, /UNIFIED GROUND FABRIC/)
  assert.match(unifiedPrompt, /BALANCED UNIFORM SIZES/)
  assert.match(unifiedPrompt, /EXACTLY 4 separate handmade/)

  // 多框局部精修保留框数与混搭底布
  const rev = hoopRevisePrompt(multi, '把小熊调大一点')
  assert.match(rev, /Keep ALL 8 hoops/)
  assert.match(rev, /distinct real store fabrics/)
})

test('多框组合自动拦截「窗边手持 / 桌面木支架 / 牛皮礼盒拍」等单框物理冲突场景并区分手作桌平铺与柔白棉麻', () => {
  assert.deepEqual(HOOP_MULTI_SCENE_IDS, ['panel', 'nursery-wall', 'wood', 'linen', 'craft-flatlay'])
  for (const forbidden of ['hand', 'wood-easel', 'gift-box']) {
    assert.equal(isHoopSceneAllowedForDisplay(forbidden, 'multi'), false)
    assert.equal(isHoopSceneAllowedForDisplay(forbidden, 'single'), true)
    assert.equal(normalizeHoopSettings({ display: 'multi', hoopCount: 6, scene: forbidden }).scene, 'panel')
  }
  const multiSceneIds = hoopScenesForDisplay('multi').map(s => s.id)
  assert.deepEqual(multiSceneIds, ['panel', 'nursery-wall', 'wood', 'linen', 'craft-flatlay'])
  assert.equal(hoopScenesForDisplay('single').length, 8)
  assert.equal(isHoopSceneAllowedForDisplay('custom', 'multi'), true)

  const linenPrompt = hoopPrompt({ display: 'multi', hoopCount: 4, scene: 'linen', notes: '四只小动物' }, false, false)
  const craftPrompt = hoopPrompt({ display: 'multi', hoopCount: 4, scene: 'craft-flatlay', notes: '四只小动物' }, false, false)
  assert.notEqual(linenPrompt, craftPrompt)
  assert.match(craftPrompt, /ARTISAN CRAFT TABLE MULTI-HOOP FLAT-LAY/)
  assert.match(craftPrompt, /vintage brass embroidery scissors/)
})
