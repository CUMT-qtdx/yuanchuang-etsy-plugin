/**
 * 挂饰工作台内置场景、光线与提示词规则（charm-rules-v1）。
 * 基于 E:\etsy\挂饰图 全部 18 张素材（对标店铺 Bellabit / thecharmatelierbyvs 与员工组装银饰实拍）反推。
 */
export const CHARM_RULES_VERSION = 'charm_rules_v1'

export const charmScenes = [
  {
    id: 'bag-black',
    label: '黑皮包挂拍',
    badge: '对标主力',
    hint: '极简黑皮肩包 · 奶油台面',
    words: [
      'CAMERA & SETTING (BENCHMARK ETSY BLACK LEATHER BAG SHOT): Close-to-medium three-quarter product photograph of a sleek, minimalist, smooth matte-black structured leather crescent shoulder handbag resting cleanly on a bright warm-cream tabletop against a minimalist pale off-white plaster wall with soft natural window light and subtle airy diagonal shadow.',
      'MOUNTING & HARDWARE MATCH: Clip the charm’s exact top clasp/carabiner cleanly onto the side strap ring of the black handbag (match the bag’s small side D-ring/square ring finish naturally to the charm’s metal—cool polished silver ring for silver charms, warm brass/gold ring for gold charms). Let the charm hang naturally straight down along the right edge of the black leather bag body so every dangling chain, bead, metal charm and caged stone stands out crisply against the smooth matte black leather.',
      'STRICTLY UNBRANDED BAG: The handbag MUST be completely unbranded with ZERO logos, ZERO embossed letters, ZERO monograms and ZERO visible brand tags.',
    ].join(' '),
  },
  {
    id: 'hand-hold',
    label: '指尖轻提悬垂',
    badge: '店铺爆款',
    hint: '顶部轻捏扣环 · 极简纯底',
    words: [
      'CAMERA & SETTING (BENCHMARK ETSY FINGERTIP-HELD DANGLING SHOT): Clean, bright, straight-on studio-natural product photograph matching minimalist Etsy bag-charm shops. Natural clean manicured fingertips barely enter the very top center edge of the frame (only the very tips of thumb and index finger occupying the top 5%–10% edge, lightly pinching the top ring or top of the clasp/carabiner—never covering any beads or charms).',
      'NATURAL VERTICAL DRAPE & PURE BACKDROP: The entire keychain/bag charm hangs straight down vertically centered in the frame under natural gravity, with every chain strand, bow, star, bead, padlock/heart and wire-caged crystal gently separated and fully visible without tangling or overlapping. Background is a clean, airy, uniform pale off-white / soft warm light-grey minimalist studio wall with even soft natural daylight, zero clutter, zero dark vignettes and zero props.',
    ].join(' '),
  },
  {
    id: 'bag-canvas',
    label: '炭灰布包挂拍',
    badge: '日常通勤',
    hint: '慵懒炭灰布包 · 自然挂拍',
    words: [
      'CAMERA & SETTING (MINIMALIST CHARCOAL HOBO TOTE SHOT): Natural daylight product photograph of a relaxed, minimalist matte charcoal-grey / dark slate canvas or soft matte nylon slouchy shoulder hobo bag against a clean softly lit warm off-white / pale beige wall.',
      'MOUNTING: Clip the charm’s exact top clasp onto the bag’s matte metal strap ring (matching the charm’s silver or gold tone) so all chains, metal charms, beads and stones drape naturally and cleanly down the side of the soft charcoal fabric. Keep the bag 100% unbranded with zero logos or printed text.',
    ].join(' '),
  },
  {
    id: 'bag-cream',
    label: '浅色通勤包',
    badge: '清爽百搭',
    hint: '奶油米白肩包 · 柔和自然',
    words: [
      'CAMERA & SETTING (LIGHT CREAM / OATMEAL BAG SHOT): Bright, airy natural-light product photograph of a minimalist matte warm-cream / soft oatmeal smooth leather or clean linen-canvas shoulder bag resting cleanly on a pale neutral surface against an uncluttered off-white wall.',
      'MOUNTING: Clip the charm’s exact top clasp onto the side strap hardware (matching the charm’s metal tone) so the charm hangs naturally and gracefully along the clean side of the light bag with delicate crisp shadow. Completely unbranded bag with zero logos or text.',
    ].join(' '),
  },
  {
    id: 'white-flat',
    label: '极简白底平铺',
    badge: '细节清晰',
    hint: '纯净暖白台面 · 俯拍舒展',
    words: [
      'CAMERA & SETTING (MINIMALIST PURE-WHITE OVERHEAD FLAT-LAY): Clean, straight-down overhead product photograph of the single bag charm/keychain laid flat and neatly arranged in natural graceful alignment on a smooth, matte warm-white / soft-ivory minimalist studio surface.',
      'LAYOUT: Gently fan out the dangling chains and charms slightly so every single bead, star, bow, engraved heart, key/lock and wire-caged stone is 100% visible, unstacked, sharp and casting only a very soft, delicate natural daylight contact shadow on the clean white surface. Zero clutter, zero extra items, zero text.',
    ].join(' '),
  },
  {
    id: 'plate-flat',
    label: '白瓷盘 / 质感桌面',
    badge: '精致杂志',
    hint: '白瓷圆盘 · 极简桌面构图',
    words: [
      'CAMERA & SETTING (EDITORIAL CERAMIC PLATE OVERHEAD FLAT-LAY): Clean, tasteful overhead natural-daylight flat-lay photograph of the single bag charm/keychain resting neatly centered inside a smooth glossy pure-white minimalist porcelain round plate placed on a clean pale linen or matte warm walnut tabletop.',
      'RESTRAINT: Gently arrange the chains so every charm and caged stone is fully visible and uncluttered. Keep the ceramic dish completely pure white and understated—ZERO random gibberish printed cards, ZERO messy props, ZERO brand logos or readable filler text.',
    ].join(' '),
  },
  {
    id: 'denim-pocket',
    label: '牛仔腰袢挂拍',
    badge: '穿搭爆款',
    hint: '复古浅蓝牛仔 · 街头自然垂坠',
    words: [
      'CAMERA & SETTING (BENCHMARK ETSY DENIM BELT-LOOP KEYCHAIN SHOT): Close-up natural daylight editorial lifestyle photograph cropping cleanly around the front hip pocket and belt loop of classic unbranded light-wash vintage blue denim jeans.',
      'MOUNTING: Clip the charm’s exact top clasp cleanly onto the denim belt loop so every metal chain, bow, star, bead and caged stone drapes naturally straight down against the textured light-blue cotton denim fabric with crisp natural daylight highlights. Strictly unbranded jeans with ZERO brand leather patches, ZERO text and ZERO body clutter.',
    ].join(' '),
  },
  {
    id: 'linen-sunlight',
    label: '亚麻光影桌拍',
    badge: '杂志氛围',
    hint: '暖米亚麻 · 午后柔和树影光斑',
    words: [
      'CAMERA & SETTING (SUNLIT LINEN & STONE SHADOW-PLAY FLAT-LAY): Elevated editorial overhead-to-slight-angle product photograph of the single bag charm/keychain laid neatly on softly folded pale warm-oatmeal natural linen fabric over a pale matte travertine stone tabletop.',
      'LIGHTING & SHADOW PLAY: Warm golden-afternoon natural window sunlight casts delicate soft diagonal botanical/window shadow patterns across the cloth and stone, making the polished silver/gold chains and translucent crystal stones catch crisp natural highlights. Zero props, zero cards, zero text.',
    ].join(' '),
  },
] as const

