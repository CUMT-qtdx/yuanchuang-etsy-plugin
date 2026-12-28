// 基于 27 张真实绣绷成品图、多框组合墙面参考图、1688 仿木纹外框实拍及 1-12 号布料 / A-D 蝴蝶结色卡反推（v3）。
// 色卡顺序与员工手中的 1 至 12 号布、A 至 D 款蝴蝶结一一对应，编号只用于选料。
export const HOOP_RULES_VERSION = 'hoop_rules_v3'

export const hoopDisplays = [
  { id: 'single', label: '单个绣绷', hint: '聚焦单个绣绷作品实拍特写' },
  { id: 'multi', label: '多框组合（一张多个）', hint: '上传几张主体图就在一张图里摆几个绣绷，有大有小、混搭全部 12 款真实底布' },
] as const

export const hoopSizeModes = [
  { id: 'varied', label: '有大有小', hint: '大中小尺码有机错落排布（对标经典多框墙面）' },
  { id: 'uniform', label: '大小统一', hint: '全部绣绷采用相近尺码整齐排布' },
] as const

export const hoopFabrics = [
  { id: 'light-blue', label: '浅蓝', base: '#bdcfe4', ink: '#9aafc6', weave: 'solid', words: 'soft powder-blue washed matte cotton-linen cloth with fine visible plain-weave threads, solid color with no pattern' },
  { id: 'brown', label: '棕色', base: '#694334', ink: '#482d22', weave: 'solid', words: 'warm deep cocoa-brown solid matte woven cotton-linen cloth with fine crisp weave texture and no pattern' },
  { id: 'natural', label: '本色', base: '#ebdfcf', ink: '#c6ac8c', weave: 'solid', words: 'unbleached oatmeal-ivory natural cotton linen with fine slubby plain weave and tiny natural flax flecks, solid with no pattern' },
  { id: 'green', label: '深绿', base: '#235138', ink: '#163f29', weave: 'solid', words: 'deep forest pine-green solid matte medium-weight cotton-linen cloth with fine visible plain weave and no pattern' },
  { id: 'pink-plaid', label: '粉格', base: '#f6ded9', ink: '#d99b9e', weave: 'tartan', words: 'delicate pastel blush-pink woven plaid cotton with fine overlapping dusty-pink bands and crisp ivory pin-check lines (fine small-scale checks, roughly 14 to 18 squares across the hoop)' },
  { id: 'brown-plaid', label: '棕格', base: '#e7d7c6', ink: '#532f22', weave: 'tartan', words: 'vintage dark chocolate-brown woven plaid cotton crossed by fine paired warm-ivory lines forming neat small heritage tartan checks across the hoop' },
  { id: 'sage-plaid', label: '鼠尾草格', base: '#f3efe3', ink: '#718373', weave: 'check', words: 'small-scale muted sage-green and warm cream woven gingham check cotton-linen (crisp fine squares about 14 to 18 checks across the hoop width, slightly darker sage where yarns cross)' },
  { id: 'mustard-plaid', label: '芥黄格', base: '#fff3dc', ink: '#d39a25', weave: 'check', words: 'small-scale warm mustard-yellow and cream woven gingham check cotton-linen (crisp fine squares about 14 to 18 checks across the hoop width, richer ochre where yarns cross)' },
  { id: 'pink-stripe', label: '粉条纹', base: '#fff1e9', ink: '#e69b9f', weave: 'stripe', words: 'fine narrow vertical dusty-pink and off-white woven cotton ticking stripes running evenly top to bottom inside the hoop' },
  { id: 'blue-stripe', label: '蓝条纹', base: '#ebedf3', ink: '#394666', weave: 'stripe', words: 'fine narrow vertical deep indigo-blue and off-white woven cotton ticking stripes running straight top to bottom inside the hoop' },
  { id: 'mustard-stripe', label: '芥黄条纹', base: '#fff5dc', ink: '#dbac39', weave: 'stripe', words: 'fine narrow vertical mustard-ochre and warm ivory woven cotton ticking stripes running evenly top to bottom inside the hoop' },
  { id: 'light-blue-stripe', label: '浅蓝条纹', base: '#eff3f8', ink: '#8396ae', weave: 'stripe', words: 'fine narrow vertical faded denim-blue and crisp white woven cotton ticking stripes running straight top to bottom inside the hoop' },
] as const

/** 多框组合底布混搭精选轮换顺序：条纹 / 格纹 / 纯色冷暖交替，让顾客一眼看到尽可能多的仓库实拍底布。 */
export const MULTI_FABRIC_SHOWCASE_ORDER: ReadonlyArray<typeof hoopFabrics[number]['id']> = [
  'light-blue-stripe',
  'sage-plaid',
  'natural',
  'light-blue',
  'pink-plaid',
  'mustard-plaid',
  'blue-stripe',
  'pink-stripe',
  'brown',
  'mustard-stripe',
  'green',
  'brown-plaid',
]

