import type { PhotographySettings } from './photography-options.ts'
import type { FeltScene } from './types.ts'

export const PHOTOGRAPHY_CONTRACT_VERSION = '1.1' as const
export interface CompositionTarget { version: '1.1'; heightRatio: number; top: number; bottom: number; tolerance: number }

export type RichSceneTheme = 'christmas' | 'halloween' | 'autumn' | 'woodland' | 'study' | 'lifestyle'

// 真实光学融合规范（全平台默认去太阳光）：强制采用阴天/北向室内中性漫射自然光，杜绝刺眼斜阳、暖黄滤镜与发光金边，还原成熟手工工作室静物实拍。
const PHOTOREALISTIC_INTEGRATION = 'PHOTOREALISTIC INTEGRATION (COOL-NEUTRAL OVERCAST INDOOR DAYLIGHT — ZERO DIRECT SUNLIGHT): Re-light the entire product under soft, even, cool-neutral overcast / north-facing indoor daylight (around 5200K–5600K) matching real Australian/European craft-studio photography—never keep flat mismatched lighting from the source photo, and STRICTLY AVOID direct sunbeams, yellow-orange sunlight streaks, golden-hour warm tint, or glowing backlit rim-light halos on wool edges. Keep contrast gentle and matte so natural wool fiber grain and subtle tonal transitions stay crisp and grounded. Anchor every resting base with soft, low-contrast ambient-occlusion contact shadows aligned to the diffused indoor light, true eye-level-to-slight-10-degree tabletop perspective, and realistic physical scale. Capture as one unpretentious real photograph on a 50mm–85mm prime lens with smooth natural shallow depth of field (entire felt piece razor-sharp, background quietly melting into calm bokeh with authentic subtle camera grain).'

// 数值框约束整组商品在最终画幅中的高度，阴影和背景道具不计入。
// 悬挂与俯拍平铺改为居中留白，避免强压底边裁断顶部挂绳或破坏平铺平衡。
export function compositionTarget(settings: PhotographySettings): CompositionTarget | undefined {
  if (settings.framing_policy !== 'override_reference') return undefined
  const heightRatio = Math.max(0.35, Math.min(0.9, settings.subject_height_ratio))
  const centered = settings.photography_preset === 'hanging-display' || settings.photography_preset === 'flat-lay'
  if (centered) {
    const top = Number(((1 - heightRatio) / 2).toFixed(4))
    return { version: PHOTOGRAPHY_CONTRACT_VERSION, heightRatio, top, bottom: Number((top + heightRatio).toFixed(4)), tolerance: 0.04 }
  }
  return { version: PHOTOGRAPHY_CONTRACT_VERSION, heightRatio, bottom: 0.92, top: Number((0.92-heightRatio).toFixed(4)), tolerance: 0.04 }
}

export function targetCompositionBlock(settings: PhotographySettings): string {
  const frame = settings.aspect_ratio === 'auto' ? 'Use the requested output aspect ratio.' : `Output aspect ratio: ${settings.aspect_ratio}.`
  const target = compositionTarget(settings)
  if (!target) return `${frame} Keep the original overall framing and visible product size. Keep the entire visible product or group intact.`
  const pct = (n: number) => Math.round(n * 100)
  const layoutNote = settings.photography_preset === 'hanging-display'
    ? ' Keep all hanging cords and top loops visible inside the frame with comfortable top clearance; do not force a tabletop base.'
    : settings.photography_preset === 'flat-lay'
      ? ' Maintain balanced overhead top-down spacing around every piece and its resting hanging loop; never crop any ornament at the canvas borders and do not tilt into a tabletop standing view.'
      : ''
  return `${frame} CAMERA FRAMING TARGET: the full visible product group must span ${pct(target.heightRatio)}% of the final output height (approximately ±${pct(target.tolerance)} percentage points). Its top is at ${pct(target.top)}% and bottom at ${pct(target.bottom)}% of the output image height, measured from the top of the canvas. This includes the combined highest and lowest visible product parts across all objects, but excludes shadows and background props. The original-reference occupancy is not locked. Reframe the camera and surrounding scene to these target boundaries while keeping the product's internal proportions and arrangement. A small subject needs visibly more real environment above and around it; do not fill the frame with the original close-up. Do not shrink only one part, crop the product, or draw labels, ruler lines or frames in the final photograph.${layoutNote}`
}

