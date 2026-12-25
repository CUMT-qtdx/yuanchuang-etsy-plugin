/**
 * 皮革雕刻工作台内置款式、色卡、场景与激光烧灼雕刻提示词规则（leather_rules_v1）。
 * 基于 E:\etsy\皮革模范图 全部 13 份素材、对标店铺 WildermarkGoods 风格以及四款实拍素胚礼盒原图反推整理。
 * 工艺铁律：全系列严格采用「纯激光烧灼雕刻」，禁止烫金、烫银、彩色丝印或贴纸感。
 */
export const LEATHER_RULES_VERSION = 'leather_rules_v1'

export const leatherModes = [
  {
    id: 'blank',
    label: '素胚刻图',
    hint: '传素胚原图或选固定款，把图案/文字精准激光刻上皮面',
  },
  {
    id: 'redesign',
    label: '参考图改款',
    hint: '传对标爆款参考图做改款与换色换景，自动转纯激光雕刻',
  },
] as const

export const leatherProducts = [
  {
    id: 'luggage_tag',
    label: '行李牌',
    hint: '单件或多色行李牌',
  },
  {
    id: 'passport_holder',
    label: '护照夹',
    hint: '经典竖版护照本护套',
  },
  {
    id: 'travel_set',
    label: '护照夹 + 行李牌礼盒',
    hint: '固定批发双件套礼盒',
  },
] as const

export const leatherBlankStyles = [
  {
    id: 'follow_upload',
    label: '按上传素胚原样',
    short: '按原图素胚',
    family: 'auto',
    hint: '100% 锁定你上传的实拍皮纹、外形与扣件',
    words: 'BLANK STRUCTURE LOCK: Strictly preserve the exact physical leather item(s), silhouette, corner curves, surface grain (whether smooth matte crazy-horse pull-up leather or fine diagonal Saffiano crosshatch textured leather), stitching lines, strap slot, metal clasp/buckle or black elastic closure band from the uploaded blank photo. Do NOT morph hardware or alter proportions.',
  },
  {
    id: 'crazy_horse_classic',
    label: '植鞣疯马皮经典款',
    short: '疯马皮经典',
    family: 'crazy_horse',
    hint: '哑光复古油蜡皮 · 黄铜针扣 · 粗蜡缝线',
    words: 'BLANK MATERIAL & HARDWARE (WILDERMARKGOODS CRAZY-HORSE LEATHER STYLE): Thick, rich, authentic full-grain matte crazy-horse / oiled vegetable-tanned pull-up leather with subtle natural leather pores, gentle pull-up tonal variations, burnished edges and crisp waxed-thread perimeter saddle stitching. For luggage tags: classic vertical rectangular body with softly arched rounded top, neat horizontal top strap slot, matching leather buckle strap with an antique brushed-brass pin buckle. For passport holders: vertical bifold leather cover with softly rounded outer corners and clean matching perimeter saddle stitching.',
  },
  {
    id: 'saffiano_elastic_square',
    label: '十字纹 · 绑带+方圆角',
    short: '绑带+方圆角',
    family: 'saffiano',
    hint: '细十字纹皮 · 黑色竖向松紧带护照夹 + 斜切方圆角行李牌',
    words: 'BLANK MATERIAL & HARDWARE (WHOLESALE SAFFIANO SET C — ELASTIC BAND + ASYMMETRIC ROUNDED-SQUARE TAG): Fine diagonal crosshatch-textured Saffiano leather with crisp fine perimeter stitching. Passport holder: clean vertical bifold rectangular cover with a sleek vertical matte-black elastic closure band wrapped neatly near the right edge. Luggage tag: distinctive compact square-ish silhouette with two diagonally opposite sharp-rounded corners and two broad curved corners, double recessed decorative inner contour lines, a small centered horizontal slot near the top, paired with a separate matching Saffiano leather buckle strap with a polished silver rectangular pin buckle.',
  },
  {
    id: 'saffiano_elastic_arch',
    label: '十字纹 · 绑带+圆顶',
    short: '绑带+圆顶',
    family: 'saffiano',
    hint: '细十字纹皮 · 黑色竖向松紧带护照夹 + 圆顶翻盖行李牌',
    words: 'BLANK MATERIAL & HARDWARE (WHOLESALE SAFFIANO SET D — ELASTIC BAND + ARCHED PRIVACY-FLAP TAG): Fine diagonal crosshatch-textured Saffiano leather with neat matching perimeter stitching. Passport holder: vertical bifold rectangular cover with a sleek vertical matte-black elastic closure band near the right edge. Luggage tag: classic vertical arched-top silhouette with a raised stitched front privacy flap and matching top strap loop.',
  },
  {
    id: 'saffiano_clasp_arch',
    label: '十字纹 · 金属扣+圆顶',
    short: '金属扣+圆顶',
    family: 'saffiano',
    hint: '细十字纹皮 · 银色 U 形金属框插扣护照夹 + 圆顶翻盖行李牌',
    words: 'BLANK MATERIAL & HARDWARE (WHOLESALE SAFFIANO SET A — METAL U-CLASP + ARCHED TAG): Fine diagonal crosshatch-textured Saffiano leather with crisp perimeter stitching. Passport holder: vertical bifold cover featuring a horizontal matching leather tongue strap on the right side sliding cleanly through a brushed-silver rectangular U-shaped metal clasp frame on the front cover. Luggage tag: classic vertical arched-top silhouette with a stitched front privacy cover panel and top leather strap loop.',
  },
  {
    id: 'saffiano_clasp_square',
    label: '十字纹 · 金属扣+方圆角',
    short: '金属扣+方圆角',
    family: 'saffiano',
    hint: '细十字纹皮 · 银色 U 形金属框插扣护照夹 + 方圆角行李牌',
    words: 'BLANK MATERIAL & HARDWARE (WHOLESALE SAFFIANO SET B — METAL U-CLASP + ROUNDED-SQUARE TAG): Fine diagonal crosshatch-textured Saffiano leather with crisp perimeter stitching. Passport holder: vertical bifold cover with a horizontal matching leather strap sliding cleanly through a brushed-silver rectangular U-shaped metal clasp on the right center. Luggage tag: compact rounded-square silhouette with recessed inner contour lines and a small top horizontal slot, paired with a separate matching leather strap with polished silver pin buckle.',
  },
] as const