export function pickMultiHoopFabrics(count: number, offset = 0): Array<typeof hoopFabrics[number]> {
  const n = Math.max(1, Math.min(12, Math.trunc(count) || 1))
  const list: Array<typeof hoopFabrics[number]> = []
  const order = MULTI_FABRIC_SHOWCASE_ORDER
  for (let i = 0; i < n; i++) {
    const id = order[(i + offset) % order.length]!
    const found = hoopFabrics.find(f => f.id === id) ?? hoopFabrics[i % hoopFabrics.length]!
    list.push(found)
  }
  return list
}

export const hoopBows = [
  { id: 'floral', code: 'A', label: '碎花欧根纱', words: 'a delicate sheer ivory organza ribbon bow printed with tiny scattered watercolor pastel blossoms in soft pink, peach, butter-yellow, sage and baby blue; very light and semi-transparent so the top rim and cloth subtly show through' },
  { id: 'crochet', code: 'B', label: '钩花蕾丝', words: 'an off-white ecru crocheted cotton lace ribbon bow with open geometric eyelet holes, substantial handmade knitted yarn texture and scalloped picot edges' },
  { id: 'tulle', code: 'C', label: '蕾丝网纱', words: 'an airy pure-white fine-mesh tulle ribbon bow trimmed with delicate white embroidered floral lace along scalloped borders, softly gathered and translucent' },
  { id: 'linen', code: 'D', label: '本色棉麻', words: 'a soft washed oatmeal-ivory cotton-linen fabric ribbon bow with relaxed organic creases, slightly rustic matte weave and softly wavy pinked edges—never stiff, ironed or box-gift satin' },
  { id: 'none', code: '无', label: '不带蝴蝶结', words: 'NO BOW (BARE VINTAGE HOOP — CLEAN EXPOSED HANGER): Do NOT add any ribbon, bow, lace tie, twine, string, or fabric wrap anywhere on the hoop or top hanger. Leave the small ornate antique-brass D-ring hanger at 12 o\'clock completely bare, clean, and fully visible right above the top wooden frame rim (classic minimalist single bare hoop wall hanging—show ONLY ONE single hoop, never a multi-hoop gallery wall).' },
] as const

export const hoopScenes = [
  { id: 'wood', label: '暖木桌面', hint: '胡桃木板 · 自然窗光', words: 'CAMERA & SETTING: Overhead top-down candid maker smartphone photo of the hoop lying flat on a rich, rustic natural dark-oak / walnut wooden tabletop with prominent organic grain lines and matte wood texture. Natural soft side-window daylight with a gentle close contact shadow beneath the rim; no studio backdrop or extra props.' },
  { id: 'panel', label: '浅色墙板', hint: '白木墙板 · 垂直挂拍', words: 'CAMERA & SETTING: Straight-on candid maker smartphone photo of the hoop hanging flat against a clean whitewashed vertical shiplap / tongue-and-groove wooden wall with subtle real vertical board seams. Even soft natural daylight from a nearby window casting a delicate natural shadow under the rim; quiet, authentic nursery wall feel.' },
  { id: 'linen', label: '柔白棉麻', hint: '微皱原色亚麻平铺', words: 'CAMERA & SETTING: Overhead top-down candid maker smartphone photo of the hoop resting flat on naturally rumpled, softly creased washed off-white / pale-oatmeal linen fabric. Broad casual cloth folds outside the hoop contrast with the taut woven cloth inside; gentle natural window daylight with soft shadow.' },
  { id: 'hand', label: '窗边手持', hint: '轻拿木框 · 显真实尺寸', words: 'CAMERA & SETTING: Candid maker smartphone photo showing one natural adult hand holding the hoop upright by its upper-left or left outer edge (natural thumb and fingers gently touching the outer rim without covering the wool motif or bow). Photographed straight-on beside a bright window with soft natural daylight and a softly out-of-focus warm cream interior wall behind it. Show only the hand and wrist, never a face or torso.' },
  { id: 'nursery-wall', label: '儿童房墙面', hint: '奶白墙面 · 婴儿床虚化', words: 'CAMERA & SETTING: Warm natural-light Etsy nursery decor photograph of the hoop hanging neatly from a tiny brass wall pin against a soft matte warm-cream nursery bedroom wall. In the lower background softly out of focus, subtly hint at the natural beechwood rail of a baby crib and a draped oatmeal knit blanket. Gentle bright window daylight with delicate rim shadow; quiet, heartwarming nursery room atmosphere.' },
  { id: 'wood-easel', label: '桌面木支架', hint: '迷你木画架 · 窗台摆台', words: 'CAMERA & SETTING: Natural-light tabletop lifestyle photograph of the hoop standing upright on a tiny minimalist walnut wooden tabletop display easel resting on a bright sunlit oak desk or windowsill. Soft warm side-window light with softly blurred sheer curtains and subtle indoor greenery well behind it; authentic Etsy gift display look.' },
  { id: 'craft-flatlay', label: '手作桌平铺', hint: '亚麻桌 · 绣剪与羊毛点缀', words: 'CAMERA & SETTING: Overhead top-down artisan flat-lay photograph of the hoop resting flat on warm pale oatmeal linen cloth. Place only ultra-restrained craft accents neatly in the outer corners (well clear of the hoop): a tiny vintage brass embroidery scissors and two small soft tufts of natural wool roving matching the palette. Soft natural diffused window daylight.' },
  { id: 'gift-box', label: '牛皮礼盒拍', hint: '礼盒棉纸 · 送礼展示', words: 'CAMERA & SETTING: Clean overhead three-quarter Etsy gift-ready photograph of the hoop nestled neatly inside an open natural kraft-paper gift box lined with soft crinkled white tissue paper, resting on a warm light wooden table. Soft diffused natural window daylight with gentle shadow; zero logos, zero brand stickers or extra text.' },
] as const

