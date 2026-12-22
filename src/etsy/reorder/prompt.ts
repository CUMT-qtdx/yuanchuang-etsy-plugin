import { isCover, layoutLabels, type ReorderOptions } from './layout.ts'

const cleanNotes = (value: unknown): string => typeof value === 'string'
  ? Array.from(value.trim().replace(/[\u0000-\u001f\u007f]/g, ' ')).slice(0, 240).join('')
  : ''

/** 旧版合图请求没有排版字段，继续用原图行列。新版按 1688 贴纸主图/内容图实际工作流收敛参数。 */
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
  const layout = raw.layout ?? (source === 'stack' ? 'heart' : 'grid')
  if (source === 'stack' && !isCover(layout)) throw new Error('内容图需要未遮挡的贴纸素材，请先上传平铺图')
  const notes = cleanNotes(raw.notes)
  const removeBadges = raw.removeBadges !== false
  return {
    source,
    layout,
    hero: raw.hero ?? (source === 'stack' ? 'keep' : 'change'),
    density: raw.density ?? 'normal',
    removeBadges,
    ...(notes ? { notes } : {}),
    ...(raw.count !== undefined ? { count: raw.count } : {}),
    ...(raw.columns ? { columns: raw.columns } : {}),
    ...(raw.heroIndex !== undefined ? { heroIndex: raw.heroIndex } : {}),
  }
}

const outline = {
  square: 'FULL-BLEED SQUARE STICKER PILE: Arrange the stickers into a rich, tightly packed square block filling all four edges and corners evenly with natural die-cut scallop edges and a thin clean white outer margin (about 3%–5%) around the perimeter—classic top-selling vinyl sticker pack hero photo, but with a completely new internal arrangement.',
  heart: 'SYMMETRICAL HEART SILHOUETTE COLLAGE: Arrange the overlapping die-cut stickers to form a clear, unmistakable, full HEART SHAPE on pure white background. Two balanced rounded upper lobes, a crisp visible white V-notch at the top center, wide upper cheeks tapering smoothly into a single centered bottom point, leaving generous clean white triangles in the bottom-left and bottom-right corners. The outer boundary MUST be formed organically by complete overlapping sticker edges—NEVER draw a heart border line or hard-crop stickers with a mask.',
  circle: 'ROUND MEDALLION SILHOUETTE COLLAGE: Arrange the overlapping die-cut stickers into a clean, well-balanced circular cluster centered on pure white background, leaving all four outer corners cleanly white. Form the circular outer edge naturally using complete sticker edges with no drawn circle line or harsh crop mask.',
  scatter: 'AIRY TILTED SCATTER FLAT-LAY: Spread the die-cut stickers naturally across a clean pure white background with relaxed random angles (gentle ±8° to ±22° tilts), light casual edge overlaps, and airy breathing room between clusters—giving an authentic Etsy indie sticker pack flat-lay feel rather than a rigid packed block.',
}

export function reorderPrompt(value?: Partial<ReorderOptions>): string {
  const o = reorderOptions(value)
  const intro = 'Rearrange the die-cut vinyl stickers from the supplied product image into ONE crisp, straight-on, high-resolution e-commerce listing image on a clean pure-white (#FFFFFF) background. This is a complete layout redesign of the SAME sticker pack.'
  const badgeCleanup = o.removeBadges !== false
    ? 'CLEANUP (MANDATORY): Completely REMOVE all existing e-commerce promotional banners, red corner tags, Chinese/English sales badges (e.g. "超值特惠", "满200-20", "镇店之宝"), store logos, price stickers, watermarks, or UI overlays from the source image. Do not leave any red corner patches or promotional text anywhere.'
    : 'Do not add any new promotional badges, store banners, prices, or watermarks.'
  const fidelity = [
    'STICKER FIDELITY: Keep the exact same character IP, illustration art style, line weight, color palette, expressions, outfits, props, and printed text from the source stickers. Every sticker must look like a real printed matte-vinyl die-cut sticker with a neat uniform thin white border and subtle realistic paper contact shadow. Never repaint in a different art style, never invent unrelated characters, never distort faces or garble English lettering, and keep text stickers upright and readable.',
    'Return ONLY the single finished composition—no before/after split, no hands, no mockups, no extra frames or decorative confetti.',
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