export const leatherDisplays = [
  {
    id: 'single',
    label: '单件 / 单套展示',
    hint: '聚焦单件皮具或单套礼盒特写',
  },
  {
    id: 'multi_color',
    label: '多色平铺搭配',
    hint: '3～6 种热卖皮色错落平铺合集',
  },
] as const

export const leatherEngraveTones = [
  {
    id: 'auto',
    label: '按皮料自动匹配',
    hint: '十字纹礼盒走同色深调微凹（无黑棕焦色）；疯马皮走原皮深色烧灼',
  },
  {
    id: 'tonal_deboss',
    label: '同色微凹刻痕',
    hint: '与皮面同色系略深一阶的纯净凹刻，绝不泛黑棕色（十字纹/浅色皮必选）',
  },
  {
    id: 'dark_burn',
    label: '深色烧灼凹刻',
    hint: '深哑光激光烧灼凹刻，适合焦糖/深咖/墨绿/酒红等植鞣疯马皮',
  },
] as const

export const leatherColors = [
  {
    id: 'keep',
    label: '保持原图皮色',
    swatch: '',
    words: 'LEATHER COLOR: Strictly keep the exact leather color tone from the uploaded base/reference photo.',
  },
  {
    id: 'caramel',
    label: '焦糖棕',
    swatch: '#9B5731',
    words: 'LEATHER COLOR: Rich warm caramel-cognac brown leather with natural warm undertones and matching warm tan stitching.',
  },
  {
    id: 'espresso',
    label: '深咖棕',
    swatch: '#4B3124',
    words: 'LEATHER COLOR: Deep vintage espresso dark-chocolate brown leather with subtle worn lighter-brown pull-up highlights and warm brown stitching.',
  },
  {
    id: 'forest',
    label: '森林墨绿',
    swatch: '#254635',
    words: 'LEATHER COLOR: Deep matte forest hunter-green leather with organic muted olive-green undertones and dark green perimeter stitching.',
  },
  {
    id: 'charcoal',
    label: '曜石炭黑',
    swatch: '#2B2D30',
    words: 'LEATHER COLOR: Refined matte charcoal-black leather with subtle natural dark-slate grain sheen and clean black perimeter stitching.',
  },
  {
    id: 'burgundy',
    label: '复古酒红',
    swatch: '#8E2A2D',
    words: 'LEATHER COLOR: Rich vintage oxblood / crimson-burgundy leather with warm deep-red undertones and matching stitched edges.',
  },
  {
    id: 'navy',
    label: '雾面藏青',
    swatch: '#29435E',
    words: 'LEATHER COLOR: Dusty slate navy-blue matte leather with subtle denim-indigo undertones and neat matching perimeter stitching.',
  },
  {
    id: 'camel',
    label: '姜黄驼',
    swatch: '#C99440',
    words: 'LEATHER COLOR: Warm honey-ochre / golden camel tan leather with soft velvety matte patina and golden-tan perimeter stitching.',
  },
  {
    id: 'tiffany',
    label: '蒂芙尼蓝',
    swatch: '#62C2C5',
    words: 'LEATHER COLOR: Fresh matte Tiffany robin-egg teal / mint-aqua leather with clean tone-on-tone stitching.',
  },
  {
    id: 'sky_blue',
    label: '雾霾浅蓝',
    swatch: '#77A8D1',
    words: 'LEATHER COLOR: Clean soft powder sky-blue / dusty cornflower-blue leather with neat matching perimeter stitching.',
  },
  {
    id: 'natural_tan',
    label: '植鞣杏色',
    swatch: '#D8B289',
    words: 'LEATHER COLOR: Natural pale biscuit / vegetable-tanned saddle-beige tan leather with warm subtle pores and matching pale tan stitching.',
  },
  {
    id: 'cream_ivory',
    label: '奶油米白',
    swatch: '#EFE7DA',
    words: 'LEATHER COLOR: Clean soft warm cream-ivory / off-white leather with delicate matte grain and matching ivory perimeter stitching.',
  },
  {
    id: 'warm_taupe',
    label: '暖沙奶茶',
    swatch: '#A79382',
    words: 'LEATHER COLOR: Elegant muted warm sand-taupe / milk-tea beige-brown leather with refined matte finish and tonal taupe stitching.',
  },
  {
    id: 'dove_grey',
    label: '鸽子雾灰',
    swatch: '#9FA3A6',
    words: 'LEATHER COLOR: Refined cool-neutral matte dove-grey / light slate-grey leather with clean matching grey perimeter stitching.',
  },
  {
    id: 'dusty_rose',
    label: '干枯玫瑰粉',
    swatch: '#CFA0A4',
    words: 'LEATHER COLOR: Soft muted dusty-rose / blush mauve-pink matte leather with neat tone-on-tone stitching.',
  },
  {
    id: 'sage_green',
    label: '鼠尾草绿',
    swatch: '#8DA08E',
    words: 'LEATHER COLOR: Calm muted eucalyptus / sage-green matte leather with refined subtle texture and matching sage perimeter stitching.',
  },
  {
    id: 'terracotta',
    label: '珊瑚砖橘',
    swatch: '#C56445',
    words: 'LEATHER COLOR: Rich warm terracotta / burnt-sienna rust-orange leather with matte artisan patina and matching warm stitching.',
  },
] as const

