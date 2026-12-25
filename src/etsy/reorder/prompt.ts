import { isCover, layoutLabels, pickCreativeShape, type CreativeCoverShape, type LocalCoverShape, type ReorderOptions } from './layout.ts'

const cleanNotes = (value: unknown): string => typeof value === 'string'
  ? Array.from(value.trim().replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, 240).join('')
  : ''

export const wantsNonSquareShape = (notes?: string): boolean => {
  if (!notes?.trim()) return false
  return /心形|爱心|圆形|圆圈|圆环|花环|扇形|折扇|银杏|云朵|月牙|新月|拱门|丝带|瀑布|星芒|蝴蝶结|花瓣|散铺|随便|随意|自由|随机|创意形状|其他形状|不限形状|\b(?:heart|circle|round|wreath|fan|ginkgo|cloud|crescent|moon|arch|ribbon|starburst|bowtie|scatter|random|creative|any shape|freeform)\b/i.test(notes)
}

/**
 * 贴纸排版选项归一化：
 * - 整齐平铺图默认走网格/错落平铺；
 * - 错综叠放/主图默认输出「标准方形满铺主图（square）」——人物画风保持 100% 原样，内部顺序与层次彻底打乱重排；
 * - 只有当用户显式指定其他形状，或在补充要求中写明其他形状 / 「随便设计」时，才切换为创意异形轮廓；
 * - 1688 促销角标与水印清理由内置提示词静默常驻，无需界面开关。
 */
export function reorderOptions(value?: unknown): ReorderOptions {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<ReorderOptions>
  if (raw.layout !== undefined && (typeof raw.layout !== 'string' || !Object.hasOwn(layoutLabels, raw.layout))) throw new Error('请选择支持的贴纸版式')
  if (raw.source !== undefined && !['sheet', 'stack'].includes(raw.source)) throw new Error('贴纸原图类型不正确')
  if (raw.density !== undefined && !['loose', 'normal', 'dense'].includes(raw.density)) throw new Error('请选择叠放密度')
  if (raw.hero !== undefined && !['keep', 'change', 'none'].includes(raw.hero)) throw new Error('请选择主角的处理方式')
  for (const key of ['count', 'columns', 'heroIndex'] as const) {
    const n = raw[key]
    if (n !== undefined && (!Number.isInteger(n) || n < (key === 'heroIndex' ? 0 : 1) || n > (key === 'columns' ? 16 : 256))) throw new Error('贴纸数量或位置无效')
  }
  if (raw.heroIndex !== undefined && (raw.count === undefined || raw.heroIndex >= raw.count || raw.source !== 'sheet')) throw new Error('请从原始内容图中选择主角')
  const source = raw.source ?? 'sheet'
  const notes = cleanNotes(raw.notes)
  const layout = raw.layout ?? (source === 'stack' ? (wantsNonSquareShape(notes) ? 'auto' : 'square') : 'grid')
  if (source === 'stack' && !isCover(layout)) throw new Error('内容图需要未遮挡的贴纸素材，请先上传平铺图')
  return {
    source,
    layout,
    hero: raw.hero ?? 'change',
    density: raw.density ?? 'normal',
    // 促销角标/水印清理由内置提示词静默常驻，避免额外界面开关干扰。
    removeBadges: true,
    ...(notes ? { notes } : {}),
    ...(raw.count !== undefined ? { count: raw.count } : {}),
    ...(raw.columns ? { columns: raw.columns } : {}),
    ...(raw.heroIndex !== undefined ? { heroIndex: raw.heroIndex } : {}),
  }
}

type ConcreteCover = Exclude<CreativeCoverShape | LocalCoverShape, never>

