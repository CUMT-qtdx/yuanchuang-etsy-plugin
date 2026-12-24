import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Flower2, SlidersHorizontal } from 'lucide-react'
import type { CreationGroup } from '../etsy/types.ts'
import { LOCAL_STUDIO_PREVIEW, PLUGIN_VERSION } from '../protocol.ts'
import { STUDIO_MODULES, studioModuleMeta, type AuxiliaryWorkroomId, type WorkroomId } from '../studios/registry.ts'
import { AppUpdateButton } from './AppUpdateButton.tsx'
import type { StudioRecord, Workroom } from './creative-studio.ts'
import { CreationHistory, type HistoryRecordItem } from './CreationHistory.tsx'
import { EASTER_EGG_CONFIG } from './easter-eggs/easter-eggs.config.ts'
import { useEasterEggs } from './easter-eggs/EasterEggManager.tsx'
import { STUDIO_SHELF_ICONS } from './studio-shelf-icons.ts'
import css from './studio-navigation.module.css'

const groupPlaceholders: Record<AuxiliaryWorkroomId, string> = {
  hoop: '例如：宠物写实、卡通椭圆、裸框',
  reorder: '例如：哭泣猫、水豚、日常套图',
  charm: '例如：银饰蝴蝶结、水晶挂件、黑皮包',
  leather: '例如：行李牌、护照夹礼盒、多色合集',
}

interface DragState {
  id: WorkroomId
  pointerId: number
  startX: number
  startY: number
  x: number
  y: number
  offsetX: number
  offsetY: number
  active: boolean
}