export const leatherScenes = [
  {
    id: 'rustic_wood',
    label: '复古实木桌面',
    badge: '对标主力',
    hint: '做旧胡桃木板 · 暖侧窗光',
    words: [
      'CAMERA & SETTING (BENCHMARK WILDERMARKGOODS RUSTIC WOOD FLAT-LAY): Authentic overhead-to-slight-45-degree Etsy artisan product photograph arranged on weathered dark-walnut / warm rustic oak wooden planks showing real organic wood grain and subtle plank seams.',
      'PROPS & ATMOSPHERE: Keep props ultra-restrained and softly out of focus only in the outer corners if natural (e.g., the edge of a vintage antique brass compass, folded raw beige linen cloth, or corner of a dark leather journal—never crowding or overlapping the hero product).',
    ].join(' '),
  },
  {
    id: 'warm_stone',
    label: '暖米石材台面',
    badge: '高点击浅底',
    hint: '浅米洞石 · 棉麻与绿叶',
    words: [
      'CAMERA & SETTING (BENCHMARK BRIGHT WARM-TRAVERTINE FLAT-LAY): Crisp, bright, sunlit Etsy hero photograph on a pale warm-beige natural limestone / matte travertine stone tabletop with subtle porous mineral texture.',
      'PROPS & ATMOSPHERE: Gently frame only the far outer corners with a softly draped fold of natural oatmeal cotton-linen cloth and a delicate small sprig of olive leaves, casting crisp yet soft warm daylight shadows across the bright stone surface.',
    ].join(' '),
  },
  {
    id: 'oak_giftbox',
    label: '浅橡木礼盒拍',
    badge: '套装推荐',
    hint: '浅原木纹 · 横版黑内衬礼盒',
    words: [
      'CAMERA & SETTING (BENCHMARK UPRIGHT GIFT-BOX PRESENTATION ON LIGHT OAK WOOD): Clean, refined overhead-to-slight-angle product photograph of the leather travel set presented inside a HORIZONTAL LANDSCAPE color-matched textured presentation gift box (wider than tall, matching the leather’s exact hue) with precision-cut matte-black EVA foam insert, resting on a warm light-oak wooden desk.',
      'MANDATORY UPRIGHT BOX ORIENTATION (AUTO-ROTATE IF UPLOADED RAW PHOTO IS SIDEWAYS): Even if the uploaded phone photo of the blank box was shot rotated 90 degrees sideways, ALWAYS rotate and compose the box UPRIGHT in standard horizontal landscape orientation: (1) LEFT compartment = UPRIGHT vertical portrait Passport Holder (taller than wide; if it has an elastic band, the black band runs VERTICALLY near its right edge; engraving upright and centered to the left of the band/clasp); (2) TOP-RIGHT compartment = UPRIGHT Luggage Tag (strap slot horizontally centered at the TOP edge, engraving upright below the slot); (3) BOTTOM-RIGHT compartment (when a separate strap exists) = matching leather strap with silver buckle laid neatly HORIZONTALLY underneath the luggage tag.',
      'PROPS & ATMOSPHERE: Optionally angle the matching textured color-matched gift bag (with pale champagne satin ribbon handle) or box lid cleanly behind the right/top edge of the box on the warm oak planks. Strictly NO supplier dimension arrows, NO Chinese promotional text, NO weight/carton banners.',
    ].join(' '),
  },
  {
    id: 'suitcase',
    label: '复古皮箱挂拍',
    badge: '场景爆款',
    hint: '真皮旅行箱提手 · 旅途氛围',
    words: [
      'CAMERA & SETTING (WILDERMARKGOODS VINTAGE LEATHER SUITCASE LIFESTYLE SHOT): Intimate close-up three-quarter natural-light lifestyle product photograph with the leather luggage tag buckled cleanly onto the sturdy stitched leather handle and antique brass hardware of a vintage distressed cognac-brown leather suitcase (or resting naturally against a classic travel carry-on for passport holders).',
      'DEPTH OF FIELD: Razor-sharp focus across the entire engraved leather piece and its burned engraving lines, with creamy natural shallow depth of field softly blurring sunlit linen curtains and rustic travel background.',
    ].join(' '),
  },
  {
    id: 'clean_studio',
    label: '极简暖白棚拍',
    badge: '细节清晰',
    hint: '纯净暖白台面 · 突出刻痕',
    words: [
      'CAMERA & SETTING (CLEAN MINIMALIST STUDIO OVERHEAD): Ultra-clean, uncluttered overhead natural-daylight studio product photograph on a smooth matte warm-ivory / soft pale-stone surface with gentle diffused side light, soft realistic contact shadows and zero distracting props, maximizing clarity of the leather texture, stitching and recessed laser engraving.',
    ].join(' '),
  },
  {
    id: 'airport_coffee',
    label: '旅途咖啡桌',
    badge: '旅途氛围',
    hint: '咖啡木桌 · 拿铁与暖窗虚化',
    words: [
      'CAMERA & SETTING (COZY TRAVEL CAFE TABLETOP LIFESTYLE SHOT): Warm natural-light three-quarter lifestyle product photograph on a smooth light-oak or pale stone cafe table, placing the engraved leather item(s) crisp in the foreground while a ceramic cup of warm latte and sunlit cafe window softly blur in the distant outer corner. Authentic travel-ready Etsy storytelling with ZERO readable random text on cups or papers.',
    ].join(' '),
  },
  {
    id: 'hand_hold',
    label: '手持特写拍',
    badge: '实拍比例',
    hint: '自然手持展示 · 显厚度与尺寸',
    words: [
      'CAMERA & SETTING (NATURAL HAND-HELD SCALE CLOSE-UP): Crisp natural-daylight close-up product photograph showing one clean natural adult hand casually holding the leather passport holder (or pinching the top buckle strap of the luggage tag) so the entire front engraved face stays 100% unobstructed and razor-sharp. Softly out-of-focus sunlit travel window and warm leather carry-on luggage in the background. Show ONLY the hand and wrist, never a face.',
    ].join(' '),
  },
  {
    id: 'flat_map',
    label: '复古地图平铺',
    badge: '户外旅行',
    hint: '旧米世界地图 · 古铜罗盘点缀',
    words: [
      'CAMERA & SETTING (VINTAGE TRAVEL MAP OVERHEAD FLAT-LAY): Authentic Etsy travel-theme overhead product photograph placing the engraved leather piece(s) cleanly centered over a softly weathered vintage cream-beige paper world map laid flat on a warm wooden desk, with only the subtle edge of an antique brushed-brass pocket compass framing one outer corner. Soft directional side daylight highlighting the leather pores and recessed engraving.',
    ].join(' '),
  },
] as const