export type CharmSceneId = typeof charmScenes[number]['id'] | 'custom'

export const charmLightings = [
  {
    id: 'bright-minimal',
    label: '明亮极简',
    hint: '对标店铺清爽自然光',
    words: 'LIGHTING & COLOR GRADE: Crisp, airy, bright natural diffused daylight with clean neutral-warm white balance, soft gentle contact shadows and true-to-life metallic highlights—clean, fresh and uncluttered like a curated minimalist Etsy jewelry/accessory shop.',
  },
  {
    id: 'warm-window',
    label: '柔和暖窗光',
    hint: '午后轻斜窗影杂志感',
    words: 'LIGHTING & COLOR GRADE: Soft golden-hour / afternoon natural side-window daylight casting delicate soft architectural window shadows across the clean background wall, giving rich authentic specular glints on metal charms and luminous depth in translucent beads and stones.',
  },
] as const

export const charmRatios = ['1:1', '4:5'] as const

export interface CharmSettings {
  scene: CharmSceneId
  customScene?: string
  lighting: typeof charmLightings[number]['id']
  ratio: typeof charmRatios[number]
  notes: string
  count: number
}

export const defaultCharmSettings: CharmSettings = {
  scene: 'bag-black',
  customScene: '',
  lighting: 'bright-minimal',
  ratio: '1:1',
  notes: '',
  count: 1,
}

const cleanText = (input: unknown, length: number): string => typeof input === 'string'
  ? Array.from(input.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).slice(0, length).join('') : ''

function optionOf<T extends { id: string }>(options: readonly T[], id: unknown, fallback: T['id']): T {
  return options.find(option => option.id === id) ?? options.find(option => option.id === fallback)!
}

export function normalizeCharmSettings(value?: unknown): CharmSettings {
  const raw = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const d = defaultCharmSettings
  return {
    scene: raw.scene === 'custom' ? 'custom' : optionOf(charmScenes, raw.scene, 'bag-black').id,
    customScene: cleanText(raw.customScene, 300),
    lighting: optionOf(charmLightings, raw.lighting, d.lighting).id,
    ratio: charmRatios.find(r => r === raw.ratio) ?? d.ratio,
    notes: cleanText(raw.notes, 400),
    count: typeof raw.count === 'number' && Number.isInteger(raw.count) && raw.count >= 1 && raw.count <= 4 ? raw.count : d.count,
  }
}

