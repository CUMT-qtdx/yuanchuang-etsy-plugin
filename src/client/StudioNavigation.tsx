import { useState } from 'react'
import { CircleDot, Flower2, Gem, Shuffle, Spool } from 'lucide-react'
import type { CreationGroup } from '../etsy/types.ts'
import { LOCAL_STUDIO_PREVIEW, PLUGIN_VERSION } from '../protocol.ts'
import { STUDIO_MODULES, studioModuleMeta, type AuxiliaryWorkroomId, type WorkroomId } from '../studios/registry.ts'
import { AppUpdateButton } from './AppUpdateButton.tsx'
import type { StudioRecord, Workroom } from './creative-studio.ts'
import { CreationHistory, type HistoryRecordItem } from './CreationHistory.tsx'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import css from './studio-navigation.module.css'

const roomIcons: Record<WorkroomId, typeof Spool> = {
  felt: Spool,
  hoop: CircleDot,
  reorder: Shuffle,
  charm: Gem,
}

const groupPlaceholders: Record<AuxiliaryWorkroomId, string> = {
  hoop: '例如：宠物写实、卡通椭圆、裸框',
  reorder: '例如：哭泣猫、水豚、日常套图',
  charm: '例如：银饰蝴蝶结、水晶挂件、黑皮包',
}

export function StudioNavigation(props: {
  selected: Workroom; onSelect: (key: Workroom) => void; advanced: () => void
  running: Record<Workroom, boolean>
}): React.JSX.Element {
  return <header className={css.header}>
    <div className={css.identity}>
      <span className={css.mark} aria-hidden="true"><Flower2 size={24} strokeWidth={1.6} /></span>
      <div><strong>元创 Etsy Studio</strong><div className={css.version}><span data-studio-version="">{PLUGIN_VERSION}</span>{LOCAL_STUDIO_PREVIEW && <span>本地测试</span>}</div></div>
    </div>
    <nav className={css.tabs} aria-label="切换工作台">
      {STUDIO_MODULES.map(room => {
        const Icon = roomIcons[room.id]
        return <button key={room.id} type="button" data-studio-tab={room.id}
          title={`${room.label} · 模块 v${room.moduleVersion}`}
          aria-pressed={props.selected === room.id} onClick={() => props.onSelect(room.id)}>
          <Icon size={16} strokeWidth={1.9} aria-hidden="true"/>{room.label}
          {props.running[room.id] && <i className={css.dot} title="有任务进行中" />}
        </button>
      })}
    </nav>
    <div className={css.tools}><AppUpdateButton /><button type="button" onClick={props.advanced}>高级工具</button></div>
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
  const [preview, setPreview] = useState<{ item: StudioRecord; index: number }>()
  const meta = studioModuleMeta(props.kind)
  const reopenInStudio = props.kind === 'hoop' || props.kind === 'charm'
  const hasPending = props.items.some(item => item.pending)

  const historyItems: HistoryRecordItem[] = props.items.map(item => {
    const time = new Date(item.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    const badge = item.pending ? '生成中' : item.images.length ? `${item.images.length}图` : '未完成'
    const tooltip = `${item.title}\n${item.pending ? '生成中' : `${item.images.length} 张图片`} · ${time}${item.error ? `\n${item.error}` : ''}`
    return {
      id: item.id,
      title: item.title,
      renameValue: item.title,
      createdAt: item.createdAt,
      groupId: item.groupId,
      imageCount: item.images.length,
      badge,
      tooltip,
      active: item.pending,
    }
  })

  const handleSelect = (id: string): void => {
    if (!id) {
      if (!hasPending) props.onOpen('')
      return
    }
    const target = props.items.find(item => item.id === id)
    if (!target) return
    if (reopenInStudio) {
      if (!hasPending) props.onOpen(id)
    } else if (target.images.length > 0) {
      setPreview({ item: target, index: 0 })
    }
  }

  return <>
    <CreationHistory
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
      newDisabled={hasPending}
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
    {preview && <CreationImageViewer images={preview.item.images.map((image, i) => ({
      id: preview.item.id + '-' + i, title: preview.item.title, src: image.url, downloadName: meta.downloadPrefix + '-' + (i + 1),
    }))} index={preview.index} onIndex={index => setPreview({ ...preview, index })} onClose={() => setPreview(undefined)} />}
  </>
}