export type LeatherSceneId = typeof leatherScenes[number]['id'] | 'custom'

export const leatherRatios = ['1:1', '4:5'] as const

export interface LeatherSettings {
  mode: typeof leatherModes[number]['id']
  product: typeof leatherProducts[number]['id']
  blankStyle: typeof leatherBlankStyles[number]['id']
  display: typeof leatherDisplays[number]['id']
  engraveTone: typeof leatherEngraveTones[number]['id']
  color: typeof leatherColors[number]['id']
  scene: LeatherSceneId
  customScene?: string
  engravingText: string
  ratio: typeof leatherRatios[number]
  notes: string
  count: number
}

export const defaultLeatherSettings: LeatherSettings = {
  mode: 'blank',
  product: 'luggage_tag',
  blankStyle: 'crazy_horse_classic',
  display: 'single',
  engraveTone: 'auto',
  color: 'caramel',
  scene: 'rustic_wood',
  customScene: '',
  engravingText: '',
  ratio: '1:1',
  notes: '',
  count: 1,
}

const cleanText = (input: unknown, length: number): string => typeof input === 'string'
  ? Array.from(input.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, length).join('') : ''

function optionOf<T extends { id: string }>(options: readonly T[], id: unknown, fallback: T['id']): T {
  return options.find(option => option.id === id) ?? options.find(option => option.id === fallback)!
}