export type HoopSceneId = typeof hoopScenes[number]['id'] | 'custom'

/** 多框组合（一张图放 2～9 个绣绷）物理允许的简洁背景：禁止单框专属的「窗边手持」「桌面木支架」「牛皮礼盒拍」。 */
export const HOOP_MULTI_SCENE_IDS: ReadonlyArray<typeof hoopScenes[number]['id']> = [
  'panel', 'nursery-wall', 'wood', 'linen', 'craft-flatlay',
]

export function isHoopSceneAllowedForDisplay(scene: HoopSceneId, display: HoopSettings['display']): boolean {
  if (display !== 'multi' || scene === 'custom') return true
  return (HOOP_MULTI_SCENE_IDS as readonly string[]).includes(scene)
}

export function hoopScenesForDisplay(display: HoopSettings['display']): ReadonlyArray<typeof hoopScenes[number]> {
  return display === 'multi'
    ? HOOP_MULTI_SCENE_IDS.map(id => hoopScenes.find(sc => sc.id === id)!).filter(Boolean)
    : hoopScenes
}

export const hoopShapes = [
  { id: 'round', label: '圆形', words: 'a true circular hoop, perfectly round with equal width and height in straight-on view' },
  { id: 'oval', label: '椭圆形', words: 'a classic upright symmetrical oval hoop, smooth continuous vertical ellipse about 1.28 times taller than wide' },
  { id: 'octagonal', label: '八角形', words: 'a vertical upright chamfered-corner octagonal rectangle hoop (straight long left and right sides, short flat top and bottom edges, and four clean 45-degree beveled corners—matching the classic 11.2cm x 14.8cm octagonal embroidery display frame, about 1.32 times taller than wide)' },
] as const

export const hoopStyles = [
  { id: 'realistic', label: '写实', words: 'ART STYLE — REALISTIC NEEDLE-FELTED WOOL PORTRAIT PAINTING: Render the animal/subject using authentic Etsy handmade "wool painting" technique—build naturalistic markings, coat patches, face geometry, ear shape and gentle expression by layering and blending short wispy tufts of multi-tone dyed carded wool directly into the fabric weave. The portrait stays as a soft shallow low-relief wool painting (roughly 3–6mm raised off the cloth) with organic feathery fiber transitions along its edges, blended color streaks of real wool roving, tiny hand-felted eyes/nose details and genuine handmade imperfections. Never render a real photographic pet pasted onto cloth, never a glossy 3D CGI toy, and never a protruding spherical plush head.' },
  { id: 'cartoon', label: '卡通', words: 'ART STYLE — CHARMING NAIVE FOLK-ART NURSERY WOOL APPLIQUÉ: Translate the subject into a gentle, endearing, slightly whimsical handmade storybook wool appliqué (like classic Scandinavian/cottage nursery wall hoops). Use a clean, charmingly simple silhouette, soft rounded handmade proportions, flat-to-low-relief padded wool (only about 2–5mm thick pressed snugly onto the cloth), tiny minimal dark felt/stitch dot eyes and simple flat-felted beak, ears, paws or limbs. Keep unmistakable handcrafted charm, soft fuzzy wool edges melting gently into the cloth weave, and natural matte wool colors. Strictly NO polished 3D-rendered character toy, NO round bulbous plush figurine stuck onto fabric, NO glossy specular highlights, NO digital vector illustration.' },
] as const

export const hoopCrops = [
  { id: 'auto', label: '自然构图', words: 'FRAMING INSIDE HOOP: Use the most natural balanced handmade composition for the subject, leaving comfortable breathing space of bare background cloth all around the wool motif and clear space below for any stitched name.' },
  { id: 'full', label: '全身', words: 'FRAMING INSIDE HOOP: Show the complete full-body subject (head, body, legs/paws, ears and tail where applicable) comfortably scaled inside the cloth opening with clear fabric margin around all sides.' },
  { id: 'portrait', label: '头肩像', words: 'FRAMING INSIDE HOOP: Depict a charming head-and-chest portrait centered in the hoop, including full ears and head silhouette, tapering softly into feathery felted wool along the lower chest edge.' },
] as const

