/**
 * 皮革雕刻工作台内置款式、色卡、三工艺（激光原色 / 金箔色 / 银箔色）、锁场景质感精修与实拍提示词规则（leather_rules_v2）。
 * 基于 E:\etsy\皮革模范图 全部 30 份对标素材反推整理，覆盖：
 * - WildermarkGoods / ReaLeathers 全品类真皮激光雕刻（洗漱包、钥匙扣、钱包、收纳托盘、CD包、行李牌、护照夹、礼盒套装）
 * - 三种雕刻工艺实拍光学：激光雕刻原色（深色烧灼凹刻 / 浅色十字纹同色微凹）、金箔色（烫金压印）、银箔色（烫银压印）
 * - 「仅改雕刻质感」模式：100% 锁定原图构图、背景、道具与摆放位置，仅把皮革表面的平涂/贴图感重塑为真实物理凹刻或金银箔压印质感。
 */
export const LEATHER_RULES_VERSION = 'leather_rules_v2'

export const leatherModes = [
  {
    id: 'blank',
    label: '素胚刻图',
    hint: '传任意皮革素胚原图或选固定款，精准刻上图案/文字并配实拍场景',
  },
  {
    id: 'redesign',
    label: '参考图改款',
    hint: '传对标爆款参考图做改款与换色换景，按所选工艺重塑雕刻效果',
  },
  {
    id: 'texture_only',
    label: '仅改雕刻质感',
    hint: '锁定原图场景、构图、摆放位置与皮色，只把雕刻/烫金/烫银质感做得更真实',
  },
] as const

export const leatherProducts = [
  {
    id: 'any_leather',
    label: '不限款·随原图',
    hint: '不固定产品：洗漱包、钥匙扣、钱包、收纳托盘、笔记本等任意上传皮具',
  },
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
    label: '按上传实物原样',
    short: '按原图实物',
    family: 'auto',
    hint: '100% 锁定你上传的实拍皮具外形、皮纹、拉链与五金扣件',
    words: 'BLANK STRUCTURE LOCK: Strictly preserve the exact physical leather item(s), silhouette, corner curves, surface grain (whether matte oiled crazy-horse pull-up leather, full-grain vegetable-tanned leather, or fine diagonal Saffiano crosshatch textured leather), stitching lines, zippers, corner snaps, keyrings, strap slots, metal clasp/buckle or black elastic closure band from the uploaded photo. Do NOT morph hardware, swap product category, or alter proportions.',
  },
  {
    id: 'crazy_horse_classic',
    label: '植鞣疯马皮经典款',
    short: '疯马皮经典',
    family: 'crazy_horse',
    hint: '哑光复古油蜡皮 · 黄铜五金 · 粗蜡明线（适配行李牌/钱包/洗漱包/钥匙扣）',
    words: 'BLANK MATERIAL & HARDWARE (BENCHMARK CRAZY-HORSE / VEGETABLE-TANNED FULL-GRAIN LEATHER): Thick, rich, authentic full-grain matte crazy-horse / oiled vegetable-tanned pull-up leather with subtle natural leather pores, organic pull-up tonal patina streaks, burnished edges and crisp waxed-thread perimeter saddle stitching paired with antique brushed-brass or gunmetal hardware.',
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
    hint: '3～6 种热卖皮色错落平铺或叠放合集',
  },
] as const

/** 三大主工艺（激光雕刻原色 / 金箔色 / 银箔色）+ 激光原色两档细控（兼容历史存档与十字纹专用微凹）。 */
export const leatherEngraveTones = [
  {
    id: 'auto',
    label: '激光雕刻原色',
    short: '激光原色',
    group: 'laser',
    swatch: '#4a2d1b',
    hint: '无金属箔的真实物理凹刻：疯马皮自动深色激光烧灼/原皮压印，浅色十字纹自动同色深调微凹',
  },
  {
    id: 'gold_foil',
    label: '金箔色',
    short: '金箔烫金',
    group: 'gold',
    swatch: 'linear-gradient(135deg, #f3d78a, #c79835 55%, #8f6517)',
    hint: '热压凹陷暖金金属箔（Gold Foil），柔和拉丝金属光泽贴合皮纹，适合送礼高端款',
  },
  {
    id: 'silver_foil',
    label: '银箔色',
    short: '银箔烫银',
    group: 'silver',
    swatch: 'linear-gradient(135deg, #f0f3f7, #b8c1cc 55%, #7b8491)',
    hint: '热压凹陷冷调铂银金属箔（Silver Foil），在藏青/曜石黑/墨绿/深咖皮上格外利落高级',
  },
  {
    id: 'tonal_deboss',
    label: '同色微凹刻痕',
    short: '同色微凹',
    group: 'laser',
    swatch: '#3a6e73',
    hint: '激光原色细调：与皮面同色系深一阶的纯净凹压，绝不泛黑棕焦色（十字纹/浅色皮专用）',
  },
  {
    id: 'dark_burn',
    label: '深色烧灼凹刻',
    short: '深焦烧灼',
    group: 'laser',
    swatch: '#2a170c',
    hint: '激光原色细调：深哑光激光烧灼清晰凹刻，适合焦糖/深咖/墨绿/酒红等植鞣疯马皮',
  },
] as const