export function normalizeLeatherSettings(value?: unknown): LeatherSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const d = defaultLeatherSettings
  return {
    mode: optionOf(leatherModes, raw.mode, d.mode).id,
    product: optionOf(leatherProducts, raw.product, d.product).id,
    blankStyle: optionOf(leatherBlankStyles, raw.blankStyle, d.blankStyle).id,
    display: optionOf(leatherDisplays, raw.display, d.display).id,
    engraveTone: optionOf(leatherEngraveTones, raw.engraveTone, d.engraveTone).id,
    color: optionOf(leatherColors, raw.color, d.color).id,
    scene: raw.scene === 'custom' ? 'custom' : optionOf(leatherScenes, raw.scene, 'rustic_wood').id,
    customScene: cleanText(raw.customScene, 300),
    engravingText: cleanText(raw.engravingText, 80),
    ratio: leatherRatios.find(r => r === raw.ratio) ?? d.ratio,
    notes: cleanText(raw.notes, 400),
    count: typeof raw.count === 'number' && Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= 4 ? raw.count : d.count,
  }
}

export function leatherMaterials(input: Partial<LeatherSettings>) {
  const s = normalizeLeatherSettings(input)
  return {
    mode: optionOf(leatherModes, s.mode, defaultLeatherSettings.mode),
    product: optionOf(leatherProducts, s.product, defaultLeatherSettings.product),
    blankStyle: optionOf(leatherBlankStyles, s.blankStyle, defaultLeatherSettings.blankStyle),
    display: optionOf(leatherDisplays, s.display, defaultLeatherSettings.display),
    engraveTone: optionOf(leatherEngraveTones, s.engraveTone, defaultLeatherSettings.engraveTone),
    color: optionOf(leatherColors, s.color, defaultLeatherSettings.color),
    scene: s.scene === 'custom'
      ? { id: 'custom' as const, label: '自定义背景', badge: '自由填写', hint: '按自定义场景描述拍摄', words: `CAMERA & SETTING (USER-DEFINED PHOTOGRAPHY SCENE): Stage the custom laser-engraved leather item(s) cleanly in this user-specified real-world photography setting: ${JSON.stringify(s.customScene || 'warm natural sunlit artisan wooden studio desk')}. Match directional natural window light, realistic surface shadows and sharp focus across the leather grain and recessed engraving with zero watermarks or unrelated text.` }
      : optionOf(leatherScenes, s.scene, 'rustic_wood'),
  }
}

export function leatherTitle(input: Partial<LeatherSettings>): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  const textHint = Array.from(s.engravingText || s.notes).slice(0, 12).join('')
  const displayTag = s.display === 'multi_color' ? '多色合集' : m.color.id !== 'keep' ? m.color.label : ''
  return [textHint, m.product.label, displayTag, m.scene.label].filter(Boolean).join(' · ')
}

function isTonalDebossMode(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>): boolean {
  const isSaffianoFamily = m.blankStyle.family === 'saffiano'
    || s.product === 'travel_set'
    || s.scene === 'oak_giftbox'
    || s.color === 'tiffany'
    || s.color === 'sky_blue'
  return s.engraveTone === 'tonal_deboss' || (s.engraveTone === 'auto' && isSaffianoFamily)
}

