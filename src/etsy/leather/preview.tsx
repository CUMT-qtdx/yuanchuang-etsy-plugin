/**
 * 皮革雕刻素胚结构实时可视化示意（纯 SVG）：
 * 直观区分单件行李牌、护照夹，以及四款固定批发十字纹礼盒结构（款 A/B/C/D）与疯马皮经典款，
 * 同步联动所选皮色、刻痕色调（同色微凹 vs 深色烧灼）与多色平铺排布。
 */
import type { LeatherSettings } from './options.ts'
import { leatherBlankStyles, leatherColors, leatherMaterials } from './options.ts'

const SCENE_BG: Record<LeatherSettings['scene'], { a: string; b: string }> = {
  rustic_wood: { a: '#7a5639', b: '#573a24' },
  warm_stone: { a: '#f1e9dc', b: '#e3d8c6' },
  oak_giftbox: { a: '#dfcaa9', b: '#cba97e' },
  suitcase: { a: '#95532c', b: '#6f3a1c' },
  clean_studio: { a: '#fbfaf6', b: '#eee8dd' },
  airport_coffee: { a: '#c7a480', b: '#8e6b4d' },
  hand_hold: { a: '#dcd4c8', b: '#beb3a4' },
  flat_map: { a: '#ebe1cc', b: '#d2c2a3' },
  custom: { a: '#e6dfd4', b: '#cfc5b5' },
}

function hexColor(id: LeatherSettings['color'], isSaffiano: boolean): string {
  const found = leatherColors.find(c => c.id === id)
  if (found?.swatch) return found.swatch
  return isSaffiano ? '#62C2C5' : '#9B5731'
}

function engraveInk(s: LeatherSettings, isSaffiano: boolean): { stroke: string; opacity: number; glow?: string } {
  if (s.engraveTone === 'gold_foil') return { stroke: '#e8c468', opacity: 0.96, glow: 'rgba(218, 165, 32, 0.35)' }
  if (s.engraveTone === 'silver_foil') return { stroke: '#dce2ea', opacity: 0.96, glow: 'rgba(190, 200, 215, 0.35)' }
  const tonal = s.engraveTone === 'tonal_deboss'
    || (s.engraveTone === 'auto' && (isSaffiano || s.product === 'travel_set' || s.scene === 'oak_giftbox'))
  return tonal ? { stroke: '#10343a', opacity: 0.42 } : { stroke: '#231309', opacity: 0.72 }
}

function Emblem(props: { x: number; y: number; r: number; text: string; ink: { stroke: string; opacity: number } }): React.JSX.Element {
  const { x, y, r, text, ink } = props
  const label = (text || 'X').trim().slice(0, 10)
  return (
    <g opacity={ink.opacity} stroke={ink.stroke} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx={x} cy={y} r={r} strokeWidth="1.4" strokeDasharray="3 2" />
      <path d={`M ${x} ${y - r * 0.72} L ${x + r * 0.16} ${y - r * 0.16} L ${x + r * 0.72} ${y} L ${x + r * 0.16} ${y + r * 0.16} L ${x} ${y + r * 0.72} L ${x - r * 0.16} ${y + r * 0.16} L ${x - r * 0.72} ${y} L ${x - r * 0.16} ${y - r * 0.16} Z`} strokeWidth="1.2" fill={ink.stroke} fillOpacity="0.16" />
      <text
        x={x}
        y={y + r + 15}
        textAnchor="middle"
        fill={ink.stroke}
        stroke="none"
        fontSize={label.length > 6 ? 10 : 12}
        fontWeight="700"
        letterSpacing="1.2"
      >{label}</text>
    </g>
  )
}