export function StudioNavigation(props: {
  selected: Workroom
  order: readonly WorkroomId[]
  onSelect: (key: Workroom) => void
  onReorder: (nextOrder: WorkroomId[]) => void
  advanced: () => void
  running: Record<Workroom, number>
}): React.JSX.Element {
  const navRef = useRef<HTMLElement>(null)
  const itemRefs = useRef<Partial<Record<WorkroomId, HTMLButtonElement | null>>>({})
  const dragRef = useRef<DragState | null>(null)
  const orderRef = useRef<WorkroomId[]>([...props.order])
  const suppressClick = useRef(false)
  orderRef.current = [...props.order]

  const eggs = useEasterEggs()
  const logoClicksRef = useRef<number[]>([])
  const titleClicksRef = useRef<number[]>([])

  const [dragVisual, setDragVisual] = useState<{ id: WorkroomId; x: number; y: number }>()
  const [orderNotice, setOrderNotice] = useState('')
  const noticeTimer = useRef<number>()

  useEffect(() => () => { if (noticeTimer.current) window.clearTimeout(noticeTimer.current) }, [])

  // 彩蛋二触发：1.5 秒内连续点击品牌 Logo 图标 3 次召唤大熊店长（与标题文字区域完全分离）
  const handleLogoClick = (): void => {
    if (!eggs?.enabled) return
    const now = Date.now()
    const recent = [...logoClicksRef.current.filter(t => now - t <= EASTER_EGG_CONFIG.bearClickWindowMs), now]
    logoClicksRef.current = recent
    if (recent.length >= EASTER_EGG_CONFIG.bearClickCount) {
      logoClicksRef.current = []
      eggs.summonBear()
    }
  }

  // 彩蛋三触发：2 秒内连续点击顶部「元创 Etsy Studio」文字区域 5 次触发重力失控
  const handleTitleClick = (): void => {
    if (!eggs?.enabled) return
    const now = Date.now()
    const recent = [...titleClicksRef.current.filter(t => now - t <= EASTER_EGG_CONFIG.gravityClickWindowMs), now]
    titleClicksRef.current = recent
    if (recent.length >= EASTER_EGG_CONFIG.gravityClickCount) {
      titleClicksRef.current = []
      eggs.triggerGravity()
    }
  }

  const showNotice = (text: string): void => {
    setOrderNotice(text)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setOrderNotice(''), 2600)
  }

  const orderedModules = props.order
    .map(id => STUDIO_MODULES.find(item => item.id === id))
    .filter((item): item is NonNullable<typeof item> => !!item)

  const handlePointerDown = (id: WorkroomId, event: React.PointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      offsetX: event.clientX - (rect.left + rect.width / 2),
      offsetY: event.clientY - (rect.top + rect.height / 2),
      active: false,
    }
    const startOrder = [...orderRef.current]

    const onMove = (move: PointerEvent): void => {
      const state = dragRef.current
      if (!state || move.pointerId !== state.pointerId) return
      const dx = move.clientX - state.startX
      const dy = move.clientY - state.startY
      if (!state.active && Math.hypot(dx, dy) >= 6) {
        state.active = true
        suppressClick.current = true
        document.documentElement.style.setProperty('user-select', 'none')
        document.documentElement.style.setProperty('cursor', 'grabbing')
      }
      if (!state.active) return
      state.x = move.clientX
      state.y = move.clientY
      setDragVisual({ id: state.id, x: move.clientX - state.offsetX, y: move.clientY - state.offsetY })

      // 根据指针横向位置实时与相邻微缩物件交换槽位，呈现出“拿起并摆放”的手感。
      const curOrder = [...orderRef.current]
      const currentIdx = curOrder.indexOf(state.id)
      if (currentIdx < 0) return
      let targetIdx = currentIdx
      for (let i = 0; i < curOrder.length; i++) {
        const candidateId = curOrder[i]
        if (candidateId === state.id) continue
        const el = itemRefs.current[candidateId]
        if (!el) continue
        const box = el.getBoundingClientRect()
        const midX = box.left + box.width / 2
        if (i < currentIdx && move.clientX < midX) {
          targetIdx = i
          break
        }
        if (i > currentIdx && move.clientX > midX) {
          targetIdx = i
        }
      }
      if (targetIdx !== currentIdx) {
        curOrder.splice(currentIdx, 1)
        curOrder.splice(targetIdx, 0, state.id)
        orderRef.current = curOrder
        props.onReorder(curOrder)
      }
    }

    const onUp = (up: PointerEvent): void => {
      const state = dragRef.current
      if (!state || up.pointerId !== state.pointerId) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.style.removeProperty('user-select')
      document.documentElement.style.removeProperty('cursor')
      const wasDragging = state.active
      dragRef.current = null
      setDragVisual(undefined)
      if (wasDragging) {
        const finalOrder = orderRef.current
        const changed = finalOrder.some((item, idx) => item !== startOrder[idx])
        if (changed) {
          const firstMeta = studioModuleMeta(finalOrder[0]!)
          showNotice(`顺序已保存 · 下次默认打开「${firstMeta.label}」`)
        }
        window.setTimeout(() => { suppressClick.current = false }, 50)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const moveByKeyboard = (id: WorkroomId, delta: -1 | 1): void => {
    const next = [...orderRef.current]
    const idx = next.indexOf(id)
    const target = idx + delta
    if (idx < 0 || target < 0 || target >= next.length) return
    next.splice(idx, 1)
    next.splice(target, 0, id)
    props.onReorder(next)
    const firstMeta = studioModuleMeta(next[0]!)
    showNotice(`顺序已保存 · 下次默认打开「${firstMeta.label}」`)
  }

  return <header className={css.header}>
    <div className={css.identity}>
      <span className={css.mark} data-studio-logo="" onClick={handleLogoClick} aria-hidden="true"><Flower2 size={22} strokeWidth={1.7} /></span>
      <div>
        <strong className={css.brandTitle} data-studio-title-trigger="" onClick={handleTitleClick}>元创 Etsy Studio</strong>
        <div className={css.version}>
          <span data-studio-version="">{PLUGIN_VERSION}</span>
          {LOCAL_STUDIO_PREVIEW && <span>本地测试</span>}
        </div>
      </div>
    </div>

    <div className={css.shelfWrap}>
      <nav ref={navRef} className={css.shelfNav} aria-label="切换工作台" data-studio-shelf-nav="">
        <div className={css.shelfRail} aria-hidden="true" />
        <div className={css.shelfItems}>
          {orderedModules.map((room, idx) => {
            const active = props.selected === room.id
            const count = props.running[room.id] ?? 0
            const lifted = dragVisual?.id === room.id
            return <button
              key={room.id}
              ref={el => { itemRefs.current[room.id] = el }}
              type="button"
              className={css.shelfItem}
              data-studio-tab={room.id}
              data-shelf-index={idx}
              data-dragging={lifted ? 'true' : undefined}
              title={`${room.label}${idx === 0 ? '（当前默认首页）' : ''} · 按住拖动可拿起摆放排序`}
              aria-pressed={active}
              onPointerDown={event => handlePointerDown(room.id, event)}
              onClick={() => {
                if (suppressClick.current) return
                props.onSelect(room.id)
              }}
              onKeyDown={event => {
                if (event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); moveByKeyboard(room.id, -1) }
                else if (event.altKey && event.key === 'ArrowRight') { event.preventDefault(); moveByKeyboard(room.id, 1) }
              }}
            >
              <span className={css.artifactWrap} aria-hidden="true">
                <img className={css.artifactImg} src={STUDIO_SHELF_ICONS[room.id]} alt="" draggable={false} />
                <i className={css.contactShadow} />
                {count > 0 && (
                  <span className={count > 1 ? css.runCount : css.dot} title={`正在运行 ${count} 个并发任务`}>
                    {count > 1 ? count : ''}
                  </span>
                )}
              </span>
              <span className={css.shelfLabel}>
                <span className={css.labelText}>{room.label}</span>
                {active && <i className={css.activeDot} aria-hidden="true" />}
              </span>
            </button>
          })}
        </div>
      </nav>
      {orderNotice ? <div className={css.orderToast} role="status">{orderNotice}</div> : null}
    </div>

    <div className={css.tools}>
      <AppUpdateButton />
      <button type="button" className={css.toolBtn} onClick={props.advanced}>
        <SlidersHorizontal size={14} aria-hidden="true" />高级工具
      </button>
    </div>

    {dragVisual && createPortal(
      <div className={css.dragGhost} style={{ left: dragVisual.x, top: dragVisual.y }} aria-hidden="true">
        <img src={STUDIO_SHELF_ICONS[dragVisual.id]} alt="" />
        <span>{studioModuleMeta(dragVisual.id).label}</span>
      </div>,
      document.body,
    )}
  </header>
}

