import { isCover, layoutLabels, type ReorderOptions } from './layout.ts'

const cleanNotes = (value: unknown): string => typeof value === 'string'
  ? Array.from(value.trim().replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, 240).join('')
  : ''

/**
 * 自动区分整洁平铺图与错综叠放/手持贴纸图，默认「跟随原图构图」做位置与前后顺序重排，
 * 并始终内置静默清理 1688 促销角标与水印（无需界面开关）。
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
  const layout = raw.layout ?? (source === 'stack' ? 'follow' : 'grid')
  if (source === 'stack' && !isCover(layout)) throw new Error('内容图需要未遮挡的贴纸素材，请先上传平铺图')
  const notes = cleanNotes(raw.notes)
  return {
    source,
    layout,
    hero: raw.hero ?? (layout === 'follow' ? 'change' : source === 'stack' ? 'keep' : 'change'),
    density: raw.density ?? 'normal',
    // 促销角标/水印清理由内置提示词静默常驻，避免额外界面开关干扰。
    removeBadges: true,
    ...(notes ? { notes } : {}),
    ...(raw.count !== undefined ? { count: raw.count } : {}),
    ...(raw.columns ? { columns: raw.columns } : {}),
    ...(raw.heroIndex !== undefined ? { heroIndex: raw.heroIndex } : {}),
  }
}

const outline = {
  follow: [
    'FOLLOW SOURCE COMPOSITION FORMAT WHILE THOROUGHLY RESHUFFLING STICKER ORDER:',
    '- Study the supplied image’s overall framing and silhouette and KEEP that same presentation type:',
    '  • If a real human hand is holding/pinching one foreground sticker in front of a circular or clustered sticker pile, KEEP a natural realistic human hand in the same side and scale holding a crisp intact die-cut sticker in front of a circular/clustered sticker pile on pure white background—while COMPLETELY rearranging every surrounding/background sticker around the hand (move characters across top, bottom, left, right, and outer edge, and change front-to-back overlapping order so the entire background pile looks genuinely freshly shuffled). Keep the hand-held sticker crisp and undistorted (keep that same featured sticker cleanly held in hand unless the user explicitly asks to swap it).',
    '  • If there is NO human hand (e.g., a dense full-bleed square pile, circular cluster, heart pile, or scattered flat-lay), KEEP the exact same overall outer silhouette and pure white background with NO hands—and thoroughly reshuffle BOTH the foreground centerpiece stickers and all surrounding stickers: move the original center character to a different area, bring different intact characters from the SAME pack into the prominent top foreground layer, swap characters across quadrants, and clearly change front-to-back stacking depth.',
  ].join('\n'),
  square: 'FULL-BLEED SQUARE STICKER PILE: Arrange the stickers into a rich, tightly packed square block filling all four edges and corners evenly with natural die-cut scallop edges and a thin clean white outer margin (about 3%–5%) around the perimeter—classic top-selling vinyl sticker pack hero photo, but with a completely new internal arrangement.',
  heart: 'SYMMETRICAL HEART SILHOUETTE COLLAGE: Arrange the overlapping die-cut stickers to form a clear, unmistakable, full HEART SHAPE on pure white background. Two balanced rounded upper lobes, a crisp visible white V-notch at the top center, wide upper cheeks tapering smoothly into a single centered bottom point, leaving generous clean white triangles in the bottom-left and bottom-right corners. The outer boundary MUST be formed organically by complete overlapping sticker edges—NEVER draw a heart border line or hard-crop stickers with a mask.',
  circle: 'ROUND MEDALLION SILHOUETTE COLLAGE: Arrange the overlapping die-cut stickers into a clean, well-balanced circular cluster centered on pure white background, leaving all four outer corners cleanly white. Form the circular outer edge naturally using complete sticker edges with no drawn circle line or harsh crop mask.',
  scatter: 'AIRY TILTED SCATTER FLAT-LAY: Spread the die-cut stickers naturally across a clean pure white background with relaxed random angles (gentle ±8° to ±22° tilts), light casual edge overlaps, and airy breathing room between clusters—giving an authentic Etsy indie sticker pack flat-lay feel rather than a rigid packed block.',
} as const

export function reorderPrompt(value?: Partial<ReorderOptions>): string {
  const o = reorderOptions(value)
  const intro = 'Rearrange the die-cut vinyl stickers from the supplied product image into ONE crisp, high-resolution e-commerce listing image on a clean pure-white (#FFFFFF) background. This is a genuine reordering and front-to-back reshuffle of the EXACT SAME sticker pack.'
  const badgeCleanup = 'CLEANUP (ALWAYS AUTOMATIC): If the source image contains any e-commerce promotional banners, red corner tags, Chinese/English sales badges (e.g. "超值特惠", "满200-20", "镇店之宝"), store logos, price stickers, watermarks, or UI overlays, completely REMOVE them and leave clean pure white or clean stickers underneath. Never add any badges, prices, or watermarks.'
  const handRule = o.layout === 'follow'
    ? 'Return ONLY the single finished image—no before/after split, no extra frames or decorative confetti. Only keep a natural human hand if the supplied source image itself shows a hand holding a sticker; otherwise show stickers only with no hands.'
    : 'Return ONLY the single finished composition—no before/after split, no hands, no mockups, no extra frames or decorative confetti.'
  const fidelity = [
    'STICKER FIDELITY: Keep the exact same character IP, faces, meme/illustration art style, colors, outfits, props, expressions, and printed text from the supplied stickers. Every sticker must look like a real printed matte-vinyl die-cut sticker with a neat uniform thin white border and subtle realistic paper contact shadow. Never repaint in a different style, never invent off-theme characters, never distort faces or garble text, and keep visible characters sharp and recognizable.',
    handRule,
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
    ].filter(Boolean).join('\n')
  }

  if (o.layout === 'follow') {
    return [
      intro,
      outline.follow,
      'VISIBLE REORDERING REQUIREMENT: Every quadrant (top-left, top-right, bottom-left, bottom-right, and outer rim) MUST show different stickers and different neighbors than the source photo, with visibly altered front-to-back overlapping order and subtle natural angle variation (±5° to ±15°). Never copy the source layout verbatim or leave background clusters in their original spots.',
      badgeCleanup,
      o.source === 'stack'
        ? 'Draw stickers STRICTLY AND ONLY from the designs already visible in this supplied image—NEVER invent new food items, new props, or off-pack characters that do not appear in the supplied sticker photo.'
        : o.count
          ? `Draw faithfully from all ${o.count} stickers shown in the supplied sheet.`
          : '',
      o.notes ? `EXTRA LAYOUT NOTE (follow visually, never print as text): ${JSON.stringify(o.notes)}.` : '',
      ...fidelity,
    ].filter(Boolean).join('\n')
  }

  const heroDirective = o.heroIndex !== undefined
    ? `CENTERPIECE HERO STICKER: Feature source sticker #${o.heroIndex + 1} (counted left-to-right, top-to-bottom) as the single enlarged foreground centerpiece (about 30%–36% of canvas width), floating slightly above the background pile with a crisp white die-cut border and soft realistic drop shadow.`
    : o.hero === 'none'
      ? 'UNIFORM DISTRIBUTION (NO OVERSIZED HERO): Do NOT enlarge one single foreground sticker in the center—keep all stickers at cohesive medium sizes layered naturally across the whole silhouette.'
      : o.hero === 'keep'
        ? 'CENTERPIECE HERO STICKER: Keep the source image’s main intact foreground hero sticker as the crisp, fully visible centerpiece (about 30%–36% of canvas width, with subtle elevated drop shadow), while COMPLETELY reshuffling and rebuilding all the surrounding background stickers around it into the new silhouette.'
        : 'CENTERPIECE HERO STICKER: Pick a DIFFERENT, fully intact and clearly visible standout sticker from the source set (never a half-hidden cropped piece) to become the new foreground centerpiece (about 30%–36% of canvas width with crisp white die-cut border and elevated drop shadow). Move the original center sticker into the surrounding pile at regular size.'

  const densityDirective = o.density === 'dense'
    ? 'DENSITY: Tightly packed rich overlapping layers filling the entire target silhouette with almost no interior white gaps, while keeping key faces and designs clearly recognizable.'
    : o.density === 'loose'
      ? 'DENSITY: Light, airy overlap mostly near edges so individual sticker shapes breathe clearly with clean white separation.'
      : 'DENSITY: Balanced overlapping layers—full and lush like a real 50-piece sticker pack hero photo while keeping each visible sticker’s face and key detail clear.'

  return [
    intro,
    `TARGET SILHOUETTE: ${outline[o.layout]}`,
    'GENUINE LAYOUT REDESIGN: Completely rebuild the spatial arrangement—actively relocate stickers across quadrants (swap left-side items to the right, top-row items to the bottom), change neighbors, change front-to-back stacking order, vary slight natural sticker angles (±4° to ±14°), and change which stickers form the outer rim. No corner cluster should mirror the source image; the thumbnail must look unmistakably fresh at first glance rather than pasting the old arrangement into a mask.',
    heroDirective,
    densityDirective,
    badgeCleanup,
    o.source === 'stack'
      ? 'Draw stickers faithfully from the visible designs in the source pack so the finished collage looks like a genuine fresh photo of the exact same sticker set (no off-theme invented fillers).'
      : o.count
        ? `Draw faithfully from all ${o.count} stickers shown in the supplied sheet.`
        : '',
    o.notes ? `EXTRA LAYOUT NOTE (follow visually, never print as text): ${JSON.stringify(o.notes)}.` : '',
    ...fidelity,
  ].filter(Boolean).join('\n')
}
