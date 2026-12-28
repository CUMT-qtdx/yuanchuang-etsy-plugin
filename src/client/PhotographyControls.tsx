import { Check, PencilLine, Undo2 } from 'lucide-react'
import { aspectRatios, photographyPresets, type PhotographySettings } from '../etsy/felt/photography-options.ts'
import { occupancyPresets } from '../etsy/felt/composition-v1.ts'
import { compositionTarget } from '../etsy/felt/photography-contract.ts'
import { SCENE_THUMBS } from './scene-thumbs.ts'
import css from './reference-studio.module.css'

const quickScenes: ReadonlyArray<{
  value: keyof typeof SCENE_THUMBS.felt
  label: string
  hint: string
  badge?: string
}> = [
  { value: 'natural-tabletop', label: '复古实木桌', hint: '哑光原木 · 阴天漫射', badge: '主力常用' },
  { value: 'whitewashed-wood', label: '浅白做旧木桌', hint: '做旧白木 · 灰绿墙帘', badge: '写实常用' },
  { value: 'soft-grey-felt', label: '浅灰毛呢纯底', hint: '纯灰布景 · 质感特写', badge: '质感特写' },
  { value: 'home-lifestyle', label: '柔和窗景', hint: '实木窗台 · 阴天景深' },
  { value: 'white-studio', label: '纯白影棚', hint: '干净无杂 · 突出毛毡', badge: '电商白底' },
  { value: 'seasonal-lifestyle', label: '节日主题', hint: '圣诞/秋日自动适配', badge: '氛围感' },
  { value: 'hanging-display', label: '悬挂展示', hint: '松枝/麻绳垂挂拍', badge: '挂件适用' },
  { value: 'flat-lay', label: '俯拍平铺', hint: '90° 俯拍 · 成套舒展' },
  { value: 'woodland-moss', label: '森林苔藓', hint: '原木树片 · 苔藓森系' },
  { value: 'hand-held', label: '掌心手持', hint: '手持特写 · 显迷你尺寸' },
]