export const hoopAccents = [
  { id: 'plain', label: '不加点缀', words: 'Leave the surrounding cloth cleanly bare apart from its natural weave and any requested stitched name.' },
  { id: 'neck-bow', label: '细线小领结', words: 'Tie one tiny, ultra-delicate hand-knotted thin cotton embroidery-thread bow (about 1mm thread thickness, in muted cream, soft beige or dark cocoa matching the cloth) loosely around the animal/subject neck with two dainty trailing thread ends resting softly over the wool.' },
  { id: 'floral', label: '迷你小花环绕', words: 'Hand-stitch 6 to 8 tiny, very dainty raised French-knot three-petal mini blossoms (each only a few millimeters wide, in cream/ivory or soft muted pastel) with two tiny olive-green leaf stitches, spaced sparingly and evenly near the inner hoop margin, well clear of the central motif, top bow and any stitched name.' },
  { id: 'daisy', label: '雏菊草叶', words: 'Hand-stitch one or two very small, restrained minimalist cotton-thread daisies (tiny white petals, warm ochre French-knot centers) and delicate slender olive-green stem/leaf stitches nestled subtly near the lower sides—keep them miniature and understated so they never overpower the wool subject.' },
] as const

export const hoopRatios = ['1:1', '4:5', '3:4'] as const

export interface HoopSettings {
  display: typeof hoopDisplays[number]['id']
  fabricMix: boolean
  hoopCount: number
  sizeMix: typeof hoopSizeModes[number]['id']
  shape: typeof hoopShapes[number]['id']
  fabric: typeof hoopFabrics[number]['id']
  bow: typeof hoopBows[number]['id']
  style: typeof hoopStyles[number]['id']
  scene: HoopSceneId
  customScene?: string
  crop: typeof hoopCrops[number]['id']
  accent: typeof hoopAccents[number]['id']
  ratio: typeof hoopRatios[number]
  name: string
  notes: string
  count: number
}

export const defaultHoopSettings: HoopSettings = {
  display: 'single', fabricMix: false, hoopCount: 1, sizeMix: 'varied',
  shape: 'oval', fabric: 'sage-plaid', bow: 'linen', style: 'cartoon',
  scene: 'wood', customScene: '', crop: 'auto', accent: 'plain', ratio: '1:1', name: '', notes: '', count: 1,
}

const cleanText = (input: unknown, length: number): string => typeof input === 'string'
  ? Array.from(input.trim().replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, length).join('') : ''
function optionOf<T extends { id: string }>(options: readonly T[], id: unknown, fallback: T['id']): T {
  return options.find(option => option.id === id) ?? options.find(option => option.id === fallback)!
}
export function normalizeHoopSettings(value?: unknown): HoopSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const defaults = defaultHoopSettings
  const display = optionOf(hoopDisplays, raw.display, defaults.display).id
  const rawHoopCount = typeof raw.hoopCount === 'number' && Number.isInteger(raw.hoopCount) ? raw.hoopCount : undefined
  const hoopCount = display === 'multi'
    ? (rawHoopCount && rawHoopCount >= 2 && rawHoopCount <= 9 ? rawHoopCount : 4)
    : 1
  const rawScene: HoopSceneId = raw.scene === 'custom' ? 'custom' : optionOf(hoopScenes, raw.scene, display === 'multi' ? 'panel' : 'wood').id
  const scene: HoopSceneId = isHoopSceneAllowedForDisplay(rawScene, display) ? rawScene : 'panel'
  return {
    display,
    fabricMix: display === 'multi' ? raw.fabricMix !== false : false,
    hoopCount,
    sizeMix: optionOf(hoopSizeModes, raw.sizeMix, defaults.sizeMix).id,
    shape: optionOf(hoopShapes, raw.shape, defaults.shape).id,
    fabric: optionOf(hoopFabrics, raw.fabric, defaults.fabric).id,
    bow: optionOf(hoopBows, raw.bow, defaults.bow).id,
    style: optionOf(hoopStyles, raw.style, defaults.style).id,
    scene,
    customScene: cleanText(raw.customScene, 300),
    crop: optionOf(hoopCrops, raw.crop, defaults.crop).id,
    accent: optionOf(hoopAccents, raw.accent, defaults.accent).id,
    ratio: hoopRatios.find(ratio => ratio === raw.ratio) ?? defaults.ratio,
    name: cleanText(raw.name, 30), notes: cleanText(raw.notes, 400),
    count: typeof raw.count === 'number' && Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= 4 ? raw.count : defaults.count,
  }
}

export function hoopMaterials(input: Partial<HoopSettings>) {
  const s = normalizeHoopSettings(input)
  return {
    display: optionOf(hoopDisplays, s.display, defaultHoopSettings.display),
    sizeMix: optionOf(hoopSizeModes, s.sizeMix, defaultHoopSettings.sizeMix),
    shape: optionOf(hoopShapes, s.shape, defaultHoopSettings.shape),
    fabric: optionOf(hoopFabrics, s.fabric, defaultHoopSettings.fabric),
    bow: optionOf(hoopBows, s.bow, defaultHoopSettings.bow),
    style: optionOf(hoopStyles, s.style, defaultHoopSettings.style),
    scene: s.scene === 'custom'
      ? { id: 'custom' as const, label: '自定义背景', hint: '按输入描述生成场景', words: `CAMERA & SETTING (USER-DEFINED PHOTOGRAPHY BACKGROUND): Photograph this handmade embroidery hoop setup naturally placed or hung inside this user-requested real-world setting: ${JSON.stringify(s.customScene || 'warm natural sunlit handmade studio tabletop')}. Match natural daylight direction, soft contact shadows and realistic surface perspective; keep the hoop frame, cloth, bow and needle-felted wool artwork 100% faithful without adding unrelated clutter.` }
      : optionOf(hoopScenes, s.scene, 'wood'),
    crop: optionOf(hoopCrops, s.crop, defaultHoopSettings.crop),
    accent: optionOf(hoopAccents, s.accent, defaultHoopSettings.accent),
  }
}