function TagGlyph(props: {
  x: number; y: number; fill: string; square: boolean; saffiano: boolean; text: string; ink: { stroke: string; opacity: number }; rotate?: number
}): React.JSX.Element {
  const { x, y, fill, square, saffiano, text, ink, rotate = 0 } = props
  const buckle = saffiano ? '#cbd2d8' : '#b79045'
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      {square ? (
        <>
          <path d="M -42 -42 H 16 Q 42 -42 42 -16 V 42 H -16 Q -42 42 -42 16 Z" fill={fill} stroke="rgba(0,0,0,0.22)" strokeWidth="1.4" />
          <path d="M -36 -36 H 14 Q 36 -36 36 -14 V 36 H -14 Q -36 36 -36 14 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="3 2.5" />
          <rect x="-10" y="-30" width="20" height="5" rx="2.5" fill="#202224" />
          <Emblem x={0} y={2} r={14} text={text} ink={ink} />
        </>
      ) : (
        <>
          <rect x="-10" y="-88" width="20" height="44" rx="5" fill={fill} stroke="rgba(0,0,0,0.28)" strokeWidth="1.2" />
          <rect x="-13" y="-76" width="26" height="16" rx="4" fill="none" stroke={buckle} strokeWidth="3.2" />
          <path d="M -46 -32 Q -46 -56 0 -56 Q 46 -56 46 -32 V 56 Q 46 66 36 66 H -36 Q -46 66 -46 56 Z" fill={fill} stroke="rgba(0,0,0,0.24)" strokeWidth="1.4" />
          <path d="M -40 -29 Q -40 -50 0 -50 Q 40 -50 40 -29 V 53 Q 40 60 33 60 H -33 Q -40 60 -40 53 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeDasharray="3 2.5" />
          <rect x="-13" y="-44" width="26" height="6" rx="3" fill="#202224" opacity="0.65" />
          <Emblem x={0} y={4} r={18} text={text} ink={ink} />
        </>
      )}
    </g>
  )
}

function PassportGlyph(props: {
  x: number; y: number; fill: string; closure: 'none' | 'elastic' | 'clasp'; text: string; ink: { stroke: string; opacity: number }
}): React.JSX.Element {
  const { x, y, fill, closure, text, ink } = props
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="-56" y="-76" width="112" height="152" rx="10" fill={fill} stroke="rgba(0,0,0,0.24)" strokeWidth="1.5" />
      <rect x="-50" y="-70" width="100" height="140" rx="7" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="1" strokeDasharray="3 2.5" />
      {closure === 'elastic' && <rect x="33" y="-77" width="11" height="154" rx="2" fill="#1e2022" />}
      {closure === 'clasp' && (
        <g>
          <rect x="20" y="-10" width="38" height="20" rx="4" fill={fill} stroke="rgba(0,0,0,0.26)" strokeWidth="1.2" />
          <rect x="6" y="-13" width="24" height="26" rx="3" fill="none" stroke="#cfd5db" strokeWidth="3.5" />
        </g>
      )}
      <Emblem x={closure === 'none' ? 0 : -10} y={-6} r={20} text={text} ink={ink} />
    </g>
  )
}