// 只提取背景的宽泛主题，不把商品名字或读图中的部件猜测发送到设计简报。
export function photographyTheme(description: string, scene: FeltScene = 'minimal'): FeltScene {
  if (scene === 'christmas' || scene === 'autumn' || scene === 'study') return scene
  if (/圣诞|雪人|麋鹿|驯鹿|圣诞树|姜饼|冬日|雪花|\b(?:christmas|xmas|holiday|snowman|reindeer|santa|winter|festive)\b/i.test(description)) return 'christmas'
  if (/秋季|秋天|感恩节|枫叶|橡果|南瓜|丰收|万圣|\b(?:autumn|fall|thanksgiving|harvest|maple|acorn|pumpkin|halloween)\b/i.test(description)) return 'autumn'
  if (/书房|阅读|书本|图书馆|\b(?:study|reading|library|bookshelf)\b/i.test(description)) return 'study'
  return 'lifestyle'
}

// 更细粒度识别实景主题，用于给「主题生活场景」生成更贴合商品气质的真实拍摄环境。
export function resolveRichSceneTheme(description: string, scene: FeltScene = 'minimal'): RichSceneTheme {
  if (/万圣|女巫|巫师帽|幽灵|蝙蝠|南瓜灯|\b(?:halloween|witch|ghost|bat|jack-o-lantern)\b/i.test(description)) return 'halloween'
  if (scene === 'christmas' || /圣诞|雪人|麋鹿|驯鹿|圣诞树|姜饼|冬日|雪花|\b(?:christmas|xmas|holiday|snowman|reindeer|santa|winter|festive)\b/i.test(description)) return 'christmas'
  if (scene === 'autumn' || /秋季|秋天|感恩节|枫叶|橡果|南瓜|丰收|\b(?:autumn|fall|thanksgiving|harvest|maple|acorn|pumpkin)\b/i.test(description)) return 'autumn'
  if (/森林|森系|蘑菇|精灵|花仙|花园|春天|春季|复活节|草地|林间|苔藓|田园|\b(?:woodland|forest|mushroom|fairy|garden|spring|easter|floral|botanical|moss|meadow|gnome)\b/i.test(description)) return 'woodland'
  if (scene === 'study' || /书房|阅读|书本|图书馆|\b(?:study|reading|library|bookshelf)\b/i.test(description)) return 'study'
  return 'lifestyle'
}