export function hoopTitle(input: Partial<HoopSettings>): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  const subject = s.name || Array.from(s.notes).slice(0, 14).join('')
  if (s.display === 'multi') {
    const fabricTag = s.fabricMix ? '多底布混搭' : m.fabric.label
    return [subject, `${s.hoopCount}框组合绣绷`, fabricTag, m.style.label].filter(Boolean).join(' · ')
  }
  return [subject, m.fabric.label + m.shape.label + '绣绷', m.style.label].filter(Boolean).join(' · ')
}

/** 为多框组合自动分配「有大有小」三档自然尺码标签（大框居中视觉重心，中小框自然错落环绕）。 */
function variedSizeTier(index: number, total: number): string {
  if (total === 2) return index === 0 ? 'Large hero (~18cm)' : 'Medium companion (~13cm)'
  if (total === 3) return ['Large hero (~18cm)', 'Medium (~14cm)', 'Small accent (~10cm)'][index]!
  const pattern = ['Large hero (~19cm)', 'Small accent (~10cm)', 'Medium (~14cm)', 'Large (~18cm)', 'Small (~11cm)', 'Medium (~15cm)', 'Small (~10cm)', 'Medium (~14cm)', 'Small (~10cm)']
  return pattern[index % pattern.length]!
}

function multiHoopSceneWords(s: HoopSettings, m: ReturnType<typeof hoopMaterials>, n: number): string {
  if (s.scene === 'custom') return m.scene.words
  switch (s.scene) {
    case 'panel':
      return `CAMERA & SETTING (BENCHMARK CLEAN MULTI-HOOP GALLERY WALL): Straight-on, crisp, ultra-clean candid smartphone photograph of all ${n} hoops hanging neatly together on a bright whitewashed vertical shiplap / tongue-and-groove wooden wall with subtle authentic vertical plank seams. Soft, even natural side-window daylight casting delicate realistic rim shadows underneath each hoop; completely simple, serene, clutter-free wall background.`
    case 'nursery-wall':
      return `CAMERA & SETTING (MINIMALIST NURSERY GALLERY WALL): Clean straight-on natural-light Etsy nursery decor photograph of all ${n} hoops hung together in a neat organic cluster against a plain matte warm-cream / off-white nursery bedroom wall. Keep the wall spacious, calm and ultra-clean with zero extra clutter.`
    case 'wood':
      return `CAMERA & SETTING (CLEAN RUSTIC WOOD FLAT-LAY): Straight-down overhead candid smartphone photograph of all ${n} hoops arranged flat together on warm natural oak / walnut wooden planks with clear breathing space between rims, soft side-window daylight and gentle contact shadows; zero extra props.`
    case 'linen':
      return `CAMERA & SETTING (CLEAN NATURAL LINEN FLAT-LAY): Straight-down overhead candid smartphone photograph of all ${n} hoops arranged neatly together on softly creased off-white / pale oatmeal cotton-linen cloth with generous spacing between rims and gentle natural daylight shadows; completely simple, clutter-free background.`
    case 'craft-flatlay':
      return `CAMERA & SETTING (ARTISAN CRAFT TABLE MULTI-HOOP FLAT-LAY): Straight-down overhead candid artisan photograph of all ${n} hoops arranged neatly together on warm pale oatmeal linen cloth with clear spacing between rims; tuck ONLY ultra-restrained craft accents neatly in the far outer corners (well clear of every hoop): one tiny vintage brass embroidery scissors and two small tufts of natural matte wool roving. Soft diffused natural window daylight.`
    default:
      return `CAMERA & SETTING (SIMPLE AUTHENTIC MULTI-HOOP DISPLAY): Clean, uncluttered straight-on or overhead candid smartphone photograph presenting all ${n} hoops together clearly in frame against a very simple bright neutral surface (${m.scene.label} tone), with soft even natural window daylight, gentle realistic contact shadows, and zero distracting props.`
  }
}

