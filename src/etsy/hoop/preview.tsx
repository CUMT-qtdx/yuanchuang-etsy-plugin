import { useId } from 'react'
import { hoopMaterials, pickMultiHoopFabrics, type HoopSettings, type hoopFabrics } from './options.ts'

type Fabric = typeof hoopFabrics[number]
type Bow = HoopSettings['bow']

// 整幅模板与小色卡共用同一套纹理，避免选中后颜色、条纹方向不一致。
function Weave({ fabric, id, small }: { fabric: Fabric; id: string; small?: boolean }): React.JSX.Element {
  const repeat = fabric.weave === 'stripe' ? (small ? 6 : 10) : small ? 11 : 18
  const alpha = fabric.id === 'brown-plaid' ? .72 : fabric.weave === 'tartan' ? .52 : .47
  return <defs>
    <pattern id={id} width={repeat} height={repeat} patternUnits="userSpaceOnUse">
      <rect width={repeat} height={repeat} fill={fabric.base} />
      {fabric.weave !== 'solid' && <rect width={repeat / 2} height={repeat} fill={fabric.ink} opacity={fabric.weave === 'stripe' ? .9 : alpha} />}
      {(fabric.weave === 'check' || fabric.weave === 'tartan') && <rect width={repeat} height={repeat / 2} fill={fabric.ink} opacity={alpha} />}
      {fabric.weave === 'tartan' && <path d={`M${repeat * .22} 0v${repeat} M0 ${repeat * .22}h${repeat}`} stroke="#fff6ea" strokeWidth=".85" opacity=".65"/>}
      {fabric.weave === 'stripe' && <path d={`M${repeat * .24} 0v${repeat}`} stroke={fabric.base} strokeWidth=".6" opacity=".5"/>}
    </pattern>
    <pattern id={id + 'grain'} width="3" height="3" patternUnits="userSpaceOnUse">
      <path d="M0 .5H3" stroke="#fff8ea" strokeOpacity=".22" strokeWidth=".65" />
      <path d="M1.6 0V3" stroke="#46352d" strokeOpacity=".19" strokeWidth=".5" />
    </pattern>
  </defs>
}

export function FabricSwatch({ fabric }: { fabric: Fabric }): React.JSX.Element {
  const id = useId().replaceAll(':', '') + 'weave'
  return <svg aria-hidden="true" height="100%" width="100%">
    <Weave fabric={fabric} id={id} small />
    <rect width="100%" height="100%" fill={`url(#${id})`} />
    <rect width="100%" height="100%" fill={`url(#${id}grain)`} />
    <linearGradient id={id + 'fold'} x1="0" x2=".93" y1=".2" y2=".5">
      <stop stopColor="#302119" stopOpacity=".07" /><stop offset=".38" stopColor="#fff" stopOpacity=".09" />
      <stop offset=".55" stopColor="#21160f" stopOpacity=".14" /><stop offset=".74" stopColor="#fff" stopOpacity=".2" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
    </linearGradient>
    <rect width="100%" height="100%" fill={`url(#${id}fold)`} />
  </svg>
}