export function photographicEnvironment(
  settings: PhotographySettings,
  scene: FeltScene,
  options?: { ornament?: boolean; themeText?: string },
): string {
  if (settings.photography_preset === 'preserve-original') {
    return 'Preserve the source photographic background, supporting surface and lighting. Only the separately selected framing target may change the camera distance and surrounding space. Keep the product itself unchanged except for the requested material or explicit user edits.'
  }
  const ornament = !!options?.ornament
  const richTheme = resolveRichSceneTheme(options?.themeText ?? '', settings.scene_theme ?? scene)
  const scopes = 'Replace the source photographic environment. The original photo supplies the PRODUCT DESIGN ONLY, not the background, tabletop, room, light or camera distance. Rebuild a visibly different, physically believable real-world environment matching this selected setting. Preserve the actual product geometry, patterns, colours and all existing parts; environment decoration remains separate from the product.'
  const ornamentSurfaceNote = ornament && settings.photography_preset !== 'hanging-display' && settings.photography_preset !== 'flat-lay'
    ? ' Because this is a hanging ornament photographed in a tabletop or room scene, either suspend it naturally by its top cord from a real visible branch/hook/stand above, OR let it rest naturally on the surface with its hanging loop softly draped behind or beside it—never draw a taut rope pulling upward from empty space while the ornament simultaneously stands on a tabletop.'
    : ''

  const seasonalScenes: Record<RichSceneTheme, string> = {
    christmas: 'SCENE: a restrained, mature Christmas home tabletop photograph on weathered matte solid wood under calm overcast winter window daylight (zero harsh orange sunbeams), with understated fresh evergreen spruce sprigs and very soft distant out-of-focus neutral room lights well behind the product in shallow depth of field. Keep colours rich and slightly muted rather than garish candy holiday tones; all festive props remain cleanly separate from the product and never attach to it.',
    halloween: 'SCENE: a quiet, atmospheric autumn-evening wooden shelf under soft diffused twilight indoor light (no harsh neon or heavy yellow glare). Include restrained, softly blurred seasonal background accents (miniature muted pumpkins, dried twigs, raw dark linen) well behind the product; keep all props separate from the product.',
    autumn: 'SCENE: a calm overcast autumn home display on weathered matte oak wood or unbleached oatmeal linen, with softly blurred muted dried autumn foliage and quiet neutral interior depth behind the product (zero yellow sunlight beams). Keep all seasonal accents separate from the product.',
    woodland: 'SCENE: a grounded, natural woodland/cottage-core tabletop setup using a matte weathered raw wood slice or quiet stone surface under soft overcast diffused daylight (zero artificial sunbeams or CGI glow), with softly out-of-focus muted green moss and understated botanical ferns in the distant background. All natural accents stay separate from the product.',
    study: 'SCENE: a quiet matte dark-oak study desk photographed under soft neutral overcast window daylight, with softly out-of-focus muted book spines and understated calm interior walls in the distant background rather than clutter. All surrounding objects stay distinct from the product.',
    lifestyle: 'SCENE: a calm, minimalist artisan-studio tabletop display photographed under even overcast indoor daylight on weathered natural wood or raw matte stone, with quiet out-of-focus neutral interior depth and zero clutter, zero yellow sunbeams and zero unrelated holiday props.',
  }

  const scenes = {
    'natural-tabletop': 'SCENE (BENCHMARK ARTISAN MATTE WOOD TABLETOP — NO SUNBEAMS): An understated, gallery-grade handmade studio photograph on a weathered matte natural solid-wood table (aged oak, pine, or rustic walnut planks with authentic fine scratches and dry organic grain, zero glossy varnish). Behind the table, show a calm, uncluttered, softly out-of-focus neutral pale-grey or muted greige interior wall with subtle room depth. Illuminate strictly with soft, even overcast/north-facing diffused indoor daylight (5200K–5600K)—ZERO direct sunlight streaks, ZERO warm yellow cast, ZERO golden rim light. No living-room clutter or seasonal decorations. If the source is also a wood-table scene, create a visibly fresh wood grain tone and calm neutral lighting rather than copying its background.',
    'whitewashed-wood': 'SCENE (BENCHMARK LANSTUDIO WHITEWASHED WOOD + MUTED SAGE WALL & LINEN CURTAIN): An airy, refined, mature studio tabletop photograph matching curated Australian/Nordic handmade galleries. Place the figurine cleanly on a distressed whitewashed / pale off-white painted wooden plank tabletop showing delicate peeling paint grain and subtle horizontal plank seams. Behind the tabletop in soft creamy shallow depth of field, show a calm matte muted sage-grey / pale celadon plaster wall with a softly draped unbleached oatmeal-beige linen curtain framing ONLY one far side edge. Strictly even overcast north-facing diffused indoor daylight (cool-neutral 5400K), gentle soft gray contact shadows, ZERO direct sunbeams, ZERO warm yellow glow and ZERO extra tabletop props.',
    'soft-grey-felt': 'SCENE (BENCHMARK MINIMALIST PALE COOL-GREY WOOL-FELT SEAMLESS BACKDROP): A pure, calm, studio-macro tabletop photograph placing the figurine on a seamless pale cool-grey / light heather-grey matte wool-felt / fine textured cloth sweep that curves smoothly up into an out-of-focus soft grey background. Illuminate with completely even, flat-soft overcast diffused daylight (5400K neutral-cool) casting only a gentle, low-contrast soft gray contact shadow right under the paws/base. Zero props, zero wood, zero sunlight glare—maximizing tactile clarity of every raw wool fiber and realistic fur blending.',
    'home-lifestyle': 'SCENE (BENCHMARK CALM WINDOW-SIDE REAL HOME INTERIOR — OVERCAST LIGHT): A quiet, authentic lived-in home tabletop photograph on a matte weathered dark-walnut or natural oak wooden table near a white-framed window. In the softly blurred distant background, show calm overcast outdoor foliage greenery through the window or an understated wooden bookcase/linen drapery in natural shallow depth of field. Strictly cool-neutral overcast indoor daylight—ZERO harsh sunbeams, ZERO orange sunset glow, ZERO busy clutter.',
    'seasonal-lifestyle': seasonalScenes[richTheme],
    'hanging-display': 'SCENE: a natural hanging product-photography display. Suspend the ornament(s) naturally by their top jute twine loop or thin cotton hanging cord from real evergreen spruce/pine tree branches, a taut horizontal rustic twine line, or a warm wooden mantel hook. Every hanging cord must connect physically to the ornament top cap/eyelet and hang taut under real gravity, with comfortable clearance above the top loop so nothing is cropped and no conflicting tabletop directly beneath the dangling bottom. Show calm, softly blurred indoor background depth under soft diffused natural daylight (zero garish glare); background decor stays separate and never attaches to the product.',
    'flat-lay': 'SCENE: a crisp 90-degree top-down overhead flat-lay product photograph. Arrange the ornament(s) neatly on a weathered matte wooden board, unbleached natural linen cloth, or clean matte pale-grey backdrop. Keep every single ornament and its complete attached hanging loop fully inside the frame with comfortable outer margins—never crop or cut off any piece at the image edges, and never omit the top loop on any piece. Let each ornament\'s top twine loop or hanging string curve and rest naturally above or beside it on the surface. Restrained natural corner accents (evergreen pine sprigs, pine cones, dried botanicals) may frame the outer edges without overlapping or obscuring any product. Use even cool-neutral diffused overhead daylight with soft close contact shadows directly beneath each piece.',
    'white-studio': 'SCENE: a pure white seamless studio cyclorama with a white matte supporting surface and a soft neutral grounded contact shadow directly under the base. The background and support must read as clean white photographic studio space with even diffused softbox lighting around the wool edges (zero harsh glare or yellow cast); remove source furniture, wood grain, window shapes and room textures.',
    'woodland-moss': 'SCENE: an authentic, restrained woodland / cottage-core tabletop product photograph under calm overcast diffused daylight (zero yellow sunbeams or CGI fantasy glow). Place the needle-felted product naturally on a weathered rustic raw wood slice or mossy forest log surrounded by real muted-green forest moss and tiny natural woodland textures (keep moss and leaves gently around the base, never attached to the product), with softly out-of-focus muted botanical fern foliage behind it.',
    'hand-held': 'SCENE: an authentic Etsy maker close-up scale photograph showing one clean natural adult hand gently cradling or holding the needle-felted product in the palm or fingertips near a north-facing window under soft cool-neutral overcast daylight (zero warm yellow glare), with a calm out-of-focus pale neutral interior behind it. Show ONLY the hand and wrist (never a face or torso), highlighting realistic miniature size and tactile raw wool fibers.',
    custom: `SCENE requested by the user: ${settings.custom_background?.trim() || ''}. Interpret this request into a concrete, physically believable real-world photography set with real tactile surfaces, authentic spatial depth, natural background props scaled realistically and placed in the midground/background (never pasted flat behind the subject), and lighting whose direction, softness and colour temperature naturally match the requested mood (defaulting to soft neutral overcast daylight without harsh sunbeams unless sunlit mood is explicitly requested).${ornament ? ' Because this is a hanging ornament, suspend it naturally from a believable scene element (such as a pine branch, wooden hook or twine line) when the requested scene suits hanging, or rest it cleanly on a matching surface with the cord naturally draped—never dangle from invisible empty space onto a tabletop.' : ''} Do not retain the source background or source flat studio lighting. Do not infer or add new parts onto the product itself.`,
  }

  const closing = settings.photography_preset === 'hanging-display'
    ? 'Keep true product colours, real gravity-guided hanging physics, soft ambient edge light matching the scene, and crisp wool/embroidery detail across the entire subject while the distant background softens into natural photographic bokeh.'
    : settings.photography_preset === 'flat-lay'
      ? 'Keep true product colours, even diffused overhead illumination, soft close contact shadows directly beneath every piece and sharp wool/embroidery detail across the entire flat-lay.'
      : PHOTOREALISTIC_INTEGRATION

  return `${scopes}\n${scenes[settings.photography_preset]}${ornamentSurfaceNote}\n${closing}`
}