function multiHoopPrompt(s: HoopSettings, m: ReturnType<typeof hoopMaterials>, hasCraftReference: boolean, hasSubject: boolean): string {
  const n = Math.max(2, Math.min(9, s.hoopCount))
  const hasBow = s.bow !== 'none'
  const assignedFabrics = s.fabricMix ? pickMultiHoopFabrics(n) : Array.from({ length: n }, () => m.fabric)
  const slotLines = assignedFabrics.map((fab, idx) => {
    const sizeSpec = s.sizeMix === 'varied' ? variedSizeTier(idx, n) : 'Consistent medium (~14cm)'
    const subjectRef = hasSubject ? `Subject #${idx + 1} from Image 1` : `distinct motif #${idx + 1}`
    return `- Hoop #${idx + 1} [${sizeSpec}]: ${subjectRef} needle-felted onto ${fab.label} (${fab.words}).`
  })
  const darkCloth = !s.fabricMix && ['brown', 'green', 'brown-plaid'].includes(s.fabric)

  return [
    `Create ONE authentic, clean, simple candid smartphone product photograph (aspect ratio ${s.ratio}) showcasing EXACTLY ${n} separate handmade needle-felted wool embroidery hoops arranged together as ONE cohesive multi-hoop collection (matching the crisp, authentic Etsy nursery gallery wall aesthetic).`,
    hasSubject
      ? `MULTI-SUBJECT REFERENCE SHEET (STRICT 1-TO-1 MAPPING — EXACTLY ${n} HOOPS): Image 1 is a clean numbered reference board displaying ${n} individual uploaded subjects labeled #1 through #${n}. Create EXACTLY ${n} separate embroidery hoops—ONE dedicated hoop per numbered subject (#1 through #${n}), faithfully preserving each subject’s exact animal/character identity, pose, ear shape, markings and colors as shallow flat-to-low-relief needle-felted wool punched directly into its cloth. Do NOT drop any subject, do NOT duplicate any subject, do NOT invent extra hoops beyond ${n}, and NEVER write or stitch the helper numbers (#1..#${n}) into the photograph!`
      : `MULTI-HOOP SUBJECTS: Create EXACTLY ${n} distinct, harmonious handmade needle-felted wool motifs guided by the user description below.`,
    hasCraftReference
      ? `CRAFT TEXTURE SAMPLE — Image ${hasSubject ? '2' : '1'} is a craft reference ONLY. Match its authentic shallow needle-felted wool thickness (2–5mm), matte fuzzy fiber edges and candid maker photography feel. Do NOT copy its animal, fabric, or background.`
      : '',
    s.notes ? `USER DESIGN NOTES (apply visually across the hoop set, never print as text): ${JSON.stringify(s.notes)}.` : '',
    s.sizeMix === 'varied'
      ? `MULTI-HOOP LAYOUT & VARIED SIZES (CRITICAL — ORGANIC MIXED SIZES "有大有小"): Arrange all ${n} hoops in a natural, airy, organically staggered gallery-wall cluster with visibly varied large, medium, and small hoop diameters (2–3 larger hero hoops anchoring the middle balanced by medium and petite accent hoops around them—NOT a rigid uniform grid!). Leave clean, realistic spacing between every hoop rim so ZERO hoops overlap, and leave generous clean background margin around the entire cluster so NO hoop is cropped.`
      : `MULTI-HOOP LAYOUT (BALANCED UNIFORM SIZES): Arrange all ${n} hoops of consistent medium size neatly with clean even breathing room between rims and comfortable outer background margins, zero overlapping or cropped rims.`,
    'PER-HOOP SIZE & REAL STORE GROUND FABRIC ASSIGNMENT (STRICT — USE ONLY THESE REAL STOCKED FABRICS):',
    ...slotLines,
    s.fabricMix
      ? `MAXIMUM REAL FABRIC VARIETY: Because customers want to see as many real store fabric styles at a glance as possible, strictly keep EVERY hoop’s assigned ground fabric distinct as listed above (mixing our exact stocked solids, woven gingham/tartan plaids, and vertical ticking stripes). Stretch each cloth drum-tight with crisp visible cotton/linen threads; NEVER invent unstocked floral/polka-dot prints or shiny fabrics.`
      : `UNIFIED GROUND FABRIC: Use ${m.fabric.words} stretched drum-tight inside all ${n} hoops.`,
    `CORE CRAFT TECHNIQUE (CRITICAL): Every single hoop displays flat-to-low-relief needle-felted wool punched directly INTO its woven ground cloth (only 2–5mm soft organic relief, matte raw wool fibers softly blending into the fabric weave)—NEVER 3D protruding plush toys, NEVER glossy CGI, NEVER flat digital stickers.`,
    m.style.words,
    m.crop.words,
    `EXACT WHOLESALE HOOP FRAMES (ALL ${n} HOOPS): Every hoop uses ${m.shape.words} in the exact flexible vintage faux-wood rubber/resin display rim (slender rounded tubular warm caramel-brown wood-grain rim with high-contrast dark brown swirling wood-grain texture, NOT bamboo with a side tension screw).${hasBow ? ` At 12 o’clock on each hoop, tie one proportionally scaled ${m.bow.words} snugly and flush over the top rim apex completely covering the metal hanger.` : ` At 12 o’clock on every single hoop, leave the small ornate antique-brass D-ring hanging loop completely bare, clean, and fully visible right above the top wooden rim—NO ribbons, bows, twine or strings anywhere.`}`,
    m.accent.words,
    s.name
      ? `HAND-STITCHED NAME: If appropriate on the main hero hoop, subtly hand-embroider ${JSON.stringify(s.name)} in fine ${darkCloth ? 'warm ivory' : 'charcoal-black'} cursive cotton thread. No other random text anywhere.`
      : 'NO TEXT: Do NOT add any numbers (#1, #2...), names, captions, watermarks or labels anywhere in the photo.',
    multiHoopSceneWords(s, m, n),
    'PHOTOGRAPHY AUTHENTICITY: Unpolished, crisp natural-daylight smartphone photograph taken straight-on by a real handmade studio—true-to-life matte wool fibers, crisp woven cloth grain across every hoop, realistic subtle rim shadows, very simple clean background, ZERO watermarks or graphic collages.',
  ].filter(Boolean).join('\n')
}