// 两侧松软布环与沿框肩向外垂落的飘带，对应 A-D 四款实物蝴蝶结。
function Ribbon({ bow }: { bow: Bow }): React.JSX.Element {
  const uid = useId().replaceAll(':', '') + 'bow'
  const open = bow === 'crochet' || bow === 'tulle'
  const pattern = `url(#${uid})`, shade = `url(#${uid}shade)`
  const edge = bow === 'linen' ? '#b9a487' : '#ede2ce'
  const loop = 'M2 0C22 -12 52 -30 70 -22C78 -13 77 2 71 14C66 22 54 19 42 16C24 12 12 8 2 5Z'
  const tail = 'M4 3Q28 11 56 26Q75 37 86 55L68 58L61 68Q36 46 4 9Z'
  return <g>
    <defs>
      <linearGradient id={uid + 'shade'} x1=".23" x2=".32" y1=".05" y2="1">
        <stop stopColor="#fff" stopOpacity=".25"/><stop offset=".43" stopColor="#736149" stopOpacity=".08"/>
        <stop offset=".65" stopColor="#fff" stopOpacity=".35"/><stop offset="1" stopColor="#7c6343" stopOpacity=".29"/>
      </linearGradient>
      <pattern id={uid} height={bow === 'floral' ? 19 : 8} width={bow === 'floral' ? 21 : 8} patternUnits="userSpaceOnUse">
        {bow === 'floral' && <>
          <rect width="21" height="19" fill="#fffaf1" opacity=".82" />
          <path d="M5 4l3 8m5 -3l3 -5m-14 11l4 1" stroke="#7d9c66" strokeWidth="1.5" />
          <circle cx="5" cy="4" r="2.9" fill="#dc958b"/><circle cx="15" cy="12" r="2.8" fill="#e8b765"/><circle cx="6" cy="14" r="1.9" fill="#a3b2c9"/>
        </>}
        {bow === 'crochet' && <>
          <rect width="8" height="8" fill="#d5bc94" opacity=".4" />
          <path d="M4 0L8 4 4 8 0 4Z" fill="none" stroke="#fff8e3" strokeWidth="2.3" />
          <circle cx="4" cy="4" r="1.25" fill="#f8edd0"/>
        </>}
        {bow === 'tulle' && <>
          <rect width="8" height="8" fill="#fff" opacity=".62"/>
          <path d="M0 0L8 8M8 0L0 8M4 0L8 4 4 8 0 4Z" stroke="#fff" fill="none" strokeWidth=".8"/>
        </>}
        {bow === 'linen' && <>
          <rect width="8" height="8" fill="#f5efdc" />
          <path d="M0 1H8M0 5H8M3 0V8M6 0V8" stroke="#b7a584" strokeWidth=".45" opacity=".5" />
        </>}
      </pattern>
    </defs>
    {[1, -1].map(side => <g key={side} transform={`scale(${side} 1) rotate(${side === 1 ? 5 : 9})`}>
      {[tail, loop].map(path => <g key={path}>
        <path d={path} fill={pattern} stroke={edge} strokeWidth={open ? 2.5 : .85} strokeDasharray={open ? '2 2.5' : undefined} strokeLinecap="round" />
        <path d={path} fill={shade} />
      </g>)}
      <path d="M8 4Q32 0 56 -11M6 4Q34 11 60 10M9 9Q38 30 62 47" stroke="#907859" strokeWidth="1.45" opacity=".28" fill="none" />
      <path d="M10 1Q38 -15 62 -17M16 8Q52 17 70 12" stroke="#fff" opacity=".7" fill="none" />
    </g>)}
    <path d="M-10 -8Q1 -12 10 -6L10 9Q0 14 -10 9Z" fill={pattern} stroke={edge} />
    <path d="M-10 -8Q1 -12 10 -6L10 9Q0 14 -10 9Z" fill={shade} />
    <path d="M-3 -6Q-6 1 -2 8M4 -5Q1 4 4 7" stroke="#a18e6e" strokeOpacity=".46" strokeWidth=".8" fill="none" />
  </g>
}

export function BowSwatch({ bow }: { bow: Bow }): React.JSX.Element {
  if (bow === 'none') {
    return <svg aria-hidden="true" viewBox="0 0 120 72" height="100%" width="100%">
      <path d="M22 68Q60 40 98 68" fill="none" stroke="#9e6637" strokeWidth="9" strokeLinecap="round" />
      <path d="M22 68Q60 40 98 68" fill="none" stroke="#4d2812" strokeWidth="1.8" strokeDasharray="4 4" strokeLinecap="round" opacity=".7" />
      <path d="M51 39Q44 21 60 20Q76 21 69 39Z" fill="none" stroke="#6f5634" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M51 39Q44 21 60 20Q76 21 69 39" fill="none" stroke="#e9cf9a" strokeWidth="1.2" strokeDasharray="1.5 3" />
      <path d="M47 41H73M60 40V51" stroke="#5b462a" strokeWidth="5.2" strokeLinecap="round" />
    </svg>
  }
  return <svg aria-hidden="true" viewBox="-96 -34 192 108" height="100%" width="100%">
    <g style={{ filter: 'drop-shadow(0 3px 3px #36280d55)' }}><Ribbon bow={bow} /></g>
  </svg>
}