const creativeOutlines: Record<ConcreteCover, string> = {
  fan: 'GINKGO-LEAF / FOLDING-FAN ARC SPREAD: Dramatically redesign the stickers into a sweeping 115°–130° folding-fan / ginkgo-leaf wedge radiating upward from a neat gathered pivot near the bottom-center (or lower-right) into a wide curved scalloped upper fan arc, leaving generous crisp pure-white negative space along the lower left and lower right corners. Layer the die-cut stickers organically along radiating fan arcs so every outer edge is formed by complete uncut sticker silhouettes—never draw a fan outline or hard-crop stickers.',
  'hand-fan': 'FRESH HAND-HELD GINKGO FAN SPREAD: Dramatically transform the layout into an editorial Etsy hero shot where ONE realistic natural human hand enters from a fresh lower-right or lower-left angle gently pinching ONE crisp, intact standout character sticker (pick a DIFFERENT character than any foreground hero in the source image!), while all the other stickers fan out behind and above it in a bold sweeping ginkgo-leaf / folding-fan arc (about 115°–130° wide) against generous crisp pure-white background. Never copy the source hand angle or circular pile shape.',
  wreath: 'HOLLOW FLORAL-STYLE STICKER WREATH RING: Arrange the overlapping die-cut stickers into a lush, sculptural circular WREATH RING centered on pure white background, leaving BOTH the four outer corners AND a clean circular open white window in the center (about 24%–32% diameter, optionally featuring one crisp intact hero sticker floating cleanly inside the white center with breathing space around it). Form inner and outer ring edges naturally with complete uncut stickers.',
  crescent: 'SWEEPING CRESCENT MOON ARC COLLAGE: Sculpt the overlapping stickers into an unmistakable, graceful C-shaped CRESCENT MOON arc curving thickly along one side of the frame (left or bottom-left sweeping upward and downward) and tapering delicately into two pointed tips, leaving a bold, airy pure-white open moonbay on the opposite side of the canvas. Modern editorial Etsy aesthetic with dramatic asymmetry.',
  cloud: 'PUFFY SCALLOPED CLOUD SILHOUETTE: Cluster the overlapping die-cut stickers into a charming, unmistakable fluffy CLOUD silhouette—wide gently rounded flat bottom and three to four billowing rounded upper cloud puffs—centered on pure white background with crisp white margin all around. Outer puffs formed organically by complete tilted stickers.',
  heart: 'SCULPTURAL HEART SILHOUETTE COLLAGE: Arrange the overlapping die-cut stickers to form a clear, unmistakable, full HEART SHAPE on pure white background. Two balanced rounded upper lobes, a crisp visible white V-notch at the top center, wide upper cheeks tapering smoothly into a single centered bottom point, leaving generous clean white triangles in the bottom-left and bottom-right corners. Outer boundary formed organically by complete stickers—never draw a border line.',
  ribbon: 'DYNAMIC DIAGONAL CASCADE WAVE: Arrange the stickers in an energetic sweeping diagonal S-curve / ribbon cascade flowing from top-left toward bottom-right (or bottom-left to top-right) across the pure white canvas—rich and layered along the flowing central wave with a few playful intact stickers fluttering slightly loose near the edges, leaving crisp clean white breathing zones in the two opposite corners.',
  arch: 'VINTAGE ARCHWAY FRAME COLLAGE: Arrange the overlapping die-cut stickers into an iconic Etsy rounded-top, straight-sided, flat-bottom VINTAGE ARCH silhouette centered on pure white background with wide clean white margins on all sides (especially the rounded upper corners). Scalloped outer contour built entirely from complete uncut sticker edges.',
  starburst: 'RADIAL STARBURST / PETAL EXPLOSION: Build a lively high-impact radial sunburst composition on pure white background—place 1–2 prominent intact hero stickers slightly enlarged near the visual center, and radiate the remaining stickers outward in dynamic staggered petal/ray clusters with varied angles and dramatic airy white notches between rays around the perimeter.',
  bowtie: 'SCULPTURAL BOW / BUTTERFLY-WING SILHOUETTE: Arrange the stickers into an eye-catching symmetrical butterfly-wing / ribbon-bow silhouette—two full, lush rounded left and right wings that cinch inward at the horizontal center waist, where one crisp prominent hero sticker sits cleanly as the centerpiece knot, leaving clean white V-notches above and below the center waist.',
  circle: 'BOLD SCULPTURAL ROUND MEDALLION: Transform the stickers into a lively, tightly crafted circular medallion cluster centered on pure white background with all four outer corners cleanly white and airy, dynamic varied tilt angles (±8° to ±20°) around the scalloped outer rim, and a freshly selected intact foreground hero sticker.',
  scatter: 'EDITORIAL AIRY SCATTER FLAT-LAY: Break up any dense block completely—spread the die-cut stickers gracefully across the pure white canvas in an airy, magazine-style flat-lay with lively varied angles (±10° to ±24°), organic small 2–3 sticker casual edge touches, generous white breathing space, and crystal-clear visibility of every character.',
  square: 'STANDARD FULL-BLEED SQUARE HERO COLLAGE (DEFAULT SQUARE SILHOUETTE): Arrange the overlapping die-cut stickers into a clean, rich, well-balanced SQUARE BLOCK filling all four sides and four corners evenly on pure white background with natural scalloped die-cut outer edges and a neat thin uniform white outer margin (about 3%–5%). Strictly maintain a tidy overall SQUARE outer silhouette (do NOT reshape into a heart, circle, arch, fan or crescent). Completely reshuffle every sticker’s internal quadrant, neighbors, tilt angles (±5° to ±18°), layering depth and focal hero so the square listing image looks freshly redesigned while keeping every character 100% faithful.',
}