/** 主图决定图案。第二张只提供针毡做法，布料、框、蝴蝶结和拍摄环境始终由控件决定。 */
export function hoopPrompt(input: Partial<HoopSettings>, hasCraftReference = false, hasSubject = true): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  if (!hasSubject && !s.notes) throw new Error('请上传主体图，或写下想做的图案')
  if (s.scene === 'custom' && !s.customScene?.trim()) throw new Error('选择「自定义背景」后，请填写想拍摄的背景描述')
  if (s.display === 'multi') {
    return multiHoopPrompt(s, m, hasCraftReference, hasSubject)
  }
  const darkCloth = ['brown', 'green', 'brown-plaid'].includes(s.fabric)
  const hasBow = s.bow !== 'none'
  return [
    hasBow
      ? `Create ONE authentic, unpolished candid smartphone product photograph (aspect ratio ${s.ratio}) of a single handmade needle-felted wool embroidery hoop wall hanging, shot in natural daylight like a real Etsy artisan listing. Show the complete hoop rim and top ribbon bow tied directly onto the top hanger with comfortable natural breathing room (~8–12%) around all sides.`
      : `Create ONE authentic, unpolished candid smartphone product photograph (aspect ratio ${s.ratio}) of a single handmade needle-felted wool embroidery hoop wall hanging, shot in natural daylight like a real Etsy artisan listing. Show ONLY ONE single hoop centered cleanly in the frame (never a multi-hoop wall gallery) with the complete faux-wood rim and bare antique-brass top hanger visible and comfortable natural breathing room (~10–14%) around all sides.`,
    hasSubject
      ? 'SUBJECT SOURCE — Image 1 is the subject reference. Recreate ONLY the depicted animal, character or motif as a flat-to-low-relief needle-felted wool artwork punched into the hoop cloth. Faithfully preserve subject count, pose, coat markings, color placement, ear shape and signature features. Ignore Image 1\'s original background, props, hands, frame, or text.'
      : 'SUBJECT SOURCE — Create the central needle-felted wool motif from the user description below.',
    hasCraftReference
      ? `CRAFT TEXTURE SAMPLE — Image ${hasSubject ? '2' : '1'} is a craft reference ONLY. Match its authentic handmade needle-felted wool-painting thickness, shallow low-relief height off the fabric, soft organic fiber edges, and real maker smartphone photography feel. Do NOT copy its animal, breed, colors, name, bow, fabric, hoop shape or background.`
      : '',
    s.notes ? `USER DESIGN NOTES (visual motif details only, never write these notes as text): ${JSON.stringify(s.notes)}.` : '',
    'CORE CRAFT TECHNIQUE (CRITICAL): This is a flat-to-low-relief needle-felted wool picture worked directly INTO the woven ground cloth—NOT a 3D stuffed toy or freestanding felt figurine glued onto fabric. Carded short wool fibers are needle-punched flat into the cloth weave, rising only 2–6mm in soft organic relief, with wispy hand-felted fiber edges softly blending into the visible fabric grid and delicate micro-shadows where wool meets cloth. Every surface is genuinely matte, fibrous, tactile raw wool with subtle handmade asymmetry. Zero CGI gloss, zero smooth 3D toy sculpting, zero satin-stitch fill embroidery, zero printed transfer patches.',
    m.style.words,
    m.crop.words,
    `EXACT WHOLESALE HOOP FRAME: ${m.shape.words}. Render the exact flexible vintage faux-wood rubber/resin display hoop: a slender rounded tubular outer rim with a warm pale-caramel / light-tan matte base heavily patterned all the way around with HIGH-CONTRAST dark-brown embossed & printed swirling wood-grain patches, curved knot rings and dashed timber lines (distinctly vintage faux-wood graphic grain—NOT smooth dark polished real walnut furniture wood, NOT a bamboo hoop with a side metal tension screw). Hide the inner compression ring behind the cloth.${hasBow ? ' At 12 o\'clock, the top metal hanger loop and its brass neck/crossbar are COMPLETELY covered and hidden by the fabric bow knot resting flush on the wooden rim—NO metal hardware, screw, neck or brass ring should be visible anywhere.' : ' At 12 o\'clock, the frame has a small ornate antiqued-brass D-ring hanger seated on a short horizontal crossbar, left completely bare and clearly visible above the top rim.'}`,
    `GROUND FABRIC INSIDE HOOP: ${m.fabric.words}. Stretch the cloth drum-tight edge to edge with crisp, macro-visible cotton/linen warp and weft threads running straight behind the wool motif (no puckering, no loose fabric outside the rim). ${m.accent.words}`,
    hasBow
      ? `MANDATORY TOP BOW POSITION (TIED FLUSH ON THE 12 O'CLOCK RIM APEX — 100% COVERING ALL METAL HARDWARE): Tie exactly ONE ${m.bow.words} snugly and flush right at the 12 o'clock top apex of the wooden hoop rim, wrapped tightly over the entire top hanger junction so the bow's center knot rests DIRECTLY TOUCHING the top edge of the faux-wood rim with ZERO gap underneath it. CRITICAL: The bow knot MUST completely conceal BOTH the brass hanger loop AND its lower brass stem/crossbar—ZERO metal ring poking above the knot AND ZERO brass neck/stem peeking in a gap below the knot! The lower edge of the center knot hugs the top wooden rim snugly (matching real handmade hoops where the ribbon is knotted flush over the entire top bracket), while the two soft relaxed bow loops rise gently above 12 o'clock and the two short-to-medium soft tails drape smoothly downward over the upper-left and upper-right curved/beveled frame rim shoulders (finishing neatly near 10 o'clock and 2 o'clock, total bow width about 65%–85% of the hoop width) without poking into the central wool motif or flaring wide into the background. Never stiffly starched like a formal gift-box bowtie.`
      : m.bow.words,
    s.name
      ? `HAND-STITCHED NAME: Centered neatly in the open fabric space directly below the wool motif, hand-embroider exactly ${JSON.stringify(s.name)} once (preserving exact spelling, spacing and capitalization) in delicate cursive backstitch / stem-stitch using fine ${darkCloth ? 'warm ivory' : 'charcoal-black'} cotton embroidery floss, with subtle authentic hand-stitched irregularity—never printed or digital font. No other letters anywhere.`
      : 'NO TEXT: Do not add any name, caption, letters, numbers, labels or signatures anywhere in the image (unless the requested subject itself is a single felted monogram letter).',
    m.scene.words,
    `PHOTOGRAPHY AUTHENTICITY: Natural raw smartphone photography by a real handmade studio—realistic exposure, crisp macro detail on woven cloth threads, raw wool fibers, faux-wood embossed markings${hasBow ? ' and soft ribbon bow texture' : ' and antique-brass hanger metal'}. Natural slight lens softness at outer corners; NO artificial studio rim lights, NO overly slick AI commercial retouching, NO watermarks, NO split-screen or collage graphics.`,
  ].filter(Boolean).join('\n')
}

