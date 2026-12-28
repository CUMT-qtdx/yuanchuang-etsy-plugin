import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, realpath } from 'node:fs/promises'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { composeFeltPrompt, makeFeltContext, normalizePhotography, defaultPhotography, CURRENT_MATERIAL, referencePlannerSystem, resolveStyleTone, REALISTIC_MATURE_TEXTURE_V2, REALISTIC_MATURE_AESTHETIC_V2, NEGATIVE_FELT_REALISTIC_V2, NEGATIVE_FELT_V2 } from '../.etsy-test/host.js'
import { fixture, input, facts } from './etsy-fixture.mjs'

const sourcePhoto = { ...defaultPhotography(), photography_preset: 'preserve-original', preserve_background: true }
function render(photo, extra = {}) {
  return composeFeltPrompt(makeFeltContext({ basePrompt: '', stage: 'generation', task: 'redesign', materialPreset: CURRENT_MATERIAL, photography: photo, designPreservation: { version: '1.1', locks: [], source: 'reference-image' }, ...extra }), 'gemini-3.1-flash-image')
}

test('新摄影选项覆盖旧背景保留标记，白底不会被旧勾选改回原背景', () => {
  const normalized = normalizePhotography({ ...sourcePhoto, photography_preset: 'white-studio', explicit_controls: ['background'] })
  assert.equal(normalized.photography_preset, 'white-studio')
  assert.equal(normalized.preserve_background, false)
})

test('原图只保留商品，背景及占比使用独立目标并明确替换参考拍摄环境', () => {
  const photo={...defaultPhotography(),photography_preset:'white-studio',subject_height_ratio:0.5}
  const out=render(photo)
  assert.match(out.prompt,/Replace the source photographic environment/)
  assert.match(out.prompt,/seamless white|pure white/i)
  assert.match(out.prompt,/top[^\n]*\d+%[^\n]*bottom[^\n]*\d+%/i)
  assert.match(out.prompt,/original-reference occupancy is not locked/i)
  assert.doesNotMatch(out.prompt,/Preserve the source overall framing/)
})

test('显式背景和构图选择不会被旧“只改材质”备注覆盖', () => {
  const out=render({...defaultPhotography(),photography_preset:'white-studio',subject_height_ratio:0.45,explicit_controls:['background','framing']},{userRequirements:'只改材质，保留原构图'})
  assert.equal(out.photography.photography_preset,'white-studio')
  assert.equal(out.photography.framing_policy,'override_reference')
  assert.equal(out.compositionTarget.heightRatio,0.45)
})

test('主题场景在原款模式不因清空部件分析而丢失节日语境', () => {
  const out=render({...defaultPhotography(),photography_preset:'seasonal-lifestyle'}, {description:'节日 Christmas 商品'})
  assert.match(out.prompt,/Christmas/)
  assert.doesNotMatch(out.prompt,/if no clear season is specified/)
})

test('后台请求保存目标几何并加入独立构图引导，不改动原参考图片', async t=>{
  const root=await mkdtemp(path.join(tmpdir(),'photo-contract-'))
  const f=fixture(root)
  await f.workflow.ready
  t.after(async()=>{f.workflow.dispose();await f.workflow.idle();const resolved=await realpath(root);assert.equal(path.dirname(resolved).toLowerCase(),(await realpath(tmpdir())).toLowerCase());assert.ok(path.basename(resolved).startsWith('photo-contract-'));await rm(resolved,{recursive:true,force:true})})
  const photo={...defaultPhotography(),photography_preset:'home-lifestyle',subject_height_ratio:0.45}
  const original=input({count:1,autoCheck:false,copyTiming:'selected',photography:photo,facts:{...facts,requirements:''}})
  const p=await f.workflow.start(original,undefined,{creativity:'preserve'});await f.workflow.idle()
  const product=await f.workflow.get(p.id),request=f.queue.list()[0].request
  assert.equal(request.images[0],original.generation.image)
  assert.equal(request.images.length,1)
  assert.match(request.image,/^data:image\/png;base64,/)
  assert.equal(product.images[0].visualRules.compositionTarget.heightRatio,0.45)
  assert.equal(product.images[0].visualRules.compositionGuide.image,1)
  assert.match(request.prompt,/layout guide/i)
})

