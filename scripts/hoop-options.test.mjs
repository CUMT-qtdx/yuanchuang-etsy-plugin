import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultHoopSettings, hoopBows, hoopFabrics, hoopMaterials, hoopPrompt, hoopScenes, hoopShapes, hoopStyles, hoopTitle, normalizeHoopSettings,
} from '../src/etsy/hoop/options.ts'

test('绣绷选材与实物色卡的编号、蝴蝶结和拍摄背景一致', () => {
  assert.deepEqual(hoopFabrics.map(x => x.label), ['浅蓝','棕色','本色','深绿','粉格','棕格','鼠尾草格','芥黄格','粉条纹','蓝条纹','芥黄条纹','浅蓝条纹'])
  assert.deepEqual(hoopBows.map(x => x.code + x.label), ['A碎花欧根纱','B钩花蕾丝','C蕾丝网纱','D本色棉麻'])
  assert.deepEqual(hoopScenes.map(x => x.label), ['暖木桌面','浅色墙板','柔白棉麻','窗边手持'])
  assert.deepEqual(hoopShapes.map(x => x.label), ['圆形','椭圆形','八角形'])
  assert.deepEqual(hoopStyles.map(x => x.label), ['写实','卡通'])
})

test('1152 种基础搭配均指定针毡浅浮雕羊毛画、唯一垂肩蝴蝶结、复古压花仿木框和古铜挂环', () => {
  let count = 0
  for (const shape of hoopShapes) for (const fabric of hoopFabrics) for (const bow of hoopBows) for (const style of hoopStyles) for (const scene of hoopScenes) {
    count++
    const input = { shape: shape.id, fabric: fabric.id, bow: bow.id, style: style.id, scene: scene.id }
    const prompt = hoopPrompt(input)
    for (const part of [shape, fabric, bow, style, scene]) assert.ok(prompt.includes(part.words))
    for (const part of ['flat-to-low-relief needle-felted wool', 'vintage faux-wood rubber/resin display hoop', 'antiqued-brass D-ring', 'MANDATORY TOP BOW']) assert.ok(prompt.includes(part))
    assert.equal(hoopBows.filter(part => prompt.includes(part.words)).length, 1)
    assert.equal(hoopFabrics.filter(part => prompt.includes(part.words)).length, 1)
  }
  assert.equal(count, 1152)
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
  assert.equal(hoopMaterials({ bow: 'none' }).bow.code, 'D')
  assert.equal(normalizeHoopSettings({ count: 4 }).count, 4)
  assert.equal(normalizeHoopSettings({ count: 1.5 }).count, 1)
  assert.equal(normalizeHoopSettings({ notes: ' a\nb\tc ' }).notes, 'a b c')
  assert.equal(Array.from(normalizeHoopSettings({ name: '猫'.repeat(31) }).name).length, 30)
  assert.equal(normalizeHoopSettings({ notes: 'a'.repeat(620) }).notes.length, 400)
  assert.equal(hoopTitle({ name: '小狗', fabric: 'natural', shape: 'round', style: 'realistic' }), '小狗 · 本色圆形绣绷 · 写实')
})