/** 基于当前绣绷成品图做局部精修，严格锁定原有仿木纹框、底布、蝴蝶结（或无蝴蝶结）、多框数量与浅浮雕针毡工艺，只改用户要求的细节。 */
export function hoopRevisePrompt(input: Partial<HoopSettings>, instruction: string): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  const edit = cleanText(instruction, 400)
  if (!edit) throw new Error('请写下想修改的细节')
  const darkCloth = !s.fabricMix && ['brown', 'green', 'brown-plaid'].includes(s.fabric)
  const hasBow = s.bow !== 'none'
  const multiNote = s.display === 'multi'
    ? `Keep ALL ${s.hoopCount} hoops, their varied sizes, staggered arrangement and distinct stocked ground fabrics from Image 1 intact—`
    : ''
  return [
    'LOCAL REFINEMENT OF AN EXISTING HANDMADE NEEDLE-FELTED HOOP PHOTOGRAPH (Image 1).',
    `${multiNote}Keep the overall composition, camera angle, natural daylight smartphone photography feel, 1688 vintage patterned faux-wood embroidery hoop rim(s), woven ground fabric(s), ${hasBow ? 'top ribbon bow(s) tied flush on the 12 o\'clock rim apex completely hiding all brass hanger hardware (zero metal visible above or below the knot)' : 'clean bare exposed antique-brass D-ring hanger(s) with NO bow'}, background setting, and flat-to-low-relief matte needle-felted wool painting texture from Image 1 intact—change ONLY what the user explicitly requests below.`,
    `USER REVISION REQUEST: ${JSON.stringify(edit)}.`,
    `LOCKED MATERIAL BASELINE (unless the revision request explicitly asks to change it): ${m.shape.label} hoop (${m.shape.words}); ${s.display === 'multi' && s.fabricMix ? 'distinct real store fabrics across the hoops' : `ground cloth ${m.fabric.words}`}; ${hasBow ? `top bow ${m.bow.words} tied snugly and flush directly on the 12 o'clock wooden rim apex, 100% concealing both the brass hanger ring and lower brass stem with zero visible metal` : 'NO bow or ribbon, bare exposed antique-brass D-ring hanger at 12 o\'clock'}; ${m.style.id === 'realistic' ? 'shallow low-relief realistic wool painting' : 'flat-to-low-relief naive nursery wool appliqué'}; any hand-stitched text uses fine ${darkCloth ? 'warm ivory' : 'charcoal-black'} cotton cursive backstitch.`,
    'STRICT QUALITY RULES: Every wool surface stays genuinely matte and needle-punched flat into the woven cloth (2–6mm relief, never a glossy 3D plush toy). Preserve crisp woven cloth threads, embossed faux-wood grain, natural soft shadows and authentic maker-photo realism. No watermarks, no split comparisons, no extra unintended text.',
  ].join('\n')
}
