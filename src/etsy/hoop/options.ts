// 基于 27 张真实绣绷成品图、1688 仿木纹外框实拍及 1-12 号布料 / A-D 蝴蝶结色卡反推（v2）。
// 色卡顺序与员工手中的 1 至 12 号布、A 至 D 款蝴蝶结一一对应，编号只用于选料。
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
  return {
    shape: optionOf(hoopShapes, raw.shape, defaults.shape).id,
    fabric: optionOf(hoopFabrics, raw.fabric, defaults.fabric).id,
    bow: optionOf(hoopBows, raw.bow, defaults.bow).id,
    style: optionOf(hoopStyles, raw.style, defaults.style).id,
    scene: raw.scene === 'custom' ? 'custom' : optionOf(hoopScenes, raw.scene, 'wood').id,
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
    shape: optionOf(hoopShapes, s.shape, defaultHoopSettings.shape),
    fabric: optionOf(hoopFabrics, s.fabric, defaultHoopSettings.fabric),
    bow: optionOf(hoopBows, s.bow, defaultHoopSettings.bow),
    style: optionOf(hoopStyles, s.style, defaultHoopSettings.style),
    scene: s.scene === 'custom'
      ? { id: 'custom' as const, label: '自定义背景', hint: '按输入描述生成场景', words: `CAMERA & SETTING (USER-DEFINED PHOTOGRAPHY BACKGROUND): Photograph this single handmade embroidery hoop naturally placed or hung inside this user-requested real-world setting: ${JSON.stringify(s.customScene || 'warm natural sunlit handmade studio tabletop')}. Match natural daylight direction, soft contact shadows and realistic surface perspective; keep the hoop frame, cloth, bow and needle-felted wool artwork 100% faithful without adding unrelated clutter.` }
      : optionOf(hoopScenes, s.scene, 'wood'),
    crop: optionOf(hoopCrops, s.crop, defaultHoopSettings.crop),
    accent: optionOf(hoopAccents, s.accent, defaultHoopSettings.accent),
  }
}

export function hoopTitle(input: Partial<HoopSettings>): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  const subject = s.name || Array.from(s.notes).slice(0, 14).join('')
  return [subject, m.fabric.label + m.shape.label + '绣绷', m.style.label].filter(Boolean).join(' · ')
}

/** 主图决定图案。第二张只提供针毡做法，布料、框、蝴蝶结和拍摄环境始终由控件决定。 */
export function hoopPrompt(input: Partial<HoopSettings>, hasCraftReference = false, hasSubject = true): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  if (!hasSubject && !s.notes) throw new Error('请上传主体图，或写下想做的图案')
  if (s.scene === 'custom' && !s.customScene?.trim()) throw new Error('选择「自定义背景」后，请填写想拍摄的背景描述')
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

/** 基于当前绣绷成品图做局部精修，严格锁定原有仿木纹框、底布、蝴蝶结（或无蝴蝶结）和浅浮雕针毡工艺，只改用户要求的细节。 */
export function hoopRevisePrompt(input: Partial<HoopSettings>, instruction: string): string {
  const s = normalizeHoopSettings(input), m = hoopMaterials(s)
  const edit = cleanText(instruction, 400)
  if (!edit) throw new Error('请写下想修改的细节')
  const darkCloth = ['brown', 'green', 'brown-plaid'].includes(s.fabric)
  const hasBow = s.bow !== 'none'
  return [
    'LOCAL REFINEMENT OF AN EXISTING HANDMADE NEEDLE-FELTED HOOP PHOTOGRAPH (Image 1).',
    `Keep the overall composition, camera angle, natural daylight smartphone photography feel, 1688 vintage patterned faux-wood embroidery hoop rim, woven ground fabric, ${hasBow ? 'top ribbon bow tied flush on the 12 o\'clock rim apex completely hiding all brass hanger hardware (zero metal visible above or below the knot)' : 'clean bare exposed antique-brass D-ring hanger with NO bow'}, background setting, and flat-to-low-relief matte needle-felted wool painting texture from Image 1 intact—change ONLY what the user explicitly requests below.`,
    `USER REVISION REQUEST: ${JSON.stringify(edit)}.`,
    `LOCKED MATERIAL BASELINE (unless the revision request explicitly asks to change it): ${m.shape.label} hoop (${m.shape.words}); ground cloth ${m.fabric.words}; ${hasBow ? `top bow ${m.bow.words} tied snugly and flush directly on the 12 o'clock wooden rim apex, 100% concealing both the brass hanger ring and lower brass stem with zero visible metal` : 'NO bow or ribbon, bare exposed antique-brass D-ring hanger at 12 o\'clock'}; ${m.style.id === 'realistic' ? 'shallow low-relief realistic wool painting' : 'flat-to-low-relief naive nursery wool appliqué'}; any hand-stitched text uses fine ${darkCloth ? 'warm ivory' : 'charcoal-black'} cotton cursive backstitch.`,
    'STRICT QUALITY RULES: Every wool surface stays genuinely matte and needle-punched flat into the woven cloth (2–6mm relief, never a glossy 3D plush toy). Preserve crisp woven cloth threads, embossed faux-wood grain, natural soft shadows and authentic maker-photo realism. No watermarks, no split comparisons, no extra unintended text.',
  ].join('\n')
}