function MiniBlossom({ x, y }: { x: number; y: number }): React.JSX.Element {
  return <g transform={`translate(${x} ${y})`}>
    <path d="M0 3Q-6 6 -7 1M0 3Q6 6 7 1" stroke="#536f48" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
    <circle cx="-2.4" cy="-1.5" r="2.5" fill="#fffdf6" stroke="#d8cfc0" strokeWidth=".5"/>
    <circle cx="2.4" cy="-1.5" r="2.5" fill="#fffdf6" stroke="#d8cfc0" strokeWidth=".5"/>
    <circle cx="0" cy="-4.5" r="2.5" fill="#fffdf6" stroke="#d8cfc0" strokeWidth=".5"/>
    <circle cx="0" cy="-2" r="1.1" fill="#dba239"/>
  </g>
}

function Flower({ x, y, angle = 0 }: { x: number; y: number; angle?: number }): React.JSX.Element {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(.78)`}>
    <path d="M0 1Q4 11 1 20M1 19Q-8 15 -8 9Q0 10 1 19M2 15Q5 5 10 6Q9 13 2 15" fill="#55714d" stroke="#4f6943" strokeWidth="1.6" strokeLinejoin="round" />
    {Array.from({ length: 6 }, (_, i) => <ellipse key={i} cy="-4" rx="2.6" ry="4" transform={`rotate(${i * 60})`} fill="#fffdf4"/>)}
    <circle r="3.4" fill="#eaa72c" />
  </g>
}

// 切角八角长方框路径（对应 1688 11.2cm × 14.8cm 复古仿木纹八角框）。
const OCTAGON_PATH = 'M 145 68 H 255 Q 264 68 271 75 L 299 103 Q 306 110 306 119 V 291 Q 306 300 299 307 L 271 335 Q 264 342 255 342 H 145 Q 136 342 129 335 L 101 307 Q 94 300 94 291 V 119 Q 94 110 101 103 L 129 75 Q 136 68 145 68 Z'

// 多框组合墙面布局坐标（最多 9 个）：严格按最宽圆形框（rx=138）几何防碰撞验算，
// 任何 2～9 个绣绷、圆形/椭圆形/八角形、有大有小或大小统一均零重叠、零裁切。
const MULTI_LAYOUTS_VARIED: ReadonlyArray<{ x: number; y: number; s: number }> = [
  { x: 148, y: 168, s: 0.36 }, // #1 大号左主框 (r≈50)
  { x: 264, y: 204, s: 0.35 }, // #2 大号右主框 (r≈48)
  { x: 64, y: 238, s: 0.25 },  // #3 中号左下 (r≈34)
  { x: 348, y: 146, s: 0.25 }, // #4 中号右上 (r≈34)
  { x: 222, y: 84, s: 0.23 },  // #5 中小上中 (r≈32)
  { x: 66, y: 102, s: 0.20 },  // #6 小号左上 (r≈28)
  { x: 158, y: 282, s: 0.23 }, // #7 中小下中 (r≈32)
  { x: 306, y: 66, s: 0.19 },  // #8 小号右上顶 (r≈26)
  { x: 346, y: 274, s: 0.21 }, // #9 小号右下 (r≈29)
]

const MULTI_LAYOUTS_UNIFORM: ReadonlyArray<{ x: number; y: number; s: number }> = [
  { x: 140, y: 175, s: 0.27 },
  { x: 260, y: 175, s: 0.27 },
  { x: 80, y: 278, s: 0.25 },
  { x: 200, y: 278, s: 0.25 },
  { x: 320, y: 278, s: 0.25 },
  { x: 80, y: 74, s: 0.25 },
  { x: 200, y: 74, s: 0.25 },
  { x: 320, y: 74, s: 0.25 },
  { x: 350, y: 175, s: 0.24 },
]

/** 纯净空绣绷模板预览：实时展示单框或多框组合外框、底布（含12款混搭）、顶部蝴蝶结、边饰、绣字与拍摄背景。 */
export function HoopPreview({ settings }: { settings: HoopSettings }): React.JSX.Element {
  const unique = useId().replaceAll(':', '') + 'sample'
  const id = (key: string): string => unique + key
  const url = (key: string): string => `url(#${id(key)})`
  const m = hoopMaterials(settings)
  const oct = settings.shape === 'octagonal'
  const rx = settings.shape === 'oval' ? 110 : oct ? 106 : 138
  const light = ['brown', 'green', 'brown-plaid'].includes(settings.fabric)
  const renderFrame = (fill: string, stroke?: string, strokeWidth?: number, dash?: string, opacity?: number) =>
    oct
      ? <path d={OCTAGON_PATH} fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dash} opacity={opacity} strokeLinejoin="round" />
      : <ellipse cx="200" cy="205" rx={rx} ry="138" fill={fill} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dash} opacity={opacity} />

  const bowDesc = settings.bow === 'none' ? '不带蝴蝶结' : `${m.bow.label}蝴蝶结`

  if (settings.display === 'multi') {
    const n = Math.max(2, Math.min(9, settings.hoopCount || 6))
    const fabrics = settings.fabricMix ? pickMultiHoopFabrics(n) : Array.from({ length: n }, () => m.fabric)
    const slots = (settings.sizeMix === 'uniform' ? MULTI_LAYOUTS_UNIFORM : MULTI_LAYOUTS_VARIED).slice(0, n)
    return <svg role="img" aria-label={`多框选材模板，${n}个${m.shape.label}绣绷，${settings.fabricMix ? '多款底布混搭' : m.fabric.label}，${bowDesc}，${m.scene.label}`} viewBox="0 -8 400 388" width="100%" height="100%">
      {fabrics.map((fab, idx) => <Weave key={idx} id={id(`mf${idx}`)} fabric={fab} small />)}
      <defs>
        <linearGradient id={id('timber')} x1=".12" y1=".04" x2=".65" y2="1">
          <stop stopColor="#c9935b"/><stop offset=".22" stopColor="#dfa971"/><stop offset=".45" stopColor="#a76b39"/><stop offset=".7" stopColor="#d39a62"/><stop offset="1" stopColor="#8a5228"/>
        </linearGradient>
        <linearGradient id={id('metal')} x1="0" y1="0" x2=".8" y2=".7">
          <stop stopColor="#55422a"/><stop offset=".46" stopColor="#ac8754"/><stop offset=".7" stopColor="#735b32"/><stop offset="1" stopColor="#433220"/>
        </linearGradient>
        <radialGradient id={id('light')} r=".68" cx=".44" cy=".36">
          <stop stopColor="#fff" stopOpacity=".11"/><stop offset=".8" stopColor="#70401b" stopOpacity=".03"/><stop offset="1" stopColor="#412918" stopOpacity=".24"/>
        </radialGradient>
      </defs>
      {slots.map((pos, idx) => {
        const scale = pos.s
        return (
          <g key={idx} transform={`translate(${pos.x} ${pos.y}) scale(${scale}) translate(-200 -205)`} style={{ filter: 'drop-shadow(2px 6px 5px #3f28172e)' }}>
            {settings.bow === 'none' && (
              <g stroke={url('metal')} strokeLinecap="round" fill="none">
                <path d="M187 52Q175 32 200 31Q225 32 213 52Z" strokeWidth="7" />
                <path d="M182 54H218M200 52V68" strokeWidth="9" />
              </g>
            )}
            {renderFrame(url(`mf${idx}`))}
            {renderFrame(url(`mf${idx}grain`))}
            {renderFrame(url('light'), '#5a3118', 16)}
            {renderFrame('none', url('timber'), 13)}
            {renderFrame('none', '#4b2610', 3, '7 6 3 5', .65)}
            <text x="200" y="216" textAnchor="middle" fill={['brown', 'green', 'brown-plaid'].includes(fabrics[idx]!.id) ? '#fff7e6' : '#3d332a'} opacity=".68" fontSize="34" fontWeight="700">#{idx + 1}</text>
            {settings.bow !== 'none' && (
              <g transform={`translate(200 ${oct ? 56 : 55}) scale(0.9)`}>
                <Ribbon bow={settings.bow} />
              </g>
            )}
          </g>
        )
      })}
      <g transform="translate(12 348)">
        <rect x="0" y="0" width="236" height="22" rx="11" fill="rgba(29, 77, 62, 0.84)" />
        <text x="12" y="15" fill="#fffdf9" fontSize="10.5" fontWeight="600">
          多框组合 · {n} 个绣绷 · {settings.fabricMix ? '多款底布混搭' : m.fabric.label} · {settings.sizeMix === 'varied' ? '有大有小' : '大小统一'}
        </text>
      </g>
    </svg>
  }

  return <svg role="img" aria-label={`选材模板，${m.shape.label}，${m.fabric.label}底布，${bowDesc}，${m.scene.label}`} viewBox="0 -8 400 388" width="100%" height="100%">
    <Weave id={id('fabric')} fabric={m.fabric} />
    <defs>
      <linearGradient id={id('timber')} x1=".12" y1=".04" x2=".65" y2="1">
        <stop stopColor="#c9935b"/><stop offset=".22" stopColor="#dfa971"/><stop offset=".45" stopColor="#a76b39"/><stop offset=".7" stopColor="#d39a62"/><stop offset="1" stopColor="#8a5228"/>
      </linearGradient>
      <linearGradient id={id('metal')} x1="0" y1="0" x2=".8" y2=".7">
        <stop stopColor="#55422a"/><stop offset=".46" stopColor="#ac8754"/><stop offset=".7" stopColor="#735b32"/><stop offset="1" stopColor="#433220"/>
      </linearGradient>
      <radialGradient id={id('light')} r=".68" cx=".44" cy=".36">
        <stop stopColor="#fff" stopOpacity=".11"/><stop offset=".8" stopColor="#70401b" stopOpacity=".03"/><stop offset="1" stopColor="#412918" stopOpacity=".24"/>
      </radialGradient>
    </defs>
    {settings.scene === 'nursery-wall' && (
      <g opacity=".9">
        <circle cx="200" cy="24" r="4.5" fill="#b48a4e" stroke="#6c4f26" strokeWidth="1.2" />
        <line x1="200" y1="28" x2="200" y2="54" stroke="#9e8a72" strokeWidth="1.4" strokeDasharray="2 2" opacity=".65" />
        <g opacity=".72">
          <rect x="-12" y="344" width="424" height="12" rx="4" fill="#d9c1a0" stroke="#b99c74" strokeWidth="1" />
          {[32, 82, 132, 182, 232, 282, 332, 378].map(x => (
            <rect key={x} x={x} y="354" width="11" height="34" rx="3" fill="#e5d0b1" stroke="#c4a984" strokeWidth=".9" />
          ))}
          <path d="M276 346 Q320 330 398 345 L398 386 L284 386 Z" fill="#efe7d8" stroke="#d5cab7" strokeWidth="1.1" />
        </g>
      </g>
    )}
    {settings.scene === 'wood-easel' && (
      <g>
        <g opacity=".45">
          <ellipse cx="352" cy="76" rx="44" ry="22" transform="rotate(-24 352 76)" fill="#587c54" />
          <ellipse cx="372" cy="118" rx="36" ry="18" transform="rotate(14 372 118)" fill="#496c46" />
          <ellipse cx="332" cy="40" rx="28" ry="14" transform="rotate(-48 332 40)" fill="#6f9468" />
        </g>
        <rect x="-10" y="328" width="420" height="60" fill="#c79563" stroke="#9c6a3c" strokeWidth="1.2" />
        <path d="M193 48 L122 368 L138 368 L200 68 L262 368 L278 368 L207 48 Z" fill="#8b5a34" stroke="#5b371d" strokeWidth="1.2" />
        <rect x="116" y="336" width="168" height="13" rx="3" fill="#9a673e" stroke="#5b371d" strokeWidth="1.2" />
      </g>
    )}
    {settings.scene === 'craft-flatlay' && (
      <g opacity=".88">
        <g transform="translate(46 58) rotate(-28)">
          <circle cx="-12" cy="0" r="11" fill="none" stroke="#a68144" strokeWidth="3.2" />
          <circle cx="12" cy="0" r="11" fill="none" stroke="#a68144" strokeWidth="3.2" />
          <path d="M-4 8 L5 52 L1 56 L-9 10 Z" fill="#b79150" stroke="#785a2a" strokeWidth=".8" />
          <path d="M4 8 L-5 52 L-1 56 L9 10 Z" fill="#c7a362" stroke="#785a2a" strokeWidth=".8" />
          <circle cx="0" cy="24" r="2.2" fill="#6d4f22" />
        </g>
        <g transform="translate(342 324)">
          <ellipse cx="0" cy="0" rx="26" ry="18" fill="#f7f0df" stroke="#ded3bc" strokeWidth="1" />
          <ellipse cx="14" cy="-8" rx="18" ry="14" fill="#f3dd9b" stroke="#dcc278" strokeWidth="1" />
          <ellipse cx="-14" cy="10" rx="15" ry="11" fill="#fbf6ea" stroke="#e4dac6" strokeWidth=".9" />
        </g>
      </g>
    )}
    {settings.scene === 'gift-box' && (
      <g>
        <rect x="44" y="14" width="312" height="352" rx="8" fill="#c59c6d" stroke="#8f673e" strokeWidth="2.5" style={{ filter: 'drop-shadow(0 8px 12px rgba(48,28,12,0.22))' }} />
        <rect x="58" y="28" width="284" height="324" rx="5" fill="#f9f7f2" stroke="#b3885a" strokeWidth="1.5" />
        <path d="M58 66 Q128 46 200 62 T342 56 M58 312 Q142 332 222 316 T342 326 M88 28 Q74 168 86 352 M314 28 Q326 182 312 352" fill="none" stroke="#e6dfd2" strokeWidth="1.4" />
      </g>
    )}
    {settings.scene === 'custom' && (
      <g opacity=".78">
        <rect x="136" y="4" width="128" height="22" rx="11" fill="#1d4d3e" opacity=".82" />
        <text x="200" y="19" textAnchor="middle" fill="#fffdf9" fontSize="11" fontWeight="600">自定义拍摄背景</text>
      </g>
    )}
    {settings.scene === 'hand' && <path d="M32 380Q38 341 49 320L25 274Q24 253 56 254L91 259L131 319L108 380" fill="#dcaa8a" />}
    <g style={{ filter: 'drop-shadow(2px 7px 6px #3f281731) drop-shadow(1px 2px 1px #40240d33)' }}>
      {settings.bow === 'none' && (
        <g stroke={url('metal')} strokeLinecap="round" fill="none">
          <path d="M187 52Q175 32 200 31Q225 32 213 52Z" strokeWidth="5"/>
          <path d="M187 52Q175 32 200 31Q225 32 213 52" stroke="#ead09b" strokeDasharray="1 3" opacity=".8" />
          <path d="M182 54H218M200 52V68" strokeWidth="7" />
        </g>
      )}
      {renderFrame(url('fabric'))}
      {renderFrame(url('fabricgrain'))}
      {renderFrame(url('light'), '#5a3118', 13)}
      {renderFrame('none', url('timber'), 11)}
      {renderFrame('none', '#4b2610', 2.2, '6 5 2 4 9 6', .65)}
      {renderFrame('none', '#3c1e0c', 1.1, '3 6 11 4', .58)}
    </g>
    {settings.accent === 'floral' && (
      <g transform="translate(200 205)">
        {[[-60, -56], [60, -56], [-74, 8], [74, 8], [-54, 66], [54, 66]].map(([x, y], i) => <MiniBlossom key={i} x={x} y={y} />)}
      </g>
    )}
    {settings.accent === 'daisy' && (
      <g transform="translate(200 205)">
        <Flower x={-48} y={50} angle={-20} />
        <Flower x={48} y={48} angle={18} />
      </g>
    )}
    {settings.name && <text x="200" y="302" textAnchor="middle" fontFamily="'Segoe Print','KaiTi',cursive" fontSize={Math.min(20, 204 / Math.max(1, Array.from(settings.name).length))} fill={light ? '#fff5d9' : '#3f3327'}>{settings.name}</text>}
    {settings.bow !== 'none' && (
      <g data-hoop-preview-bow={settings.bow} transform={`translate(200 ${oct ? 56 : 55}) scale(${settings.shape === 'round' ? 1.04 : .94}) rotate(-2)`} style={{ filter: 'drop-shadow(1px 4px 3px #38281653)' }}>
        <Ribbon bow={settings.bow} />
      </g>
    )}
    {settings.scene === 'hand' && <path d={`M32 380Q37 338 40 332Q23 290 ${191 - rx} 249Q${213 - rx} 242 ${209 - rx} 259Q${200 - rx} 282 97 324L84 380Z`} fill="#e8bda2" />}
  </svg>
}