export const leatherEngraveDepths = [
  {
    id: 'subtle',
    label: '柔和微凹',
    hint: '细腻轻压微凹（约 0.2–0.35mm），适合浅色细十字纹皮或精致细线条',
    words: 'RELIEF DEPTH (SUBTLE MICRO-DEBOSS — 0.2–0.35mm): Keep the recessed groove refined, delicate and understated with gentle hairline bevel shading and clean thin strokes—never overly heavy or harshly carved.',
  },
  {
    id: 'standard',
    label: '标准立体',
    hint: '真实自然压凹（约 0.35–0.55mm），兼顾清晰度与实拍自然感',
    words: 'RELIEF DEPTH (STANDARD AUTHENTIC RELIEF — 0.35–0.55mm): Render crisp, unmistakable physical indentation into the leather with balanced raking-light micro-shadow on the shadowed groove wall and soft highlight along the opposite rim.',
  },
  {
    id: 'deep',
    label: '深压重刻',
    hint: '强烈立体深凹（约 0.6–0.9mm），高对比边缘压痕阴影，近看极具手工厚重感',
    words: 'RELIEF DEPTH (DEEP PRONOUNCED IMPRESSION — 0.6–0.9mm): Press/engrave noticeably deeper into the thick leather grain with bold, crisp, unmistakable 3D recessed walls, rich dark inner shadow and clearly caught directional rim highlights along every beveled stroke edge.',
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
    hint: '胡桃木板 · 粗麻布与干花',
    words: [
      'CAMERA & SETTING (BENCHMARK WILDERMARKGOODS & REALEATHERS RUSTIC WOOD FLAT-LAY): Authentic overhead-to-slight-45-degree Etsy artisan product photograph arranged on weathered dark-walnut or warm natural oak wooden planks showing crisp organic wood grain and plank seams.',
      'PROPS & ATMOSPHERE: Frame ONLY the outer corners with restrained, softly blurred artisan props that complement the leather item without ever crowding it (e.g., a corner fold of raw woven burlap/beige linen cloth, delicate tiny dried baby’s-breath twigs, or natural bark-edge wood slices for small leather keychains/tags).',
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
      'CAMERA & SETTING (BENCHMARK UPRIGHT GIFT-BOX PRESENTATION ON LIGHT OAK WOOD): Clean, refined overhead-to-slight-angle product photograph of the leather set presented inside a HORIZONTAL LANDSCAPE color-matched textured presentation gift box (wider than tall, matching the leather’s exact hue) with precision-cut matte-black EVA foam insert, resting on a warm light-oak wooden desk.',
      'MANDATORY UPRIGHT BOX ORIENTATION (AUTO-ROTATE IF UPLOADED RAW PHOTO IS SIDEWAYS): Even if the uploaded phone photo of the blank box was shot rotated 90 degrees sideways, ALWAYS rotate and compose the box UPRIGHT in standard horizontal landscape orientation: (1) LEFT compartment = UPRIGHT vertical portrait Passport Holder (taller than wide; if it has an elastic band, the black band runs VERTICALLY near its right edge; engraving upright and centered to the left of the band/clasp); (2) TOP-RIGHT compartment = UPRIGHT Luggage Tag (strap slot horizontally centered at the TOP edge, engraving upright below the slot); (3) BOTTOM-RIGHT compartment (when a separate strap exists) = matching leather strap with silver buckle laid neatly HORIZONTALLY underneath the luggage tag.',
      'PROPS & ATMOSPHERE: Optionally angle the matching textured color-matched gift bag (with pale champagne satin ribbon handle) or box lid cleanly behind the right/top edge of the box on the warm oak planks. Strictly NO supplier dimension arrows, NO Chinese promotional text, NO weight/carton banners.',
    ].join(' '),
  },
  {
    id: 'suitcase',
    label: '复古皮箱挂拍',
    badge: '场景爆款',
    hint: '皮箱/帆布包实景 · 旅途氛围',
    words: [
      'CAMERA & SETTING (BENCHMARK VINTAGE SUITCASE & CANVAS TRAVEL BAG LIFESTYLE SHOT): Intimate close-up three-quarter natural-light lifestyle product photograph showing the leather item in real travel context (for luggage tags: buckled cleanly onto the sturdy stitched leather handle of a vintage distressed cognac-brown leather suitcase or tan canvas travel/golf bag with antique brass rivets; for other leather goods like dopp kits, passport holders or wallets: resting naturally beside a vintage stitched leather travel carry-on).',
      'DEPTH OF FIELD: Razor-sharp focus across the entire leather piece and its engraved/foiled mark, with creamy natural shallow depth of field softly blurring sunlit travel scenery in the background.',
    ].join(' '),
  },
  {
    id: 'clean_studio',
    label: '极简暖白棚拍',
    badge: '细节清晰',
    hint: '纯净暖白台面 · 突出刻痕',
    words: [
      'CAMERA & SETTING (CLEAN MINIMALIST STUDIO OVERHEAD): Ultra-clean, uncluttered overhead natural-daylight studio product photograph on a smooth matte warm-ivory / soft pale-stone surface with gentle diffused side light, soft realistic contact shadows and zero distracting props, maximizing macro clarity of the leather texture, stitching and physical recessed engraving or foil stamp.',
    ].join(' '),
  },
  {
    id: 'airport_coffee',
    label: '旅途咖啡桌',
    badge: '旅途氛围',
    hint: '木质书桌 · 咖啡与暖窗虚化',
    words: [
      'CAMERA & SETTING (BENCHMARK COZY DESK & CAFE LIFESTYLE SHOT): Warm natural-light three-quarter lifestyle product photograph on a rich walnut or light-oak tabletop, placing the engraved leather piece(s) crisp in the foreground while a matte ceramic latte cup, sunlit window streaks, leather notebook or classic wristwatch softly blur in the distant outer corners (matching authentic ReaLeathers/WildermarkGoods lifestyle storytelling). ZERO readable random brand text on cups or papers.',
    ].join(' '),
  },
  {
    id: 'hand_hold',
    label: '手持特写拍',
    badge: '实拍比例',
    hint: '单手/双手托持 · 显厚度尺寸',
    words: [
      'CAMERA & SETTING (BENCHMARK NATURAL HAND-HELD SCALE CLOSE-UP): Crisp natural-daylight close-up product photograph showing clean natural adult hand(s) casually holding or cradling the leather item (single hand holding a luggage tag/keychain/passport cover, or two hands holding a leather wallet/dopp kit over a warm wooden desk or sunlit room) so the entire front engraved/foiled face stays 100% unobstructed and razor-sharp. Soft natural shallow depth of field in the background. Show ONLY hands and wrists/cuffs, never a full distracting face.',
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

/** 多色平铺合集物理允许的场景（排除单件专属的「手持特写」「复古皮箱挂拍」「单套浅橡木礼盒」）。 */
export const LEATHER_MULTI_COLOR_SCENE_IDS: ReadonlyArray<typeof leatherScenes[number]['id']> = [
  'rustic_wood', 'warm_stone', 'clean_studio', 'airport_coffee', 'flat_map',
]

export function isLeatherSceneAllowed(
  scene: LeatherSceneId,
  product: LeatherSettings['product'],
  display: LeatherSettings['display'],
): boolean {
  if (scene === 'custom') return true
  if (display === 'multi_color') {
    return (LEATHER_MULTI_COLOR_SCENE_IDS as readonly string[]).includes(scene)
  }
  // 「浅橡木礼盒拍」内置横版护照夹+行李牌礼盒结构，仅适配礼盒套装或护照夹，不适配不限款洗漱包/钥匙扣或单行李牌。
  if (scene === 'oak_giftbox' && (product === 'any_leather' || product === 'luggage_tag')) {
    return false
  }
  return true
}

export function leatherScenesFor(
  product: LeatherSettings['product'],
  display: LeatherSettings['display'],
): ReadonlyArray<typeof leatherScenes[number]> {
  return leatherScenes.filter(sc => isLeatherSceneAllowed(sc.id, product, display))
}

export const leatherRatios = ['1:1', '4:5', 'auto'] as const

export interface LeatherSettings {
  mode: typeof leatherModes[number]['id']
  product: typeof leatherProducts[number]['id']
  blankStyle: typeof leatherBlankStyles[number]['id']
  display: typeof leatherDisplays[number]['id']
  engraveTone: typeof leatherEngraveTones[number]['id']
  engraveDepth?: typeof leatherEngraveDepths[number]['id']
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
  engraveDepth: 'standard',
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
  const mode = optionOf(leatherModes, raw.mode, d.mode).id
  const product = optionOf(leatherProducts, raw.product, d.product).id
  const display = optionOf(leatherDisplays, raw.display, d.display).id
  const rawScene: LeatherSceneId = raw.scene === 'custom' ? 'custom' : optionOf(leatherScenes, raw.scene, 'rustic_wood').id
  const scene: LeatherSceneId = isLeatherSceneAllowed(rawScene, product, display) ? rawScene : 'rustic_wood'
  return {
    mode,
    product,
    blankStyle: optionOf(leatherBlankStyles, raw.blankStyle, d.blankStyle).id,
    display,
    engraveTone: optionOf(leatherEngraveTones, raw.engraveTone, d.engraveTone).id,
    engraveDepth: optionOf(leatherEngraveDepths, raw.engraveDepth, d.engraveDepth!).id,
    color: optionOf(leatherColors, raw.color, d.color).id,
    scene,
    customScene: cleanText(raw.customScene, 300),
    engravingText: cleanText(raw.engravingText, 80),
    ratio: leatherRatios.find(r => r === raw.ratio) ?? (mode === 'texture_only' ? 'auto' : d.ratio),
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
    engraveDepth: optionOf(leatherEngraveDepths, s.engraveDepth, defaultLeatherSettings.engraveDepth!),
    color: optionOf(leatherColors, s.color, defaultLeatherSettings.color),
    scene: s.scene === 'custom'
      ? { id: 'custom' as const, label: '自定义背景', badge: '自由填写', hint: '按自定义场景描述拍摄', words: `CAMERA & SETTING (USER-DEFINED PHOTOGRAPHY SCENE): Stage the custom personalized leather item(s) cleanly in this user-specified real-world photography setting: ${JSON.stringify(s.customScene || 'warm natural sunlit artisan wooden studio desk')}. Match directional natural window light, realistic surface shadows and sharp focus across the leather grain and recessed engraving/foil mark with zero watermarks or unrelated text.` }
      : optionOf(leatherScenes, s.scene, 'rustic_wood'),
  }
}

export function leatherTitle(input: Partial<LeatherSettings>): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  const textHint = Array.from(s.engravingText || s.notes).slice(0, 12).join('')
  if (s.mode === 'texture_only') {
    return [textHint, '仅改雕刻质感', m.engraveTone.short].filter(Boolean).join(' · ')
  }
  const craftTag = s.engraveTone === 'gold_foil' || s.engraveTone === 'silver_foil' ? m.engraveTone.short : ''
  const displayTag = s.display === 'multi_color' ? '多色合集' : m.color.id !== 'keep' ? m.color.label : ''
  return [textHint, m.product.label, craftTag, displayTag, m.scene.label].filter(Boolean).join(' · ')
}

function isTonalDebossMode(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>): boolean {
  if (s.engraveTone === 'gold_foil' || s.engraveTone === 'silver_foil') return false
  if (s.mode === 'texture_only') return s.engraveTone === 'tonal_deboss'
  const isSaffianoFamily = (s.product !== 'any_leather' && m.blankStyle.family === 'saffiano')
    || s.product === 'travel_set'
    || s.scene === 'oak_giftbox'
    || s.color === 'tiffany'
    || s.color === 'sky_blue'
  return s.engraveTone === 'tonal_deboss' || (s.engraveTone === 'auto' && isSaffianoFamily)
}

function craftVerbPhrase(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>): { verb: string; adj: string; surfaceNoun: string } {
  if (s.engraveTone === 'gold_foil') {
    return {
      verb: 'hot-stamp recessed metallic GOLD FOIL',
      adj: 'authentic recessed warm champagne-gold foil debossed',
      surfaceNoun: 'recessed metallic gold-foil debossing',
    }
  }
  if (s.engraveTone === 'silver_foil') {
    return {
      verb: 'hot-stamp recessed metallic SILVER FOIL',
      adj: 'authentic recessed cool brushed platinum-silver foil debossed',
      surfaceNoun: 'recessed metallic silver-foil debossing',
    }
  }
  if (isTonalDebossMode(s, m)) {
    return {
      verb: 'tonal blind-deboss / lightly laser-etch (STRICTLY same-hue deeper tone, NEVER dark brown or black)',
      adj: 'refined same-hue recessed tone-on-tone debossed (zero dark brown/black burn)',
      surfaceNoun: 'tone-on-tone recessed debossing',
    }
  }
  return {
    verb: 'recessed laser-engrave / natural blind-burn',
    adj: 'crisp matte deeply-recessed natural laser-engraved',
    surfaceNoun: 'physical recessed laser engraving',
  }
}

/** 反推自 E:\etsy\皮革模范图 30 张实拍（含 Gold Foil / Silver Foil / Blind Deboss 对比图）的三大工艺物理光学铁律。 */
function laserCraftLaw(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>, hasBase = false): string {
  if (s.engraveTone === 'gold_foil') {
    return [
      'AUTHENTIC RECESSED GOLD FOIL STAMPING CRAFT (BENCHMARK GOLD FOIL OPTICS — CRITICAL):',
      '- Every mark, logo, crest, monogram and letter MUST be genuine hot-pressed METALLIC GOLD FOIL DEBOSSING stamped deep into the leather surface (matching real luxury Etsy gold-foil leather photography).',
      '- PHYSICAL OPTICS OF REAL GOLD FOIL ON LEATHER: The brass die physically presses 0.25–0.5mm into the leather so each stroke sits INSIDE a crisp micro-recessed indentation with subtle dark pressed shadow along the groove rim. The foil itself exhibits warm, refined antique/champagne brushed satin gold metallic luster (subtle natural specular falloff under directional window light—slightly brighter on lit bevels, deeper antique gold in shaded curves) while microscopically conforming to the fine natural leather grain underneath.',
      '- STRICTLY FORBIDDEN: NEVER render flat neon-yellow digital text, cartoon clipart gold gradients, glowing HDR outer halos, silver foil, pure black ink, or pasted rectangular sticker boxes. All surrounding un-stamped leather remains 100% natural matte.',
    ].join('\n')
  }

  if (s.engraveTone === 'silver_foil') {
    return [
      'AUTHENTIC RECESSED SILVER FOIL STAMPING CRAFT (BENCHMARK SILVER FOIL OPTICS — CRITICAL):',
      '- Every mark, logo, crest, monogram and letter MUST be genuine hot-pressed METALLIC SILVER FOIL DEBOSSING stamped cleanly into the leather surface (matching real luxury Etsy silver-foil leather photography).',
      '- PHYSICAL OPTICS OF REAL SILVER FOIL ON LEATHER: The metal die presses 0.25–0.5mm into the leather so every stroke sits INSIDE a crisp micro-recessed groove with delicate shadow along the depressed rim. The silver leaf shows refined cool brushed platinum-silver metallic reflectance (soft bright silver sheen facing the window light transitioning smoothly to cool satin pewter-grey in shadow), subtly following the natural pores and grain of the underlying leather.',
      '- STRICTLY FORBIDDEN: NEVER render flat pure-white screen-printed paint, chalky matte white digital overlay, gold foil, black ink, or pasted rectangular boxes. All surrounding leather stays authentically matte.',
    ].join('\n')
  }

  if (isTonalDebossMode(s, m)) {
    return [
      'PURE TONE-ON-TONE RECESSED LASER ENGRAVING / BLIND DEBOSSING (CRITICAL COLOR FIDELITY IRON LAW):',
      '- Every mark, logo, wreath, emblem and letter MUST be a clean, tactile, physically recessed TONE-ON-TONE laser-etched / blind-debossed impression pressed 0.3–0.6mm directly into the leather surface.',
      '- CRITICAL — ZERO FOREIGN BROWN OR BLACK BURNT INK COLOR: Do NOT burn dark brown, chocolate, black, or charred scorched pigment onto colored Saffiano/PU leather! The recessed engraving MUST stay strictly within the EXACT SAME HUE FAMILY as the leather itself, only 25%–40% deeper/muted in tone with genuine raking-light micro-bevel shadow on the shadowed inner wall and a hairline soft highlight on the lit edge (e.g., Tiffany teal leather → deeper muted teal recess; sky-blue leather → deeper dusty-blue recess; red leather → deeper crimson recess; navy leather → deeper indigo recess).',
      '- STRICTLY FORBIDDEN: ZERO gold foil stamping, ZERO silver foil stamping, ZERO flat pasted pure-black digital graphic overlays, ZERO glossy paint, ZERO white sticker boxes!',
      '- PHYSICAL OPTICS: Smooth matte recessed depression that follows the fine leather crosshatch/grain texture cleanly, catching delicate directional light along the crisp recessed micro-edges—100% indistinguishable from authentic factory blind-debossed / low-power laser-etched leather.',
    ].join('\n')
  }

  // 「仅改雕刻质感」或「不限款+已传原图」+ 自动适配皮料时，绝不按隐藏字段盲猜疯马皮或十字纹，而是严格按 Image 1 实际皮料自动匹配！
  if ((s.mode === 'texture_only' || (s.product === 'any_leather' && hasBase)) && s.engraveTone === 'auto') {
    return [
      'ADAPTIVE REALISTIC RECESSED LASER ENGRAVING / BLIND DEBOSSING (MATCH IMAGE 1 LEATHER MATERIAL AUTOMATICALLY):',
      '- Inspect the ACTUAL leather type and color shown in Image 1 and render 100% physically authentic 0.3–0.6mm recessed engraving directly into that leather surface:',
      '- If Image 1 shows smooth or fine crosshatch Saffiano / pastel / bright colored leather (e.g., Tiffany teal, sky blue, crimson, blush, cream, navy gift sets): render a refined, clean TONE-ON-TONE recessed blind-debossed / low-power laser-etched groove strictly 25%–40% deeper in the EXACT SAME hue family as that leather (ZERO foreign brown/black scorch burns!).',
      '- If Image 1 shows oiled full-grain crazy-horse / vegetable-tanned leather (e.g., caramel, espresso, forest green, navy, burgundy, black): render authentic matte dark tonal laser-burned recessed grooves 2–3 shades darker matching the leather’s own natural undertone with visible fine organic grain inside the groove.',
      '- CRITICAL PHYSICAL OPTICS (ELIMINATE FLAT PHOTOSHOP LOOK): Every single stroke MUST exhibit genuine 3D recessed micro-bevel relief—crisp dark micro-shadow inside the groove wall opposite the ambient light source of Image 1, and a delicate subtle highlight edge along the lit beveled leather rim, with the underlying leather grain wrapping cleanly into the depression.',
      '- STRICTLY FORBIDDEN: ZERO flat pasted pure-black digital graphic overlays, ZERO metallic gold or silver foil, ZERO glossy paint, ZERO white sticker boxes.',
    ].join('\n')
  }

  return [
    'PURE LASER-BURNED ENGRAVING / NATURAL DEBOSSING CRAFT ON FULL-GRAIN LEATHER (BENCHMARK MACRO OPTICS — NON-NEGOTIABLE):',
    '- Every single mark, logo, emblem, monogram, wreath and letter MUST be authentic CO2/diode LASER-BURNED ENGRAVING / deep natural impression physically carved 0.3–0.6mm into the leather surface (matching real WildermarkGoods & ReaLeathers macro leather photography).',
    '- STRICTLY FORBIDDEN: ZERO gold foil stamping (NO metallic gold), ZERO silver foil stamping (NO metallic silver), ZERO rose-gold foil, ZERO white/colored screen-printed paint, ZERO flat Photoshop-pasted pure-black vector overlays floating on top of the leather, ZERO pasted white rectangular boxes!',
    '- Even if an uploaded reference photo contains metallic gold/silver foil or flat black clipart, you MUST convert ALL lettering and artwork into pure matte dark tonal laser-burned grooves.',
    '- PHYSICAL OPTICS OF REAL LASER ENGRAVING: Every stroke must have genuine 3D recessed bevel depth—a razor-crisp micro-shadow cast inside the side of the groove away from the window light and a subtle soft highlight rim along the opposite beveled leather edge. The recessed floor is 2–3 shades darker matching the leather’s own undertone (warm deep dark-espresso recessed groove on caramel/tan/brown leather; deep dark-pine recess on forest-green leather; deep dark-indigo recess on navy leather; deep oxblood recess on burgundy leather; deep matte charcoal recess on black leather) with subtle organic matte fiber grain still visible inside the burned depression—NEVER solid flat digital #000000 ink pasted on top.',
  ].join('\n')
}

function productInstruction(s: LeatherSettings, hasBase: boolean): string {
  if (s.product === 'any_leather') {
    return hasBase
      ? 'PRODUCT TYPE (OPEN / ANY LEATHER GOOD — FOLLOW UPLOADED ITEM STRICTLY): Do NOT restrict or force the item into a luggage tag or passport holder! Strictly preserve the EXACT leather product category and physical structure shown in Image 1—whether it is a zippered leather dopp kit / toiletry bag, leather keychain fob with metal ring, bifold leather wallet, snap-corner leather valet tray, leather notebook/journal, CD case, luggage tag, passport cover, or gift set.'
      : 'PRODUCT TYPE (OPEN / CUSTOM LEATHER GOOD): Create the exact personalized full-grain leather item described in the user notes below (such as a leather dopp kit, keychain, bifold wallet, snap-corner valet tray, notebook cover or travel accessory) with authentic handcrafted proportions, stitching and metal hardware.'
  }
  if (s.product === 'travel_set') {
    return 'PRODUCT TYPE: A coordinated 2-piece travel leather gift set presented in standard UPRIGHT horizontal orientation: LEFT = upright vertical portrait Passport Holder (taller than wide, elastic band vertical along right edge or clasp on right); RIGHT = upright Luggage Tag (top slot horizontally centered at top edge, separate buckle strap laid horizontally below). IDENTICAL artwork/monogram MUST be applied cleanly centered and upright on BOTH pieces.'
  }
  if (s.product === 'passport_holder') {
    return 'PRODUCT TYPE: Leather Passport Holder cover (vertical bifold travel wallet with clean rounded corners and crisp perimeter stitching).'
  }
  return 'PRODUCT TYPE: Leather Luggage Tag with top strap slot and matching leather buckle strap.'
}

function displayInstruction(s: LeatherSettings, m: ReturnType<typeof leatherMaterials>, hasPattern: boolean): string {
  const craft = craftVerbPhrase(s, m)
  if (s.display === 'multi_color') {
    const isSaffiano = m.blankStyle.family === 'saffiano' || s.color === 'tiffany' || s.color === 'sky_blue'
    const palette = isSaffiano
      ? 'Tiffany mint-teal, powder sky-blue, charcoal black, vintage burgundy and warm taupe'
      : 'warm caramel-cognac brown, deep espresso brown, matte forest hunter-green, matte charcoal black, vintage oxblood burgundy and dusty navy blue'
    const lead = s.color !== 'keep' ? `Feature the ${m.color.label} piece prominently in the front-center hero position, accompanied by` : 'Showcase'
    const noun = s.product === 'any_leather'
      ? 'matching-style leather pieces (preserving the exact uploaded leather item category)'
      : s.product === 'passport_holder'
        ? 'passport holders'
        : s.product === 'travel_set'
          ? 'travel leather pieces'
          : 'luggage tags'
    return [
      `COMPOSITION (MULTI-COLOR COLLECTION — WILDERMARKGOODS & REALEATHERS SIGNATURE LAYOUT): ${lead} a curated group of 4 to 6 identical-style ${noun} in rich harmonious colors (${palette}), arranged naturally at slight organic angles or neat staggered stacks so every single piece and its crisp engraving/stamp is fully visible and balanced inside the frame.`,
      hasPattern
        ? `PERSONALIZATION ACROSS MULTI-COLOR SET: Apply the EXACT uploaded artwork/Logo cleanly onto the front hero piece (and consistently or in harmonious scale across the accompanying colored pieces) using ${craft.surfaceNoun} so buyers clearly see how the finish looks on every leather color.`
        : `PERSONALIZATION ACROSS MULTI-COLOR SET: Apply clean, sharp, realistic monograms, initials or classic travel emblems cleanly on each piece using 100% consistent ${craft.surfaceNoun}.`,
    ].join(' ')
  }
  const singleNoun = s.product === 'any_leather'
    ? 'leather item (matching the exact uploaded leather product)'
    : s.product === 'travel_set'
      ? '2-piece leather travel gift set'
      : s.product === 'passport_holder'
        ? 'leather passport holder'
        : 'leather luggage tag'
  return `COMPOSITION (SINGLE HERO SHOWCASE): Focus cleanly on ONE complete ${singleNoun} positioned as the clear centered/slightly-angled hero subject with comfortable natural margins (~10%–15% breathing room) and sharp focus across the entire personalized surface.`
}

/** 专属「仅改雕刻质感」模式：像素级锁定原图构图、背景、摆放位置与皮具实物，只升级雕刻/烫金/烫银真实质感。 */
function textureOnlyPrompt(
  s: LeatherSettings,
  m: ReturnType<typeof leatherMaterials>,
  flags: { hasBase: boolean; hasPattern: boolean },
): string {
  if (!flags.hasBase) throw new Error('「仅改雕刻质感」模式请先上传一张已排好场景的原图')
  const craft = craftVerbPhrase(s, m)
  const ratioClause = s.ratio === 'auto'
    ? 'strictly preserving the EXACT original aspect ratio and framing of Image 1 with zero cropping or expansion'
    : `aspect ratio ${s.ratio}`

  const artworkRule = flags.hasPattern
    ? [
      `IMAGE 2 (REPLACEMENT ENGRAVING STENCIL): Cleanly erase ONLY the existing printed/engraved logo or text sitting on the leather surface(s) in Image 1 (restoring the seamless surrounding leather grain), and in the EXACT SAME placement, scale and perspective angle on every leather piece, ${craft.verb} ONLY the graphic emblem/lines/letters from Image 2 (completely discarding Image 2’s white paper background—NEVER paste a rectangular box).`,
      s.engravingText ? `Also integrate this exact engraved text with the replacement mark (exact spelling): ${JSON.stringify(s.engravingText)}.` : '',
    ].filter(Boolean).join(' ')
    : s.engravingText
      ? `CUSTOM TEXT UPDATE ON LOCKED PLACEMENT: In the exact existing engraving zone of Image 1 (keeping every item and prop completely unmoved), replace/render the personalized lettering as ${JSON.stringify(s.engravingText)} in ${craft.adj} finish, preserving exact spelling.`
      : `KEEP EXISTING MARK & POSITION 100% IDENTICAL — UPGRADE REALISM ONLY: Preserve the EXACT existing logo, crest, shield, emblem, icon and lettering already shown on every leather piece in Image 1—do NOT alter its design, spelling, size, alignment, or coordinates by even a millimeter. Your ONLY job is to eliminate its flat Photoshop-pasted / artificial digital look and transform every existing mark into breathtakingly real, macro-photographic ${craft.surfaceNoun} deeply pressed into the real leather grain, catching the EXACT ambient light direction of Image 1.`

  return [
    `STRICT PIXEL-AND-SCENE-LOCKED TEXTURE REALISM RETOUCH OF IMAGE 1 (${ratioClause}).`,
    'ABSOLUTE NON-NEGOTIABLE LAYOUT LOCK (DO NOT VIOLATE):',
    '1. DO NOT change, replace, recolor, blur, crop or rearrange the background, tabletop surface, gift box, foam insert, dried flowers, passport book, boarding pass, cards, ribbons, straps, buckles, clasps, or ANY prop in Image 1.',
    '2. DO NOT move, rotate, resize, add, or remove ANY leather item—every single leather item MUST stay in its EXACT original pixel position, perspective angle, quantity, silhouette, leather color, surface grain and stitch line from Image 1.',
    '3. Keep the exact camera angle, focal length, lighting direction and overall color balance of Image 1 untouched.',
    '4. Modify ONLY the leather surface directly inside and immediately around the engraved/stamped mark(s) so the personalization looks 100% physically manufactured on real leather rather than digitally overlaid.',
    artworkRule,
    laserCraftLaw(s, m, true),
    m.engraveDepth.words,
    s.notes ? `USER REFINEMENT NOTE (apply only to engraving realism/depth/finish, NEVER alter background or item placement): ${JSON.stringify(s.notes)}.` : '',
    'FINAL VERIFICATION: Compare mentally against Image 1—everything except the physical tactile realism of the engraving/foil mark itself must remain virtually pixel-identical. Zero watermarks, zero added text, zero moved props.',
  ].filter(Boolean).join('\n')
}

export function leatherPrompt(
  input: Partial<LeatherSettings>,
  flags: { hasBase: boolean; hasPattern: boolean },
): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  if (s.mode === 'texture_only') {
    return textureOnlyPrompt(s, m, flags)
  }
  if (s.scene === 'custom' && !s.customScene?.trim()) throw new Error('选择「自定义背景」后，请填写想拍摄的背景描述')
  const { hasBase, hasPattern } = flags
  const craft = craftVerbPhrase(s, m)
  const isFoil = s.engraveTone === 'gold_foil' || s.engraveTone === 'silver_foil'
  const imageRoles: string[] = []

  if (hasBase && hasPattern) {
    if (s.mode === 'redesign') {
      imageRoles.push(
        `IMAGE 1 (BENCHMARK REFERENCE PHOTO FOR REDESIGN): Study Image 1’s attractive product proportions, Etsy styling and composition vibe, and adapt it into a fresh original commercial photograph matching our selected leather style, color, finish and scene. Remove any messy clutter or watermarks from Image 1${isFoil ? '' : ', and convert any metallic foil into pure recessed laser engraving'}.`,
        `IMAGE 2 (UPLOADED PERSONALIZATION ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Extract ONLY the artwork lines, emblem, crest, wreath, icon and typography from Image 2 as a pure geometric shape mask. Completely discard Image 2’s white/light background paper—NEVER paste a white rectangle or sticker onto the leather. Precisely ${craft.verb} Image 2’s exact artwork centered onto the clean front leather face (matching the leather’s perspective curve; for a 2-piece set, apply the exact same artwork upright and proportionally centered on BOTH pieces while clearing any elastic band, metal clasp, zipper or strap slot).`,
      )
    } else {
      imageRoles.push(
        'IMAGE 1 (MAKER’S REAL BLANK LEATHER PHOTO — HIGHEST PHYSICAL STRUCTURE PRIORITY): Image 1 shows the maker’s real blank leather product. Faithfully preserve its exact product type, silhouette, corner geometry, leather texture (fine Saffiano crosshatch, matte oiled crazy-horse pull-up, or pebble/full-grain), stitch lines, zippers/snaps/keyring/elastic band/metal U-clasp/pin buckle hardware, and overall proportions. Completely REMOVE Image 1’s casual background (phone desk, keyboard, harsh shadow, supplier measurement arrows or Chinese promotional text overlays) and stage the exact authentic leather product cleanly in the target photography scene.',
        `IMAGE 2 (UPLOADED PERSONALIZATION ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Treat Image 2 strictly as a geometric shape stencil. Remove Image 2’s entire white/light paper background completely—NEVER paste a rectangular cutout. ${craft.verb} ONLY the exact emblem, lines, botanical/antler wreath and lettering from Image 2 crisply into the leather surface (respecting perspective, stitching margins, zippers, strap slot, elastic band or metal clasp; for a 2-piece set, apply the identical artwork upright and proportionally on BOTH pieces).`,
      )
    }
  } else if (hasBase && !hasPattern) {
    if (s.mode === 'redesign') {
      imageRoles.push(
        `IMAGE 1 (BENCHMARK REFERENCE PHOTO FOR REDESIGN): Use Image 1 as styling/design inspiration to create a fresh, original Etsy product photo. Refresh and refine the layout and personalized emblem/typography cleanly (following any user engraving text or styling notes) while preserving realistic artisan leather craftsmanship and rendering ALL marks in ${craft.adj} finish.`,
      )
    } else {
      imageRoles.push(
        `IMAGE 1 (MAKER’S REAL BLANK LEATHER PHOTO — HIGHEST PHYSICAL STRUCTURE PRIORITY): Preserve the EXACT leather product blank from Image 1 (exact product category, leather color when kept, natural grain, stitching, zippers/hardware). Strip away all casual desk/phone/supplier background clutter and stage the item in the target photography scene with ${craft.adj} personalization applied cleanly and upright to its front surface.`,
      )
    }
  } else if (!hasBase && hasPattern) {
    imageRoles.push(
      `IMAGE 1 (UPLOADED PERSONALIZATION ARTWORK / LOGO STENCIL — HIGHEST ARTWORK PRIORITY): Treat Image 1 strictly as a shape stencil. Completely discard its white/cream paper background and ${craft.verb} ONLY the graphic lines, crest, icon and lettering faithfully into the generated leather product’s front surface (centered upright with generous clean margins inside stitching lines and clear of any elastic band, metal clasp, zipper or strap slot; for a 2-piece set, apply identically and proportionally onto BOTH passport cover and luggage tag).`,
    )
  }

  const textLine = s.engravingText
    ? hasPattern
      ? `CUSTOM PERSONALIZED TEXT (integrate cleanly with the uploaded Logo/artwork in ${craft.adj} typography, exact spelling): ${JSON.stringify(s.engravingText)}.`
      : `CUSTOM PERSONALIZED TEXT (${craft.verb} cleanly on the leather face in tasteful classic serif or clean artisan script typography, exact spelling, ZERO misspellings): ${JSON.stringify(s.engravingText)}.`
    : (!hasPattern && s.mode === 'blank')
      ? `DEFAULT PERSONALIZATION MOTIF: Since no Logo image or custom text was specified, apply ONE clean, classic, balanced vintage compass-rose, mountain crest or refined monogram emblem cleanly on the leather face in ${craft.adj} finish (zero gibberish text).`
      : ''

  const blankRule = (s.blankStyle === 'follow_upload' && hasBase)
    ? optionOf(leatherBlankStyles, 'follow_upload', 'follow_upload').words
    : s.product === 'any_leather'
      ? optionOf(leatherBlankStyles, hasBase ? 'follow_upload' : 'crazy_horse_classic', 'crazy_horse_classic').words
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
    `Create ONE crisp, authentic, commercial-grade Etsy product photograph (aspect ratio ${s.ratio === 'auto' ? '1:1' : s.ratio}) of custom personalized leather goods in the refined handcrafted macro-photographic aesthetic of top Etsy leather shops like WildermarkGoods and ReaLeathers.`,
    ...imageRoles,
    productInstruction(s, hasBase),
    blankRule,
    displayInstruction(s, m, hasPattern),
    colorRule,
    laserCraftLaw(s, m, hasBase),
    textLine,
    m.scene.words,
    s.notes ? `USER STYLING NOTE (apply visually to craft/product/layout/background, NEVER print as random text on the photo): ${JSON.stringify(s.notes)}.` : '',
    `PHOTOGRAPHY QUALITY & COMMERCIAL CLEANLINESS: Shot on a full-frame DSLR with 50mm/85mm prime lens under natural directional soft window light from the side, highlighting real tactile leather pores, crisp waxed stitches, beveled burnished edges and true physical recessed ${craft.surfaceNoun} depth. Natural warm-neutral filmic color grade, genuine soft contact shadows, zero plastic CGI shine, zero AI oversharpening, zero watermarks, zero split-screen collages, zero price tags or Chinese promotional text/dimension arrows.`,
  ].filter(Boolean).join('\n')
}

export function leatherRevisePrompt(input: Partial<LeatherSettings>, instruction: string): string {
  const s = normalizeLeatherSettings(input), m = leatherMaterials(s)
  const edit = cleanText(instruction, 400)
  if (!edit) throw new Error('请写下想修改的细节')
  const craft = craftVerbPhrase(s, m)
  return [
    `Edit the personalized leather product photograph shown in Image 1 (${s.ratio === 'auto' ? 'keeping the exact aspect ratio of Image 1' : `aspect ratio ${s.ratio}`}), keeping the exact same product silhouette, placement, leather texture, hardware, stitching, camera angle and lighting while applying ONLY the requested refinement below.`,
    `REQUESTED REFINEMENT: ${JSON.stringify(edit)}.`,
    laserCraftLaw(s, m),
    `KEEP CONSISTENT: Maintain the ${s.mode === 'texture_only' ? 'exact original scene, props and item placement' : `${m.product.label} structure and ${m.scene.label} photography atmosphere`} with authentic natural-light macro texture (${craft.surfaceNoun}) unless the refinement explicitly asks to change it. Strictly NO watermarks and NO unwanted extra text.`,
  ].join('\n')
}
