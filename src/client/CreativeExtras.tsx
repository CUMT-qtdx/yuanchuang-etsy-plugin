import { useEffect, useState } from 'react'
import { Bookmark, Check, Copy, Download, FileText, LoaderCircle, RefreshCw, Sparkles, Star, X } from 'lucide-react'
import type { ChannelConfig } from '../protocol.ts'
import type { CreativeBatchMode } from '../etsy/creative.ts'
import type { EtsyCopy } from '../etsy/types.ts'
import { leatherColors } from '../etsy/leather/options.ts'
import type { WorkroomId } from '../studios/registry.ts'
import type { StudioImageSlot } from './creative-studio.ts'
import {
  listStudioFavorites, removeStudioFavorite, saveStudioFavorite, type StudioFavoriteItem,
} from './studio-favorites.ts'
import css from './creative-extras.module.css'

/** 高频素胚 / 样图 / Logo 本机快捷收藏条（支持一键填入对应槽位或收藏当前图片）。 */
export function StudioFavoriteBar(props: {
  scope: WorkroomId
  disabled?: boolean
  slots: Array<{ key: string; label: string; src?: string }>
  onApply: (slotKey: string, dataUrl: string) => void
}): React.JSX.Element {
  const [items, setItems] = useState<StudioFavoriteItem[]>([])
  const [savingSlot, setSavingSlot] = useState('')
  const [draftLabel, setDraftLabel] = useState('')

  useEffect(() => {
    let alive = true
    void listStudioFavorites(props.scope).then(rows => { if (alive) setItems(rows) })
    return () => { alive = false }
  }, [props.scope])

  const savableSlots = props.slots.filter(s => !!s.src)

  const commitSave = async (slotKey: string, fallbackLabel: string): Promise<void> => {
    const slot = props.slots.find(s => s.key === slotKey)
    if (!slot?.src) return
    const next = await saveStudioFavorite({
      scope: props.scope,
      slot: slotKey,
      label: draftLabel.trim() || fallbackLabel,
      dataUrl: slot.src,
    })
    setItems(next)
    setSavingSlot('')
    setDraftLabel('')
  }

  if (items.length === 0 && savableSlots.length === 0 && !savingSlot) {
    return (
      <div className={css.favEmptyLine} data-studio-favorites={props.scope}>
        <Bookmark size={11} />
        <span>常用素材：上传图片后可收藏一键复用</span>
      </div>
    )
  }

  return (
    <div className={css.favWrap} data-studio-favorites={props.scope}>
      <div className={css.favHead}>
        <span className={css.favTitle}><Bookmark size={12} />常用素材（本机收藏）</span>
        <div className={css.favSaveBtns}>
          {savableSlots.map(slot => (
            <button
              key={slot.key}
              type="button"
              className={css.favSaveBtn}
              disabled={props.disabled}
              onClick={() => { setSavingSlot(slot.key); setDraftLabel(slot.label) }}
            >
              <Star size={11} />收藏{slot.label}
            </button>
          ))}
        </div>
      </div>

      {savingSlot ? (
        <div className={css.favPrompt}>
          <input
            aria-label="常用素材名称"
            maxLength={18}
            value={draftLabel}
            placeholder="输入简称，如：蒂芙尼款C素胚"
            onChange={e => setDraftLabel(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void commitSave(savingSlot, props.slots.find(s => s.key === savingSlot)?.label || '常用素材')
              if (e.key === 'Escape') setSavingSlot('')
            }}
          />
          <button type="button" className={css.favConfirm} onClick={() => { void commitSave(savingSlot, props.slots.find(s => s.key === savingSlot)?.label || '常用素材') }}>保存</button>
          <button type="button" onClick={() => setSavingSlot('')}>取消</button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <div className={css.favList}>
          {items.map(item => (
            <div key={item.id} className={css.favChip}>
              <button
                type="button"
                className={css.favApply}
                disabled={props.disabled}
                title={`一键填入「${props.slots.find(s => s.key === item.slot)?.label ?? item.label}」`}
                onClick={() => props.onApply(item.slot, item.dataUrl)}
              >
                <img src={item.dataUrl} alt="" />
                <span>{item.label}</span>
              </button>
              <button
                type="button"
                className={css.favDel}
                aria-label={`移除常用素材 ${item.label}`}
                onClick={() => { void removeStudioFavorite(props.scope, item.id).then(setItems) }}
              >
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <small className={css.favEmpty}>上传高频素胚或样图后点右上「收藏」，下次一点即用</small>
      )}
    </div>
  )
}

/** 批量模式切换条（常规 1~4 张 / 自选场景套图 / 多色 SKU 批出 / 双模型 A/B 对比）。 */
export function BatchModeBar(props: {
  mode: CreativeBatchMode
  onModeChange: (next: CreativeBatchMode) => void
  suiteOptions?: ReadonlyArray<{ id: string; label: string }>
  suiteScenes?: string[]
  onSuiteScenesChange?: (next: string[]) => void
  allowMultiColor?: boolean
  skuColors?: string[]
  onSkuColorsChange?: (next: string[]) => void
  channels?: readonly ChannelConfig[]
  compareModelA?: { channelId: string; model: string }
  onCompareModelAChange?: (next: { channelId: string; model: string }) => void
  compareModel?: { channelId: string; model: string }
  onCompareModelChange?: (next: { channelId: string; model: string }) => void
  disabled?: boolean
}): React.JSX.Element {
  const flatModels: Array<{ channelId: string; channelName: string; model: string }> = []
  for (const ch of props.channels ?? []) {
    for (const m of ch.models) {
      flatModels.push({ channelId: ch.id, channelName: ch.name || ch.id, model: m.alias })
    }
  }
  const hasCompareChoices = flatModels.length >= 2

  const tabs: Array<{ id: CreativeBatchMode; label: string; title: string }> = [
    { id: 'standard', label: '常规 1~4张', title: '同一套参数生成 1 至 4 张' },
    ...(props.suiteOptions?.length ? [{ id: 'suite' as const, label: '4场景套图', title: '勾选 2～4 个拍摄场景一次并发出齐套图' }] : []),
    ...(props.allowMultiColor ? [{ id: 'multi-color-sku' as const, label: '多色SKU', title: '勾选 2~4 个皮色一次并发出齐多色单品图' }] : []),
    ...(hasCompareChoices ? [{ id: 'ab-compare' as const, label: '双模型对比', title: '自选模型 A 与模型 B，同提示词同时并发对比' }] : []),
  ]

  const toggleScene = (id: string): void => {
    const cur = props.suiteScenes ?? (props.suiteOptions ?? []).slice(0, 4).map(s => s.id)
    if (cur.includes(id)) {
      if (cur.length <= 2) return
      props.onSuiteScenesChange?.(cur.filter(s => s !== id))
    } else if (cur.length < 4) {
      props.onSuiteScenesChange?.([...cur, id])
    }
  }

  const toggleColor = (id: string): void => {
    const cur = props.skuColors ?? ['caramel', 'forest', 'burgundy', 'charcoal']
    if (cur.includes(id)) {
      if (cur.length <= 2) return
      props.onSkuColorsChange?.(cur.filter(c => c !== id))
    } else if (cur.length < 4) {
      props.onSkuColorsChange?.([...cur, id])
    }
  }

  const parseModelVal = (val: string): { channelId: string; model: string } | undefined => {
    const [channelId, ...rest] = val.split('::')
    const model = rest.join('::')
    return model ? { channelId: channelId || '', model } : undefined
  }

  return (
    <div className={css.batchWrap} data-batch-mode-bar="">
      <div className={css.batchTabs} role="group" aria-label="批量出图模式">
        {tabs.map(tab => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={props.mode === tab.id}
            title={tab.title}
            disabled={props.disabled}
            onClick={() => props.onModeChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {props.mode === 'suite' && props.suiteOptions?.length ? (
        <div className={css.skuRow} data-suite-scene-picker="">
          <small>自选 2～4 个套图场景（已选 {(props.suiteScenes ?? []).length} 景）：</small>
          <div className={css.skuChips}>
            {props.suiteOptions.map(sc => {
              const checked = (props.suiteScenes ?? []).includes(sc.id)
              return (
                <button
                  key={sc.id}
                  type="button"
                  aria-pressed={checked}
                  disabled={props.disabled}
                  onClick={() => toggleScene(sc.id)}
                >
                  {sc.label}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {props.mode === 'multi-color-sku' && props.allowMultiColor ? (
        <div className={css.skuRow} data-sku-color-picker="">
          <small>勾选 2～4 种皮色（已选 {(props.skuColors ?? []).length} 色，共 {leatherColors.length - 1} 色可选）：</small>
          <div className={css.skuChips}>
            {leatherColors.filter(c => c.id !== 'keep').map(c => {
              const checked = (props.skuColors ?? []).includes(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={checked}
                  disabled={props.disabled}
                  onClick={() => toggleColor(c.id)}
                >
                  <i style={{ background: c.swatch }} />{c.label}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {props.mode === 'ab-compare' && hasCompareChoices ? (
        <div className={css.compareStack} data-ab-compare-picker="">
          <label className={css.compareRow}>
            <span>模型 A</span>
            <select
              aria-label="双模型对比模型 A"
              disabled={props.disabled}
              value={props.compareModelA ? `${props.compareModelA.channelId}::${props.compareModelA.model}` : ''}
              onChange={e => { const parsed = parseModelVal(e.target.value); if (parsed) props.onCompareModelAChange?.(parsed) }}
            >
              {flatModels.map(opt => (
                <option key={`a-${opt.channelId}::${opt.model}`} value={`${opt.channelId}::${opt.model}`}>
                  {opt.channelName} / {opt.model}
                </option>
              ))}
            </select>
          </label>
          <label className={css.compareRow}>
            <span>模型 B</span>
            <select
              aria-label="双模型对比模型 B"
              disabled={props.disabled}
              value={props.compareModel ? `${props.compareModel.channelId}::${props.compareModel.model}` : ''}
              onChange={e => { const parsed = parseModelVal(e.target.value); if (parsed) props.onCompareModelChange?.(parsed) }}
            >
              {flatModels.map(opt => (
                <option key={`b-${opt.channelId}::${opt.model}`} value={`${opt.channelId}::${opt.model}`}>
                  {opt.channelName} / {opt.model}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
    </div>
  )
}

/** 成图缩略图与单张失败原地重试条 + 所用模型/耗时标注。 */
export function CreativeSlotStrip(props: {
  slots: readonly StudioImageSlot[]
  selectedSlotIndex: number
  onSelect: (index: number) => void
  onRetrySlot?: (imageId: string) => void
  onRedownloadSlot?: (imageId: string) => void
  retryingId?: string
  redownloadingId?: string
  itemNoun?: string
  metaExtra?: React.ReactNode
}): React.JSX.Element {
  const active = props.slots[props.selectedSlotIndex] ?? props.slots[0]
  const durSec = active?.durationMs && active.durationMs > 0 ? `${Math.max(1, Math.round(active.durationMs / 1000))}s` : ''

  return (
    <div className={css.slotFooter}>
      <div className={css.slotThumbs}>
        {props.slots.map((slot, i) => {
          const isFailed = slot.status === 'failed' || slot.status === 'cancelled' || slot.status === 'unknown'
          const isRunning = slot.status === 'queued' || slot.status === 'running'
          const busySlot = props.retryingId === slot.id || props.redownloadingId === slot.id
          return (
            <div key={slot.id} className={css.slotThumbWrap} data-slot-status={slot.status}>
              <button
                type="button"
                className={css.slotThumbBtn}
                aria-label={slot.label ? `查看 ${slot.label}` : `查看第 ${i + 1} 张${props.itemNoun ?? ''}`}
                aria-pressed={i === props.selectedSlotIndex}
                onClick={() => props.onSelect(i)}
              >
                {slot.url ? (
                  <img src={slot.url} alt="" />
                ) : isFailed ? (
                  <span className={css.slotFailMark}>失败</span>
                ) : isRunning ? (
                  <LoaderCircle size={16} className={css.spin} />
                ) : (
                  <span className={css.slotWaitMark}>#{i + 1}</span>
                )}
                {slot.label ? <em className={css.slotTag}>{slot.label}</em> : null}
              </button>
              {isFailed && slot.redownloadAvailable && props.onRedownloadSlot ? (
                <button
                  type="button"
                  className={css.slotRedownloadMini}
                  data-redownload-slot={slot.id}
                  disabled={busySlot}
                  title="模型已出图，仅重拉原图链接（不重复扣费）"
                  onClick={() => props.onRedownloadSlot?.(slot.id)}
                >
                  <Download size={10} />{props.redownloadingId === slot.id ? '重下中' : '免费重下'}
                </button>
              ) : null}
              {isFailed && props.onRetrySlot ? (
                <button
                  type="button"
                  className={css.slotRetryMini}
                  data-retry-slot={slot.id}
                  disabled={busySlot}
                  title={slot.error || '仅重试这张失败图片'}
                  onClick={() => props.onRetrySlot?.(slot.id)}
                >
                  <RefreshCw size={10} />重试
                </button>
              ) : null}
            </div>
          )
        })}
      </div>

      <div className={css.slotMeta}>
        {active?.label ? <span className={css.metaPill}>{active.label}</span> : null}
        {active?.model ? (
          <span className={css.metaPill} data-slot-model-tag="">
            {active.model}{active.quality && active.quality !== 'auto' ? ` · ${active.quality.toUpperCase()}` : ''}{durSec ? ` · ${durSec}` : ''}
          </span>
        ) : null}
        {props.metaExtra}
      </div>
    </div>
  )
}

/** 绣绷 / 挂饰 / 皮革按需生成的轻量 Etsy 英文标题与 13 SEO 标签卡片（点击才生成，绝不自动扣费）。 */
export function CreativeListingPanel(props: {
  copy?: EtsyCopy
  loading: boolean
  error?: string
  disabled?: boolean
  onGenerate: () => void
}): React.JSX.Element {
  const [copiedKey, setCopiedKey] = useState('')

  const copyStr = async (key: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey(k => k === key ? '' : k), 1600)
    } catch { /* 剪贴板不可用 */ }
  }

  return (
    <section className={css.listingCard} data-creative-listing="" aria-label="Etsy 上架标题与标签">
      <div className={css.listingHead}>
        <strong><FileText size={14} />Etsy 英文标题与 13 标签（按需生成）</strong>
        <button
          type="button"
          className={css.listingBtn}
          data-generate-listing=""
          disabled={props.disabled || props.loading}
          onClick={props.onGenerate}
        >
          {props.loading
            ? <><LoaderCircle size={13} className={css.spin} />生成中…</>
            : <><Sparkles size={13} />{props.copy ? '重新生成标题与标签' : '一键生成英文标题与标签'}</>}
        </button>
      </div>

      {props.error ? <p className={css.listingErr} role="alert">{props.error}</p> : null}

      {props.copy ? (
        <div className={css.listingBody}>
          <div className={css.listingTitles}>
            {props.copy.titles.slice(0, 3).map((item, idx) => (
              <div key={idx} className={css.titleItem}>
                <div>
                  <strong>{item.title}</strong>
                  {item.titleZh ? <small>{item.titleZh}</small> : null}
                </div>
                <button type="button" onClick={() => { void copyStr(`t-${idx}`, item.title) }}>
                  {copiedKey === `t-${idx}` ? <><Check size={12} />已复制</> : <><Copy size={12} />复制</>}
                </button>
              </div>
            ))}
          </div>

          {props.copy.tags.length > 0 ? (
            <div className={css.tagBlock}>
              <div className={css.tagHead}>
                <span>SEO 标签（{props.copy.tags.length} 个）</span>
                <button type="button" onClick={() => { void copyStr('tags', props.copy!.tags.join(', ')) }}>
                  {copiedKey === 'tags' ? <><Check size={12} />已复制标签</> : <><Copy size={12} />复制全部标签</>}
                </button>
              </div>
              <div className={css.tagChips}>
                {props.copy.tags.map(tag => <span key={tag}>{tag}</span>)}
              </div>
            </div>
          ) : null}

          {props.copy.description ? (
            <details className={css.descDetails}>
              <summary>查看英文商品描述</summary>
              <p>{props.copy.description}</p>
              <button type="button" onClick={() => { void copyStr('desc', props.copy!.description) }}>
                {copiedKey === 'desc' ? '已复制描述' : '复制英文描述'}
              </button>
            </details>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