test('改图指令写“将场景更改为圣诞节主题”会覆盖旧的木桌/原背景预设并加入真实光学融合约束', () => {
  const fromTabletop = composeFeltPrompt(makeFeltContext({
    basePrompt: 'Needle-felted winter gnome figurine holding a small pine branch.',
    stage: 'refinement',
    task: 'redesign',
    materialPreset: CURRENT_MATERIAL,
    photography: { ...defaultPhotography(), photography_preset: 'natural-tabletop', explicit_controls: ['background'] },
    latestInstruction: '将场景更改为圣诞节主题',
  }), 'gemini-3.1-flash-image')
  assert.equal(fromTabletop.photography.photography_preset, 'custom')
  assert.equal(fromTabletop.photography.preserve_background, false)
  assert.match(fromTabletop.prompt, /将场景更改为圣诞节主题/)
  assert.match(fromTabletop.prompt, /PHOTOREALISTIC INTEGRATION/)
  assert.match(fromTabletop.prompt, /Re-light the entire product/)
  assert.match(fromTabletop.prompt, /ambient-occlusion contact shadows/)
  assert.doesNotMatch(fromTabletop.prompt, /No living-room clutter or seasonal decorations/i)

  const fromPreserve = composeFeltPrompt(makeFeltContext({
    basePrompt: 'Needle-felted raccoon hanging ornament with jute twine loop.',
    stage: 'refinement',
    task: 'felt-conversion',
    materialPreset: CURRENT_MATERIAL,
    photography: { ...sourcePhoto },
    latestInstruction: '把场景换成温馨圣诞氛围',
  }), 'gemini-3.1-flash-image')
  assert.equal(fromPreserve.photography.photography_preset, 'custom')
  assert.equal(fromPreserve.photography.preserve_background, false)
  assert.doesNotMatch(fromPreserve.prompt, /Preserve the source photographic background/)
})

test('小挂件未手动指定背景时默认切至悬挂展示，手动选桌面时避免挂绳穿帮', () => {
  const autoOrnament = composeFeltPrompt(makeFeltContext({
    basePrompt: 'Needle-felted raccoon ornament holding a mini pine tree with jute twine hanging loop.',
    stage: 'generation',
    task: 'redesign',
    materialPreset: CURRENT_MATERIAL,
    profile: { productForm: 'ornament' },
    photography: defaultPhotography('redesign'),
  }), 'gemini-3.1-flash-image')
  assert.equal(autoOrnament.photography.photography_preset, 'hanging-display')
  assert.match(autoOrnament.prompt, /natural hanging product-photography display/i)
  assert.doesNotMatch(autoOrnament.prompt, /solid-wood table/)

  const explicitTableOrnament = composeFeltPrompt(makeFeltContext({
    basePrompt: 'Needle-felted raccoon ornament with jute twine hanging loop.',
    stage: 'generation',
    task: 'redesign',
    materialPreset: CURRENT_MATERIAL,
    profile: { productForm: 'ornament' },
    photography: { ...defaultPhotography('redesign'), photography_preset: 'natural-tabletop', explicit_controls: ['background'] },
  }), 'gemini-3.1-flash-image')
  assert.equal(explicitTableOrnament.photography.photography_preset, 'natural-tabletop')
  assert.match(explicitTableOrnament.prompt, /never draw a taut rope pulling upward from empty space while the ornament simultaneously stands on a tabletop/i)
})

test('主题生活场景自动识别森系/万圣/圣诞等主题，不退回生硬灰墙', () => {
  const woodland = render({ ...defaultPhotography(), photography_preset: 'seasonal-lifestyle' }, { userRequirements: '森林蘑菇小精灵' })
  assert.match(woodland.prompt, /woodland\/cottage-core/i)
  assert.match(woodland.prompt, /PHOTOREALISTIC INTEGRATION/)

  const halloween = render({ ...defaultPhotography(), photography_preset: 'seasonal-lifestyle' }, { userRequirements: '万圣节女巫帽小黑猫' })
  assert.match(halloween.prompt, /autumn-evening wooden shelf/i)
})