function laserCraftLaw(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>): string {
  const useTonalDeboss = isTonalDebossMode(s, m)

  if (useTonalDeboss) {
    return [
      'PURE TONE-ON-TONE RECESSED LASER ENGRAVING / BLIND DEBOSSING (CRITICAL COLOR FIDELITY IRON LAW):',
      '- Every mark, logo, wreath, emblem and letter MUST be a clean, subtle, recessed TONE-ON-TONE laser-etched / blind-debossed impression pressed directly into the leather surface.',
      '- CRITICAL — ZERO FOREIGN BROWN OR BLACK BURNT INK COLOR: Do NOT burn dark brown, chocolate, black, or charred scorched pigment onto colored Saffiano/PU leather! The recessed engraving MUST stay strictly within the EXACT SAME HUE FAMILY as the leather itself, only 20%–35% deeper/muted in tone with soft micro-bevel shadow inside the pressed groove (for example: on Tiffany mint-teal leather, the engraved mark is strictly a refined muted deeper teal/seafoam-slate recess—NEVER brown and NEVER black; on sky-blue leather, strictly muted deeper dusty-blue—NEVER brown; on charcoal-black leather, strictly matte darker tonal charcoal recess).',
      '- STRICTLY FORBIDDEN: ZERO gold foil stamping, ZERO silver foil stamping, ZERO brown/black printed ink, ZERO glossy paint, ZERO white sticker boxes!',
      '- PHYSICAL OPTICS: Smooth matte recessed depression that follows the fine diagonal Saffiano crosshatch texture cleanly, catching delicate directional light along the crisp recessed micro-edges—100% indistinguishable from authentic factory blind-debossed / low-power tonal laser-etched travel leather sets.',
    ].join('\n')
  }

  return [
    'PURE LASER-BURNED ENGRAVING CRAFT ON CRAZY-HORSE LEATHER (NON-NEGOTIABLE IRON LAW):',
    '- Every single mark, logo, emblem, monogram, wreath and letter MUST be authentic CO2/diode LASER-BURNED ENGRAVING directly etched into the oiled vegetable-tanned crazy-horse leather surface.',
    '- STRICTLY FORBIDDEN: ZERO gold foil stamping (NO metallic gold), ZERO silver foil stamping (NO metallic silver), ZERO rose-gold foil, ZERO white/colored screen-printed paint, ZERO glossy stickers or pasted white rectangular boxes!',
    '- Even if an uploaded reference photo contains gold or silver metallic lettering, you MUST convert ALL lettering and artwork into pure matte dark tonal laser-burned grooves.',
    '- PHYSICAL OPTICS OF REAL LASER ENGRAVING: Crisp, slightly recessed debossed-charred edges burned cleanly into the leather matching its natural undertone (deep matte espresso-brown recessed groove on caramel/camel/brown leather; deep matte dark tonal recessed impression matching the leather’s own undertone on forest-green, burgundy, charcoal-black or navy leather) with faint natural grain visible inside the recess and delicate raking-light micro-bevel depth.',
  ].join('\n')
}

function productInstruction(s: LeatherSettings): string {
  if (s.product === 'travel_set') {
    return 'PRODUCT TYPE: A coordinated 2-piece travel leather gift set presented in standard UPRIGHT horizontal orientation: LEFT = upright vertical portrait Passport Holder (taller than wide, elastic band vertical along right edge or clasp on right); RIGHT = upright Luggage Tag (top slot horizontally centered at top edge, separate buckle strap laid horizontally below). IDENTICAL artwork/monogram MUST be engraved cleanly centered and upright on BOTH pieces.'
  }
  if (s.product === 'passport_holder') {
    return 'PRODUCT TYPE: Leather Passport Holder cover (vertical bifold travel wallet with clean rounded corners and crisp perimeter stitching).'
  }
  return 'PRODUCT TYPE: Leather Luggage Tag with top strap slot and matching leather buckle strap.'
}

function displayInstruction(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>, hasPattern: boolean): string {
  if (s.display === 'multi_color') {
    const isSaffiano = m.blankStyle.family === 'saffiano' || s.color === 'tiffany' || s.color === 'sky_blue'
    const palette = isSaffiano
      ? 'Tiffany mint-teal, powder sky-blue, charcoal black, vintage burgundy and warm taupe'
      : 'warm caramel-cognac brown, deep espresso brown, matte forest hunter-green, matte charcoal black, vintage oxblood burgundy and dusty navy blue'
    const lead = s.color !== 'keep' ? `Feature the ${m.color.label} piece prominently in the front-center hero position, accompanied by` : 'Showcase'
    return [
      `COMPOSITION (MULTI-COLOR FLAT-LAY COLLECTION — WILDERMARKGOODS SIGNATURE LAYOUT): ${lead} a curated group of 4 to 5 identical-style leather ${s.product === 'passport_holder' ? 'passport holders' : s.product === 'travel_set' ? 'travel pieces' : 'luggage tags'} in rich harmonious colors (${palette}), arranged naturally at slight organic angles with gentle staggered overlap so every single piece and its crisp dark laser engraving is fully visible and balanced inside the frame.`,
      hasPattern
        ? 'ENGRAVING ACROSS MULTI-COLOR SET: Laser-engrave the EXACT uploaded artwork/Logo cleanly onto the front hero piece (and consistently or in harmonious scale across the accompanying colored pieces so buyers clearly see how the laser engraving looks on every leather color).'
        : 'ENGRAVING ACROSS MULTI-COLOR SET: Laser-engrave clean, sharp, realistic dark burned travel emblems or classic monograms cleanly on each piece with 100% consistent matte laser-burned depth (zero gold/silver foil on ANY color).',
    ].join(' ')
  }
  return `COMPOSITION (SINGLE HERO SHOWCASE): Focus cleanly on ONE complete ${s.product === 'travel_set' ? '2-piece leather travel gift set' : s.product === 'passport_holder' ? 'leather passport holder' : 'leather luggage tag'} positioned as the clear centered/slightly-angled hero subject with comfortable natural margins (~10%–15% breathing room) and sharp focus across the entire engraved surface.`
}