export function LeatherBlueprintPreview(props: { settings: LeatherSettings }): React.JSX.Element {
  const { settings } = props
  const mat = leatherMaterials(settings)
  const styleMeta = leatherBlankStyles.find(item => item.id === settings.blankStyle) ?? leatherBlankStyles[0]
  const isSaffiano = (settings.product !== 'any_leather' && styleMeta.family === 'saffiano') || settings.product === 'travel_set' || settings.color === 'tiffany' || settings.color === 'sky_blue'
  const fill = hexColor(settings.color, isSaffiano)
  const bg = SCENE_BG[settings.scene]
  const ink = engraveInk(settings, isSaffiano)

  const closure: 'none' | 'elastic' | 'clasp' =
    settings.blankStyle === 'saffiano_elastic_square' || settings.blankStyle === 'saffiano_elastic_arch'
      ? 'elastic'
      : settings.blankStyle === 'saffiano_clasp_arch' || settings.blankStyle === 'saffiano_clasp_square'
        ? 'clasp'
        : settings.product === 'travel_set' ? 'elastic' : 'none'
  const squareTag = settings.blankStyle === 'saffiano_elastic_square' || settings.blankStyle === 'saffiano_clasp_square'

  const multiColors = isSaffiano
    ? [fill, '#77A8D1', '#2B2D30', '#8E2A2D']
    : [fill, '#4B3124', '#254635', '#8E2A2D']

  return (
    <svg
      viewBox="0 0 420 260"
      width="100%"
      height="100%"
      role="img"
      aria-label={`皮革素胚结构示意：${mat.product.label} · ${mat.blankStyle.short}`}
      style={{ maxWidth: 420, maxHeight: 250, borderRadius: 12, boxShadow: '0 8px 22px rgba(34, 24, 14, 0.1)' }}
    >
      <defs>
        <linearGradient id="leatherBgGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={bg.a} />
          <stop offset="100%" stopColor={bg.b} />
        </linearGradient>
      </defs>
      <rect width="420" height="260" rx="12" fill="url(#leatherBgGrad)" />

      {settings.mode === 'texture_only' ? (
        <g>
          <rect x="64" y="34" width="292" height="190" rx="12" fill="rgba(255,253,249,0.72)" stroke="rgba(29,77,62,0.35)" strokeWidth="1.5" strokeDasharray="5 4" />
          <rect x="116" y="64" width="188" height="118" rx="12" fill={fill} stroke="rgba(0,0,0,0.24)" strokeWidth="1.5" />
          <rect x="124" y="72" width="172" height="102" rx="8" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeDasharray="3 2.5" />
          <Emblem x={210} y={118} r={22} text={settings.engravingText || 'REAL TEXTURE'} ink={ink} />
          <text x="210" y="206" textAnchor="middle" fill="#1d4d3e" fontSize="11.5" fontWeight="700">锁定原图背景与摆放 · 仅精修 {mat.engraveTone.label} 质感</text>
        </g>
      ) : settings.product === 'any_leather' ? (
        <g>
          {/* 通用皮具组合示意：洗漱包 + 钥匙扣 + 钱包 */}
          <g transform="translate(150 132)">
            <rect x="-74" y="-44" width="148" height="92" rx="14" fill={fill} stroke="rgba(0,0,0,0.24)" strokeWidth="1.5" />
            <line x1="-64" y1="-34" x2="64" y2="-34" stroke="#c5a467" strokeWidth="3" strokeDasharray="4 2" />
            <path d="M -74 -12 H -88 Q -94 -12 -94 -2 V 14 Q -94 24 -88 24 H -74" fill="none" stroke={fill} strokeWidth="7" strokeLinecap="round" />
            <Emblem x={26} y={8} r={16} text={settings.engravingText || 'J.D'} ink={ink} />
          </g>
          <g transform="translate(306 142) rotate(12)">
            <circle cx="0" cy="-54" r="14" fill="none" stroke="#9e7f42" strokeWidth="4" />
            <rect x="-24" y="-36" width="48" height="82" rx="8" fill={fill} stroke="rgba(0,0,0,0.24)" strokeWidth="1.4" />
            <rect x="-19" y="-31" width="38" height="72" rx="5" fill="none" stroke="rgba(255,255,255,0.42)" strokeWidth="0.9" strokeDasharray="3 2" />
            <Emblem x={0} y={2} r={12} text={settings.engravingText ? settings.engravingText.slice(0, 4) : 'A|J'} ink={ink} />
          </g>
        </g>
      ) : settings.display === 'multi_color' && settings.product !== 'travel_set' ? (
        <g>
          {multiColors.map((col, idx) => {
            const positions = [
              { x: 112, y: 122, r: -14 },
              { x: 205, y: 114, r: -4 },
              { x: 304, y: 124, r: 12 },
              { x: 210, y: 162, r: 3 },
            ]
            const pos = positions[idx]!
            return settings.product === 'passport_holder' ? (
              <g key={idx} transform={`translate(${pos.x} ${pos.y}) scale(0.76) rotate(${pos.r})`}>
                <PassportGlyph x={0} y={0} fill={col} closure={closure} text={settings.engravingText || 'J.D'} ink={ink} />
              </g>
            ) : (
              <TagGlyph key={idx} x={pos.x} y={pos.y} fill={col} square={squareTag} saffiano={isSaffiano} text={settings.engravingText || 'NORTH'} ink={ink} rotate={pos.r} />
            )
          })}
        </g>
      ) : settings.product === 'travel_set' ? (
        <g>
          {/* 横版礼盒 + 黑 EVA 内衬标准扶正示意 */}
          <rect x="42" y="26" width="336" height="208" rx="10" fill={fill} stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
          <rect x="52" y="36" width="316" height="188" rx="6" fill="#1e2022" />
          <PassportGlyph x={136} y={130} fill={fill} closure={closure} text={settings.engravingText || 'XANDER'} ink={ink} />
          {squareTag ? (
            <>
              <TagGlyph x={286} y={102} fill={fill} square={true} saffiano={true} text={settings.engravingText || 'XANDER'} ink={ink} />
              <g transform="translate(286 184)">
                <rect x="-46" y="-8" width="92" height="16" rx="4" fill={fill} stroke="rgba(0,0,0,0.22)" />
                <rect x="-16" y="-11" width="22" height="22" rx="4" fill="none" stroke="#d0d6dc" strokeWidth="3.2" />
              </g>
            </>
          ) : (
            <TagGlyph x={286} y={138} fill={fill} square={false} saffiano={isSaffiano} text={settings.engravingText || 'XANDER'} ink={ink} />
          )}
        </g>
      ) : settings.product === 'passport_holder' ? (
        <PassportGlyph x={210} y={132} fill={fill} closure={closure} text={settings.engravingText || 'J.D'} ink={ink} />
      ) : (
        <TagGlyph x={210} y={148} fill={fill} square={squareTag} saffiano={isSaffiano} text={settings.engravingText || 'J.D'} ink={ink} />
      )}

      <g transform="translate(14 234)">
        <rect x="0" y="-14" width="232" height="22" rx="11" fill="rgba(20, 32, 26, 0.74)" />
        <text x="10" y="1" fill="#fffdf9" fontSize="10.5" fontWeight="600">
          {settings.mode === 'texture_only' ? `锁景精修 · ${mat.engraveTone.label}` : `结构示意 · ${mat.product.label} · ${mat.engraveTone.short}`}
        </text>
      </g>
    </svg>
  )
}