export function charmMaterials(input: Partial<CharmSettings>) {
  const s = normalizeCharmSettings(input)
  return {
    scene: s.scene === 'custom'
      ? { id: 'custom' as const, label: '自定义背景', badge: '自由填写', hint: '按自定义场景描述拍摄', words: `CAMERA & SETTING (USER-DEFINED PHOTOGRAPHY SCENE): Stage the exact handmade bag charm/keychain naturally in this user-described real-world environment: ${JSON.stringify(s.customScene || 'clean minimalist sunlit studio tabletop')}. Keep the entire charm hardware, clasp, chains, beads and stones 100% intact and clearly visible with coherent shadows, natural scale and zero brand logos or clutter.` }
      : optionOf(charmScenes, s.scene, 'bag-black'),
    lighting: optionOf(charmLightings, s.lighting, defaultCharmSettings.lighting),
  }
}

export function charmTitle(input: Partial<CharmSettings>): string {
  const s = normalizeCharmSettings(input), m = charmMaterials(s)
  const hint = Array.from(s.notes).slice(0, 14).join('')
  return [hint, '挂饰', m.scene.label].filter(Boolean).join(' · ')
}

export function charmPrompt(input: Partial<CharmSettings>, hasDetailReference = false): string {
  const s = normalizeCharmSettings(input), m = charmMaterials(s)
  if (s.scene === 'custom' && !s.customScene?.trim()) throw new Error('选择「自定义背景」后，请填写想拍摄的背景描述')
  return [
    `Create ONE crisp, clean, authentic Etsy e-commerce product photograph (aspect ratio ${s.ratio}) featuring the EXACT handmade bag charm / keychain shown in Image 1, styled in a simple, tasteful, uncluttered setting.`,
    'SUBJECT SOURCE & 100% HARDWARE FIDELITY (HIGHEST PRIORITY): Image 1 is the maker’s real assembled product photo. Recreate the EXACT SAME bag charm/keychain with 100% structural and material accuracy:',
    '- Preserve EVERY single component, clasp/carabiner shape, jump ring, chain count, chain link style, bead sequence/size/color, metal pendant (bow, hollow star, solid star, four-point rhinestone star, beaded/filigree heart, heart padlock, heart key, clover, letter, etc.) and any wire-wrapped/caged natural crystal or opalite stone.',
    '- Preserve the EXACT metal color and finish from Image 1 (cool bright sterling/chrome silver stays true silver; warm brushed brass/gold stays true warm gold—never change metal finish).',
    '- Preserve translucent stone glow, pearl luster, bead translucency and fine wire-cage intersections accurately—NEVER invent extra charms, NEVER drop or merge existing charms, NEVER melt chain links into solid blobs, and NEVER alter stone colors.',
    '- Completely IGNORE and REMOVE Image 1’s casual background (wrinkled fabric, dark scratched desk, stray yellow objects, shadows or clutter).',
    hasDetailReference
      ? 'DETAIL REFERENCE — Image 2 is a secondary close-up angle of the EXACT SAME bag charm/keychain. Use Image 2 only to confirm fine surface engravings, bead material, clasp shape or stone translucency while showing ONE single complete charm in the finished photo.'
      : '',
    m.scene.words,
    m.lighting.words,
    s.notes ? `USER STYLING NOTE (apply visually, never print as text): ${JSON.stringify(s.notes)}.` : '',
    'PHOTOGRAPHY QUALITY & COMMERCIAL CLEANLINESS: Real DSLR / high-end smartphone natural-light product photography with sharp macro focus across the entire charm, realistic brushed/polished metal reflections, authentic translucent crystal luminescence, subtle natural depth of field on background only, comfortable balanced margins (~10%–14% breathing room). Strictly NO text, NO watermarks, NO brand logos on bags, NO collage split-screens, NO busy props, NO artificial neon glow or plastic CGI rendering.',
  ].filter(Boolean).join('\n')
}

export function charmRevisePrompt(input: Partial<CharmSettings>, instruction: string): string {
  const s = normalizeCharmSettings(input), m = charmMaterials(s)
  const edit = cleanText(instruction, 400)
  if (!edit) throw new Error('请写下想修改的细节')
  return [
    'LOCAL REFINEMENT OF AN EXISTING HANDMADE BAG CHARM / KEYCHAIN PRODUCT PHOTOGRAPH (Image 1).',
    'Keep the EXACT handmade charm hardware, metal finish, clasp, chain structure, beads, metal pendants and wire-caged stones from Image 1 intact, along with the clean minimalist Etsy photography aesthetic—change ONLY what the user explicitly requests below.',
    `USER REVISION REQUEST: ${JSON.stringify(edit)}.`,
    `LOCKED SCENE BASELINE (unless the revision request explicitly asks to change it): ${m.scene.label} (${m.scene.words}); ${m.lighting.words}`,
    'STRICT QUALITY RULES: Zero invented or missing charm components, crisp real metallic reflections, luminous translucent crystal/pearl surfaces, zero brand logos, zero watermarks, zero unintended text or collage frames.',
  ].join('\n')
}