test('LanStudioAU 对标写实成熟风：新增两款经典场景、全线去除暖黄太阳光且风格切换生效', () => {
  const ww = normalizePhotography({ ...defaultPhotography(), photography_preset: 'whitewashed-wood', style_tone: 'realistic', explicit_controls: ['background'] })
  assert.equal(ww.photography_preset, 'whitewashed-wood')
  assert.equal(ww.style_tone, 'realistic')
  const wwOut = composeFeltPrompt(makeFeltContext({ basePrompt: 'Needle-felted lop-eared bunny figurine seated calmly.', stage: 'generation', task: 'redesign', materialPreset: CURRENT_MATERIAL, photography: ww }), 'gemini-3.1-flash-image')
  assert.match(wwOut.prompt, /whitewashed \/ pale off-white painted wooden plank tabletop/i)
  assert.match(wwOut.prompt, /matte muted sage-grey/i)
  assert.match(wwOut.prompt, /overcast|north-facing/i)
  assert.doesNotMatch(wwOut.prompt, /warm golden|afternoon sunlight|sunlit/i)
  assert.ok(wwOut.prompt.includes(REALISTIC_MATURE_TEXTURE_V2))
  assert.ok(wwOut.prompt.includes(REALISTIC_MATURE_AESTHETIC_V2))
  assert.ok(wwOut.prompt.includes(NEGATIVE_FELT_REALISTIC_V2))

  const sg = normalizePhotography({ ...defaultPhotography(), photography_preset: 'soft-grey-felt', explicit_controls: ['background'] })
  assert.equal(sg.photography_preset, 'soft-grey-felt')
  assert.equal(resolveStyleTone(sg), 'realistic')
  const sgOut = composeFeltPrompt(makeFeltContext({ basePrompt: 'Needle-felted red panda standing on all fours.', stage: 'generation', task: 'redesign', materialPreset: CURRENT_MATERIAL, photography: sg }), 'gemini-3.1-flash-image')
  assert.match(sgOut.prompt, /cool-grey wool-felt/i)
  assert.doesNotMatch(sgOut.prompt, /warm golden|afternoon sunlight|sunlit/i)

  const tableOut = composeFeltPrompt(makeFeltContext({ basePrompt: 'Needle-felted ferret standing upright.', stage: 'generation', task: 'redesign', materialPreset: CURRENT_MATERIAL, photography: { ...defaultPhotography(), photography_preset: 'natural-tabletop', explicit_controls: ['background'] } }), 'gemini-3.1-flash-image')
  assert.match(tableOut.prompt, /solid-wood table/i)
  assert.doesNotMatch(tableOut.prompt, /warm golden|afternoon sunlight|sunlit/i)

  const cute = normalizePhotography({ ...defaultPhotography(), photography_preset: 'natural-tabletop', style_tone: 'gentle-cute', explicit_controls: ['background'] })
  const cuteOut = composeFeltPrompt(makeFeltContext({ basePrompt: 'Needle-felted doll.', stage: 'generation', task: 'redesign', materialPreset: CURRENT_MATERIAL, photography: cute }), 'gemini-3.1-flash-image')
  assert.ok(!cuteOut.prompt.includes(REALISTIC_MATURE_AESTHETIC_V2))
  assert.ok(!cuteOut.prompt.includes(REALISTIC_MATURE_TEXTURE_V2))
  assert.ok(cuteOut.prompt.includes(NEGATIVE_FELT_V2))

  // 原封不动模式保留写实原毛质感，但不注入改比例审美段，避免破坏原款锁。
  const preserveOut = render({ ...defaultPhotography(), photography_preset: 'whitewashed-wood', style_tone: 'realistic', explicit_controls: ['background'] })
  assert.ok(preserveOut.prompt.includes(REALISTIC_MATURE_TEXTURE_V2))
  assert.ok(!preserveOut.prompt.includes(REALISTIC_MATURE_AESTHETIC_V2))

  // 规划模型提示词随 style_tone 切换。
  const realisticPlanner = referencePlannerSystem('balanced', { count: 4, task: 'redesign', references: [], materialPreset: CURRENT_MATERIAL, photography: ww })
  assert.match(realisticPlanner, /写实成熟风/)
  assert.match(realisticPlanner, /粉色腮红/)
  const cutePlanner = referencePlannerSystem('balanced', { count: 4, task: 'redesign', references: [], materialPreset: CURRENT_MATERIAL, photography: cute })
  assert.match(cutePlanner, /温和萌系/)
  assert.doesNotMatch(cutePlanner, /严禁在用户未要求时自行改成大头/)
})