/** 素胚款式选择按钮上的迷你结构画像，一眼区分圆顶/方圆角、松紧绑带/U形金属扣与疯马皮针扣。 */
export function LeatherBlankGlyph(props: { id: LeatherSettings['blankStyle'] }): React.JSX.Element {
  const { id } = props
  if (id === 'follow_upload') {
    return (
      <svg viewBox="0 0 46 32" width="44" height="30" aria-hidden="true">
        <rect x="4" y="3" width="38" height="26" rx="5" fill="#f7f3eb" stroke="#9b8e7b" strokeWidth="1.2" strokeDasharray="3 2" />
        <rect x="13" y="8" width="11" height="16" rx="2.5" fill="#d9c6ad" stroke="#7c6852" strokeWidth="1" />
        <rect x="27" y="11" width="9" height="11" rx="3" fill="#b99c7c" stroke="#7c6852" strokeWidth="1" />
      </svg>
    )
  }
  if (id === 'crazy_horse_classic') {
    return (
      <svg viewBox="0 0 46 32" width="44" height="30" aria-hidden="true">
        <rect x="19" y="1.5" width="8" height="9" rx="2" fill="#8b4d2b" />
        <rect x="17.5" y="3.5" width="11" height="5" rx="1.5" fill="none" stroke="#c79e47" strokeWidth="1.4" />
        <path d="M 14 14 Q 14 8 23 8 Q 32 8 32 14 V 28 Q 32 30 30 30 H 16 Q 14 30 14 28 Z" fill="#9b5731" stroke="#5c3119" strokeWidth="1" />
        <path d="M 16 14 Q 16 10 23 10 Q 30 10 30 14 V 27 Q 30 28 29 28 H 17 Q 16 28 16 27 Z" fill="none" stroke="#e9cda8" strokeWidth="0.7" strokeDasharray="2 1.5" />
        <circle cx="23" cy="20" r="3.6" fill="none" stroke="#452310" strokeWidth="1" />
      </svg>
    )
  }
  const hasElastic = id === 'saffiano_elastic_square' || id === 'saffiano_elastic_arch'
  const isSquareTag = id === 'saffiano_elastic_square' || id === 'saffiano_clasp_square'
  const fill = '#67c0c3'
  const stroke = '#2c7275'
  return (
    <svg viewBox="0 0 46 32" width="44" height="30" aria-hidden="true">
      {/* 左侧护照夹 */}
      <rect x="3" y="4" width="19" height="24" rx="2.5" fill={fill} stroke={stroke} strokeWidth="1" />
      {hasElastic ? (
        <rect x="17.5" y="3.5" width="2.8" height="25" rx="0.8" fill="#1e2226" />
      ) : (
        <>
          <rect x="15" y="14" width="8" height="4" rx="1" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="13" y="13" width="5" height="6" rx="1" fill="none" stroke="#dce2e8" strokeWidth="1.4" />
        </>
      )}
      {/* 右侧行李牌 */}
      {isSquareTag ? (
        <>
          <path d="M 27 5 H 37 Q 42 5 42 10 V 21 H 32 Q 27 21 27 16 Z" fill={fill} stroke={stroke} strokeWidth="1" />
          <rect x="32" y="7.5" width="5" height="1.6" rx="0.8" fill="#233033" />
          <rect x="27" y="24" width="15" height="3.5" rx="1" fill={fill} stroke={stroke} strokeWidth="0.8" />
          <rect x="32.5" y="23.2" width="4.5" height="5" rx="1" fill="none" stroke="#dce2e8" strokeWidth="1.2" />
        </>
      ) : (
        <>
          <rect x="33" y="3.5" width="3" height="5" rx="1" fill={fill} stroke={stroke} strokeWidth="0.8" />
          <path d="M 28 12 Q 28 7 34.5 7 Q 41 7 41 12 V 26 Q 41 28 39 28 H 30 Q 28 28 28 26 Z" fill={fill} stroke={stroke} strokeWidth="1" />
          <path d="M 30 13 H 39 V 25 H 30 Z" fill="none" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="0.7" strokeDasharray="1.8 1.2" />
        </>
      )}
    </svg>
  )
}