export function StudioShelf(props: {
  kind: AuxiliaryWorkroomId
  items: StudioRecord[]
  groups: CreationGroup[]
  selectedId: string
  notice?: string
  onOpen: (id: string) => void
  onDelete: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
  onRename: (id: string, name: string) => Promise<void>
  onCreateGroup: (name: string) => Promise<CreationGroup[]>
  onRenameGroup: (groupId: string, name: string) => Promise<CreationGroup[]>
  onDeleteGroup: (groupId: string) => Promise<CreationGroup[]>
  onMoveGroup: (id: string, groupId: string) => Promise<void>
}): React.JSX.Element {
  const meta = studioModuleMeta(props.kind)

  const historyItems: HistoryRecordItem[] = props.items.map(item => {
    const time = new Date(item.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    const badge = item.pending ? (item.queuedOnly ? '排队中' : '生成中') : item.images.length ? `${item.images.length}图` : '未完成'
    const tooltip = `${item.title}\n${item.pending ? (item.queuedOnly ? '队列排队中' : '生成中') : `${item.images.length} 张图片`} · ${time}${item.error ? `\n${item.error}` : ''}`
    return {
      id: item.id,
      title: item.title,
      renameValue: item.title,
      createdAt: item.createdAt,
      groupId: item.groupId,
      imageCount: item.images.length,
      thumbUrl: item.images[0]?.url ?? item.subject,
      badge,
      tooltip,
      active: item.pending,
    }
  })

  // 允许在任务后台运行时随时点击「+ 新创作」创建并发任务，或自由切换浏览任意进行中/已完成记录。
  const handleSelect = (id: string): void => {
    if (!id) {
      props.onOpen('')
      return
    }
    if (!props.items.some(item => item.id === id)) return
    props.onOpen(id)
  }

  return <CreationHistory
    scope={props.kind}
    heading={meta.shelfTitle}
    ariaLabel={meta.shelfAriaLabel}
    searchPlaceholder="搜索创作名称"
    emptyText={meta.emptyHint}
    groupPlaceholder={groupPlaceholders[props.kind]}
    deleteDescription={item => `将永久清理本组 ${item.imageCount} 张图片及参考图记录。删除后无法撤销。`}
    items={historyItems}
    groups={props.groups}
    selectedId={props.selectedId}
    disabled={false}
    newDisabled={false}
    notice={props.notice}
    onSelect={handleSelect}
    onDelete={props.onDelete}
    onCancel={props.onCancel}
    onRename={props.onRename}
    onCreateGroup={props.onCreateGroup}
    onRenameGroup={props.onRenameGroup}
    onDeleteGroup={props.onDeleteGroup}
    onMoveGroup={props.onMoveGroup}
  />
}