export function PhotographyControls(props: { value: PhotographySettings; onChange: (value: PhotographySettings) => void }): React.JSX.Element {
  const { value, onChange } = props
  const set = (patch: Partial<PhotographySettings>): void => {
    const controls = new Set(value.explicit_controls ?? [])
    if ('photography_preset' in patch || 'custom_background' in patch) controls.add('background')
    if ('framing_policy' in patch || 'subject_height_ratio' in patch) controls.add('framing')
    if ('aspect_ratio' in patch) controls.add('aspect')
    onChange({ ...value, ...patch, explicit_controls: [...controls] })
  }
  const target = compositionTarget(value)
  const aspect = /^(\d+)[:x](\d+)$/.exec(value.aspect_ratio)
  const sceneHelp: Record<PhotographySettings['photography_preset'], string> = {
    'preserve-original': '保留参考图环境；商品占比仍按构图设置处理。',
    'natural-tabletop': '哑光复古实木桌面搭配冷中性阴天窗光与浅灰米虚化背景，无太阳黄光与杂物（小挂饰未手动指定时自动切换悬挂实景）。',
    'whitewashed-wood': '浅白做旧刷漆木板台面，背景为柔和灰绿哑光墙面与一侧亚麻竖帘，阴天冷中性散射光，干净克制。',
    'soft-grey-felt': '无缝浅冷灰哑光毛呢/亚麻布景与同色台面，极简纯净无道具，阴天漫射光突出原毛纤维层次。',
    'home-lifestyle': '深核桃木窗台搭配窗外阴天柔焦绿植，冷中性自然漫射光与真实接触阴影，无太阳光斑。',
    'seasonal-lifestyle': '按商品主题自动匹配实景氛围（圣诞/森系/秋日/书房/静谧家居），阴天自然漫射光融合物体。',
    'hanging-display': '挂在松枝、横拉麻绳或挂钩上自然垂挂展示，保留顶部挂绳空间，适合毛毡挂件。',
    'flat-lay': '90° 正上方俯拍平铺展示（哑光木板/亚麻/浅灰底），挂绳自然舒展，适合单件或成套挂饰。',
    'white-studio': '纯白无缝背景与白色承托面，冷中性柔和包裹光与自然底影，移除原图木桌和房间。',
    'woodland-moss': '原木树片搭配自然绿色森林苔藓与阴天林间散射光，适合动物/蘑菇/森系毛毡。',
    'hand-held': '自然掌心轻托特写，阴天漫射光真实展示小摆件与迷你毛毡的精致比例与手工绒毛感。',
    custom: '把描述转成真实拍摄场景并重新匹配光线与阴影，不改变商品本身设计。',
  }
  return <section className={css.photographyControls} data-photography-controls="">
    <div className={css.photoTitle}>
      拍摄场景与构图 <small>{value.preserve_background || value.photography_preset === 'preserve-original' ? '原背景' : photographyPresets.find(preset => preset.value === value.photography_preset)?.label} · {value.framing_policy === 'preserve_reference' ? '原构图' : `主体约${Math.round(value.subject_height_ratio * 100)}%`}</small>
    </div>
    <div className={css.photoSceneGrid} role="group" aria-label="羊毛毡拍摄场景">
      {quickScenes.map(scene => {
        const picked = value.photography_preset === scene.value
        return <button
          key={scene.value}
          type="button"
          className={css.photoSceneCard}
          aria-pressed={picked}
          onClick={() => set({ photography_preset: scene.value, preserve_background: false })}
        >
          <span className={css.photoSceneSwatch} data-felt-scene={scene.value}>
            <img src={SCENE_THUMBS.felt[scene.value]} alt="" className={css.photoSceneImg} />
            {scene.badge ? <span className={css.photoSceneBadge}>{scene.badge}</span> : null}
            {picked ? <i className={css.photoSceneTick}><Check size={10} strokeWidth={3} /></i> : null}
          </span>
          <span className={css.photoSceneText}>
            <strong className={css.photoSceneLabel}>{scene.label}</strong>
            <small>{scene.hint}</small>
          </span>
        </button>
      })}
    </div>
    <div className={css.photoSceneModeRow}>
      <button
        type="button"
        className={css.photoModeBtn}
        aria-pressed={value.photography_preset === 'preserve-original'}
        onClick={() => set({ photography_preset: 'preserve-original', preserve_background: true })}
      >
        <Undo2 size={12} />保留原背景
      </button>
      <button
        type="button"
        className={css.photoModeBtn}
        aria-pressed={value.photography_preset === 'custom'}
        onClick={() => set({ photography_preset: 'custom', preserve_background: false })}
      >
        <PencilLine size={12} />自定义背景
      </button>
    </div>
    <div className={css.photographyFields}>
      <label>图片画幅
        <select aria-label="图片画幅" value={value.aspect_ratio} onChange={event => set({ aspect_ratio: event.target.value })}>
          {aspectRatios.map(ratio => <option key={ratio} value={ratio}>{ratio === 'auto' ? '沿用参考 / 自动' : ratio}</option>)}
        </select>
      </label>
      <label>构图方式
        <select aria-label="构图方式" value={value.framing_policy} onChange={event => set({ framing_policy: event.target.value as PhotographySettings['framing_policy'] })}>
          <option value="preserve_reference">保留原构图</option>
          <option value="override_reference">使用新的主体占比</option>
        </select>
      </label>
    </div>
    <small data-photography-scene-help>{sceneHelp[value.photography_preset]}</small>
    {value.photography_preset === 'custom' ? (
      <label>自定义背景
        <textarea
          aria-label="自定义摄影背景"
          maxLength={1000}
          value={value.custom_background ?? ''}
          onChange={event => set({ custom_background: event.target.value })}
          placeholder="例如：圣诞节温馨壁炉与松枝暖光氛围、秋日森林苔藓木桩、浅灰石台与柔和窗光"
        />
        <small>描述期望的场景氛围即可，系统会按新场景重配光线与阴影，主体造型仍由参考图决定。</small>
      </label>
    ) : null}
    {value.framing_policy === 'override_reference' ? (
      <div className={css.occupancy}>
        <div className={css.actions}>
          {occupancyPresets.map(preset => (
            <button type="button" key={preset.ratio} aria-pressed={value.subject_height_ratio === preset.ratio} onClick={() => set({ subject_height_ratio: preset.ratio })}>
              {preset.label}
            </button>
          ))}
        </div>
        <label>整组商品高度约 <strong>{Math.round(value.subject_height_ratio * 100)}%</strong>
          <input aria-label="主体高度占比" type="range" min={35} max={90} step={5} value={Math.round(value.subject_height_ratio * 100)} onChange={event => set({ subject_height_ratio: Number(event.target.value) / 100 })} />
        </label>
        {target ? (
          <div className={css.framingPreviewRow}>
            <div className={css.framingPreview} data-composition-preview aria-label={`构图示意：整组商品从画面${Math.round(target.top * 100)}%到${Math.round(target.bottom * 100)}%`} style={{ aspectRatio: aspect ? `${aspect[1]}/${aspect[2]}` : '1' }}>
              <span style={{ top: `${target.top * 100}%`, height: `${target.heightRatio * 100}%` }} />
            </div>
            <small>蓝色范围表示整组商品高度，包含所有商品和配件，不含阴影。50% 是占画面一半高度，不是把原图缩小一半。</small>
          </div>
        ) : null}
        <small>生成时使用该构图目标；实际占比仍需核对。商品内部比例保持不变。</small>
      </div>
    ) : null}
  </section>
}