const followOutline = [
  'FOLLOW SOURCE COMPOSITION FORMAT WHILE THOROUGHLY RESHUFFLING STICKER ORDER:',
  '- Keep the supplied image’s overall framing type while completely rearranging every surrounding sticker across quadrants and changing front-to-back overlapping order.',
].join('\n')

export function reorderPrompt(value?: Partial<ReorderOptions>, random: () => number = Math.random): string {
  const o = reorderOptions(value)
  const intro = 'Rearrange and dramatically redesign the die-cut vinyl stickers from the supplied product image into ONE crisp, high-resolution, eye-catching Etsy listing hero image on a clean pure-white (#FFFFFF) background. KEEP THE EXACT SAME CHARACTERS AND ARTWORK, BUT DRAMATICALLY TRANSFORM THE OVERALL LAYOUT & COMPOSITION DESIGN.'
  const badgeCleanup = 'CLEANUP (ALWAYS AUTOMATIC): If the source image contains any e-commerce promotional banners, red corner tags, Chinese/English sales badges (e.g. "超值特惠", "满200-20", "镇店之宝"), store logos, price stickers, watermarks, or UI overlays, completely REMOVE them and leave clean pure white or clean stickers underneath. Never add any badges, prices, or watermarks.'

  const fidelity = [
    'STRICT CHARACTER & STICKER FIDELITY (CHARACTERS MUST NOT CHANGE): Preserve 100% of the original character IPs, faces, eyes, expressions, outfits, props, color palettes, printed text, and illustration/photo art style from the supplied stickers. Every sticker must look like a genuine printed matte-vinyl die-cut sticker with a neat uniform thin white border and soft realistic paper contact shadow. NEVER redraw in a different art style, NEVER morph faces, NEVER garble text, and NEVER invent off-theme characters or props that do not belong to this sticker pack.',
  ]

  if (!isCover(o.layout)) {
    return [
      intro,
      o.layout === 'grid'
        ? 'CONTENT SHEET — SHUFFLED NEAT GRID: Place every individual sticker from the source into a completely reshuffled grid (same row/column structure and aspect ratio), moving EVERY sticker to a new row/column with new neighbors so the sheet looks freshly organized.'
        : 'CONTENT SHEET — STAGGERED OFFSET ROWS: Arrange all individual stickers in clean, evenly spaced staggered brick-offset rows (with the final row neatly centered) on pure white background, reshuffling every sticker to a new position.',
      'Keep every single sticker 100% uncropped, non-overlapping, upright, evenly scaled, and separated by crisp consistent white gutters. No drawn grid lines.',
      o.count ? `Preserve all ${o.count} sticker positions cleanly.` : '',
      badgeCleanup,
      o.notes ? `EXTRA LAYOUT NOTE (follow visually, never print as text): ${JSON.stringify(o.notes)}.` : '',
      ...fidelity,
      'Return ONLY the single finished composition—no before/after split, no hands, no mockups, no extra frames or decorative confetti.',
    ].filter(Boolean).join('\n')
  }

  if (o.layout === 'follow') {
    return [
      intro,
      followOutline,
      'VISIBLE REORDERING REQUIREMENT: Every quadrant MUST show different stickers and different neighbors than the source photo, with visibly altered front-to-back overlapping order and natural angle variation (±5° to ±15°).',
      badgeCleanup,
      o.source === 'stack'
        ? 'Draw stickers STRICTLY AND ONLY from the designs already visible in this supplied image.'
        : o.count ? `Draw faithfully from all ${o.count} stickers shown in the supplied sheet.` : '',
      o.notes ? `EXTRA LAYOUT NOTE (follow visually, never print as text): ${JSON.stringify(o.notes)}.` : '',
      ...fidelity,
      'Return ONLY the single finished image—no before/after split, no extra frames or decorative confetti. Only keep a natural human hand if the supplied source image itself shows a hand holding a sticker; otherwise show stickers only with no hands.',
    ].filter(Boolean).join('\n')
  }

  // 当选择「创意随机（auto）」且用户填写了明确的「补充要求」时，以用户要求为最高排版指令，不再强加冲突的随机形状。
  if (o.layout === 'auto' && o.notes) {
    return [
      intro,
      `USER CUSTOM LAYOUT OVERRIDE (PRIMARY COMPOSITION BLUEPRINT — FOLLOW VISUALLY, NEVER PRINT AS TEXT): ${JSON.stringify(o.notes)}.`,
      'DRAMATIC LAYOUT TRANSFORMATION: Completely break away from the source image’s original boring arrangement and build a bold, designer-grade Etsy sticker collage strictly matching the user’s custom layout directive above. Thoroughly reshuffle character placement across all quadrants, vary natural sticker tilts (±6° to ±20°), add crisp die-cut paper layering shadows, and feature fresh intact focal characters prominently.',
      badgeCleanup,
      o.source === 'stack'
        ? 'Draw stickers faithfully ONLY from the visible designs in the supplied sticker pack—never invent off-pack characters.'
        : o.count ? `Draw faithfully from all ${o.count} stickers shown in the supplied sheet.` : '',
      ...fidelity,
      'Return ONLY the single finished composition—no before/after split, no extra frames or decorative confetti. Include a natural human hand ONLY if requested in the custom layout note above.',
    ].filter(Boolean).join('\n')
  }

  const chosen: ConcreteCover = o.layout === 'auto' ? pickCreativeShape({ random }) : o.layout
  const allowHand = chosen === 'hand-fan'

  const heroDirective = o.heroIndex !== undefined
    ? `CENTERPIECE HERO STICKER: Feature source sticker #${o.heroIndex + 1} (counted left-to-right, top-to-bottom) as the single enlarged foreground centerpiece (about 28%–35% of canvas width), floating slightly above the background pile with a crisp white die-cut border and soft realistic drop shadow.`
    : o.hero === 'none'
      ? 'UNIFORM DISTRIBUTION (NO OVERSIZED HERO): Do NOT enlarge one single foreground sticker—keep all stickers at cohesive balanced sizes layered naturally across the whole creative silhouette.'
      : o.hero === 'keep'
        ? 'CENTERPIECE HERO STICKER: Keep the source image’s main intact foreground hero sticker as a crisp focal centerpiece while COMPLETELY rebuilding all surrounding stickers into the bold new silhouette.'
        : 'FRESH FOCAL HERO STICKER: Pick 1–2 DIFFERENT, fully intact and charming standout character stickers from the supplied pack (NOT the same old center/hand-held sticker from the source image!) to take the starring foreground spot (slightly larger, crisp white die-cut edge, soft lifted paper shadow). Move the source image’s original hero sticker into a secondary spot elsewhere in the layout.'

  const densityDirective = o.density === 'dense'
    ? 'DENSITY: Tightly packed rich overlapping layers filling the target silhouette with almost no interior white gaps, while keeping key faces clear.'
    : o.density === 'loose'
      ? 'DENSITY: Light, airy overlap mostly near edges so individual sticker shapes breathe clearly with clean white separation.'
      : 'DENSITY: Lush, editorial Etsy sticker layering—full of depth and tactile energy while keeping visible character faces sharp, unobstructed, and immediately recognizable.'

  const handDirective = allowHand
    ? 'Return ONLY the single finished composition—no before/after split, no extra frames or decorative confetti. Show ONE clean natural human hand gently pinching a fresh standout sticker as specified in the target layout.'
    : 'Return ONLY the single finished composition—no before/after split, NO hands (even if the source image had a hand, REMOVE the hand completely so the sculptural sticker layout shines cleanly on pure white), no mockups, no extra frames or decorative confetti.'

  return [
    intro,
    `TARGET CREATIVE LAYOUT & SILHOUETTE: ${creativeOutlines[chosen]}`,
    'DRAMATIC VISUAL REDESIGN (HIGH VARIATION): Break completely away from the source image’s original silhouette and layout. Relocate characters boldly across all quadrants (top↔bottom, left↔right), swap neighbors, alter front-to-back overlapping depth, vary playful organic sticker angles (±6° to ±22°), and make the overall shape look unmistakably fresh, artistic, and redesigned at first glance—NEVER paste the source pile into a flat mask or leave clusters in their original positions.',
    heroDirective,
    densityDirective,
    badgeCleanup,
    o.source === 'stack'
      ? 'Draw stickers faithfully ONLY from the visible designs in the supplied sticker pack so the finished image looks like a genuine freshly styled photo of the exact same sticker set (no off-theme invented fillers).'
      : o.count
        ? `Draw faithfully from all ${o.count} stickers shown in the supplied sheet.`
        : '',
    o.notes ? `EXTRA LAYOUT NOTE (follow visually, never print as text): ${JSON.stringify(o.notes)}.` : '',
    ...fidelity,
    handDirective,
  ].filter(Boolean).join('\n')
}