export function leatherPrompt(
  input: Partial<LeatherSettings>,
  flags: { hasBase: boolean; hasPattern: boolean },
): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  if (s.scene === 'custom' && !s.customScene?.trim()) throw new Error('选择「自定义背景」后，请填写想拍摄的背景描述')
  const { hasBase, hasPattern } = flags
  const tonal = isTonalDebossMode(s, m)
  const markVerb = tonal ? 'tonal blind-deboss / lightly laser-etch (STRICTLY same-hue deeper tone, NEVER dark brown or black)' : 'laser-burn'
  const markAdj = tonal ? 'refined same-hue recessed tone-on-tone debossed (zero dark brown/black burn)' : 'crisp matte dark laser-burned'
  const imageRoles: string[] = []

  if (hasBase && hasPattern) {
    if (s.mode === 'redesign') {
      imageRoles.push(
        'IMAGE 1 (BENCHMARK REFERENCE PHOTO FOR REDESIGN): Study Image 1’s attractive product proportions, Etsy styling and composition vibe, and adapt it into a fresh original commercial photograph matching our selected leather style, color and scene. Remove any messy clutter, watermarks, or metallic foil from Image 1.',
        `IMAGE 2 (UPLOADED ENGRAVING ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Extract ONLY the dark artwork lines, emblem, crest, wreath, icon and typography from Image 2 as a pure geometric shape mask (do NOT copy Image 2’s black ink color if tonal engraving is requested). Completely discard Image 2’s white/light background paper—NEVER paste a white rectangle or sticker onto the leather. Precisely ${markVerb} Image 2’s exact artwork centered onto the clean front leather face (for a 2-piece set, apply the exact same artwork upright and proportionally centered on BOTH the passport cover—clearing any elastic band or metal clasp—and the luggage tag center below the top strap hole).`,
      )
    } else {
      imageRoles.push(
        'IMAGE 1 (MAKER’S REAL BLANK LEATHER PHOTO — HIGHEST PHYSICAL STRUCTURE PRIORITY): Image 1 shows the maker’s real blank leather product. Faithfully preserve its exact silhouette, corner geometry, leather texture (fine Saffiano crosshatch or matte crazy-horse grain), stitch lines, elastic band / metal U-clasp / pin buckle hardware, and overall proportions. Completely REMOVE Image 1’s casual background (phone desk, keyboard, harsh shadow, supplier measurement arrows or Chinese promotional text overlays) and stage the exact authentic leather product cleanly in the target photography scene.',
        `IMAGE 2 (UPLOADED ENGRAVING ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Treat Image 2 strictly as a shape stencil (do NOT copy raw black/brown ink color onto colored Saffiano leather). Remove Image 2’s entire white/light paper background completely—NEVER paste a rectangular cutout. ${markVerb} ONLY the exact emblem, lines, botanical/antler wreath and lettering from Image 2 crisply into the leather surface (centered upright on the main face, respecting stitching margins, strap slot, elastic band or metal clasp; for a 2-piece set, apply the identical artwork upright and proportionally on BOTH pieces).`,
      )
    }
  } else if (hasBase && !hasPattern) {
    if (s.mode === 'redesign') {
      imageRoles.push(
        `IMAGE 1 (BENCHMARK REFERENCE PHOTO FOR REDESIGN): Use Image 1 as styling/design inspiration to create a fresh, original Etsy product photo. Refresh and refine the layout and engraved emblem/typography cleanly (following any user engraving text or styling notes) while preserving realistic artisan leather craftsmanship and converting ANY metallic gold/silver foil in Image 1 into ${markAdj} engraving.`,
      )
    } else {
      imageRoles.push(
        `IMAGE 1 (MAKER’S REAL BLANK LEATHER PHOTO — HIGHEST PHYSICAL STRUCTURE PRIORITY): Preserve the EXACT leather product blank from Image 1 (exact leather color, fine grain, stitching, strap/clasp/elastic hardware). Strip away all casual desk/phone/supplier background clutter and stage the item in the target photography scene with ${markAdj} engraving applied cleanly and upright to its front surface.`,
      )
    }
  } else if (!hasBase && hasPattern) {
    imageRoles.push(
      `IMAGE 1 (UPLOADED ENGRAVING ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Treat Image 1 strictly as a shape stencil. Completely discard its white/cream paper background and ${markVerb} ONLY the graphic lines, crest, icon and lettering faithfully into the generated leather product’s front surface (centered upright with generous clean margins inside stitching lines and clear of any elastic band, metal clasp or strap slot; for a 2-piece set, apply identically and proportionally onto BOTH passport cover and luggage tag).`,
    )
  }

  const textLine = s.engravingText
    ? hasPattern
      ? `CUSTOM ENGRAVED TEXT (integrate cleanly with the uploaded Logo/artwork in ${markAdj} typography, exact spelling): ${JSON.stringify(s.engravingText)}.`
      : `CUSTOM ENGRAVED TEXT (${markVerb} cleanly centered and upright on the leather face in tasteful classic serif or clean artisan typography, exact spelling, ZERO misspellings): ${JSON.stringify(s.engravingText)}.`
    : (!hasPattern && s.mode === 'blank')
      ? `DEFAULT ENGRAVING MOTIF: Since no Logo image or custom text was specified, apply ONE clean, classic, balanced vintage compass-rose & mountain travel emblem cleanly centered and upright on the leather face in ${markAdj} finish (zero gibberish text).`
      : ''

  const blankRule = (s.blankStyle === 'follow_upload' && hasBase)
    ? optionOf(leatherBlankStyles, 'follow_upload', 'follow_upload').words
    : m.blankStyle.id === 'follow_upload'
      ? optionOf(leatherBlankStyles, 'crazy_horse_classic', 'crazy_horse_classic').words
      : m.blankStyle.words

  const colorRule = (s.display === 'multi_color')
    ? ''
    : (s.color === 'keep' && hasBase)
      ? m.color.words
      : s.color === 'keep'
        ? optionOf(leatherColors, 'caramel', 'caramel').words
        : m.color.words

  return [
    `Create ONE crisp, authentic, commercial-grade Etsy product photograph (aspect ratio ${s.ratio}) of custom laser-engraved leather goods in the refined handcrafted aesthetic of top Etsy leather shops like WildermarkGoods.`,
    ...imageRoles,
    productInstruction(s),
    blankRule,
    displayInstruction(s, m, hasPattern),
    colorRule,
    laserCraftLaw(s, m),
    textLine,
    m.scene.words,
    s.notes ? `USER STYLING NOTE (apply visually to craft/layout/background, NEVER print as random text on the photo): ${JSON.stringify(s.notes)}.` : '',
    `PHOTOGRAPHY QUALITY & COMMERCIAL CLEANLINESS: Shot on a full-frame DSLR with 50mm/85mm prime lens under natural directional soft window light from the side, highlighting real tactile leather pores, crisp waxed stitches, beveled edges and physical recessed ${tonal ? 'tone-on-tone debossed' : 'laser-engraved'} depth. Natural warm-neutral filmic color grade, genuine soft contact shadows, zero plastic CGI shine, zero AI oversharpening, zero watermarks, zero split-screen collages, zero price tags or Chinese promotional text/dimension arrows.`,
  ].filter(Boolean).join('\n')
}

export function leatherRevisePrompt(input: Partial<LeatherSettings>, instruction: string): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  const edit = cleanText(instruction, 400)
  if (!edit) throw new Error('请写下想修改的细节')
  return [
    `Edit the laser-engraved leather product photograph shown in Image 1 (aspect ratio ${s.ratio}), keeping the exact same product silhouette, leather texture, hardware, stitching, camera angle and lighting while applying ONLY the requested refinement below.`,
    `REQUESTED REFINEMENT: ${JSON.stringify(edit)}.`,
    laserCraftLaw(s, m),
    `KEEP CONSISTENT: Maintain the ${m.product.label} structure, ${m.scene.label} photography atmosphere and authentic natural-light macro texture unless the refinement explicitly asks to change it. Strictly NO watermarks, NO metallic gold/silver foil (always preserve authentic recessed tonal/laser engraving matching the leather), NO unwanted extra text.`,
  ].join('\n')
}
