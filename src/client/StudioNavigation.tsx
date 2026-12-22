import { useState } from 'react'
import { CircleDot, Download, Flower2, History, Plus, Shuffle, Spool, Square, Trash2 } from 'lucide-react'
import { LOCAL_STUDIO_PREVIEW, PLUGIN_VERSION } from '../protocol.ts'
import { AppUpdateButton } from './AppUpdateButton.tsx'
import type { StudioRecord, Workroom } from './creative-studio.ts'
import { CreationImageViewer } from './CreationImageViewer.tsx'
import { ImageDownloadLink } from './ImageDownloadLink.tsx'
import css from './studio-navigation.module.css'

const rooms = [
  { key: 'felt', label: '羊毛毡', Icon: Spool },
  { key: 'hoop', label: '绣绷', Icon: CircleDot },
  { key: 'reorder', label: '贴纸排版', Icon: Shuffle },
] as const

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
      {rooms.map(({ key, label, Icon }) => <button key={key} type="button" data-studio-tab={key}
        aria-pressed={props.selected === key} onClick={() => props.onSelect(key)}>
        <Icon size={16} strokeWidth={1.9} aria-hidden="true"/>{label}
        {props.running[key] && <i className={css.dot} title="有任务进行中" />}
      </button>)}
    </nav>
    <div className={css.tools}><AppUpdateButton /><button type="button" onClick={props.advanced}>高级工具</button></div>
  </header>
}

export function StudioShelf(props: {
  kind: 'hoop' | 'reorder'; items: StudioRecord[]; onOpen: (id: string) => void
  change: (action: 'cancel' | 'delete', id: string) => Promise<void>
}): React.JSX.Element {
  const [filter, setFilter] = useState(''), [error, setError] = useState('')
  const [preview, setPreview] = useState<{ item: StudioRecord; index: number }>()
  const hoop = props.kind === 'hoop'
  const filtered = props.items.filter(item => item.title.toLowerCase().includes(filter.trim().toLowerCase()))
  const change = async (item: StudioRecord): Promise<void> => {
    if (!window.confirm(item.pending ? '停止这项任务？已经提交给模型的请求可能已计费。' : '删除这条记录及其中的图片？删除后无法恢复。')) return
    setError('')
    try { await props.change(item.pending ? 'cancel' : 'delete', item.id) }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败') }
  }
  return <aside className={css.shelf} aria-label={hoop ? '绣绷档案' : '排序档案'} onWheel={event => event.stopPropagation()}>
    <div className={css.shelfTitle}><History size={15} /><strong>{hoop ? '我的绣绷' : 'AI 排版记录'}</strong><span>{props.items.length} 组</span></div>
    {hoop && <button type="button" className={css.new} disabled={props.items.some(item => item.pending)} onClick={() => { setFilter(''); props.onOpen('') }}><Plus size={15} />新建绣绷</button>}
    {props.items.length > 0 && <input type="search" placeholder="搜索记录" aria-label="搜索工作台记录" value={filter} onChange={event => setFilter(event.target.value)} />}
    {error && <div role="alert">{error}</div>}
    <div className={css.itemList}>
      {filtered.map(item => <div className={css.row} key={item.id}>
        <button type="button" className={css.entry} disabled={hoop ? props.items.some(row => row.pending) : !item.images.length}
          title={item.error || item.title} onClick={() => hoop ? props.onOpen(item.id) : setPreview({ item, index: 0 })}>
          {item.images[0] || item.subject ? <img loading="lazy" alt="" src={item.images[0]?.url || item.subject} /> : <span className={css.noPhoto}><CircleDot size={17}/></span>}
          <span><strong>{item.title}</strong><small>{new Date(item.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} · {item.pending ? '生成中' : item.images.length ? item.images.length + ' 张' : '未完成'}</small></span>
        </button>
        <div className={css.itemTools}>
          {item.images[0] && <ImageDownloadLink href={item.images[0].url} download={hoop ? '绣绷作品' : '排序结果'} title="下载第一张"><Download size={13}/></ImageDownloadLink>}
          <button type="button" title={item.pending ? '停止任务' : '删除记录'} aria-label={item.pending ? '停止任务' : '删除记录'} onClick={() => { void change(item) }}>{item.pending ? <Square size={12}/> : <Trash2 size={13}/>}</button>
        </div>
      </div>)}
      {!filtered.length && <p>{filter ? '没有匹配的记录' : hoop ? '生成的绣绷会保存在这里，点击记录可继续使用原来的选材。' : 'AI 重排结果会保存在这里。本机排版结果请直接下载。'}</p>}
    </div>
    {preview && <CreationImageViewer images={preview.item.images.map((image, i) => ({
      id: preview.item.id + '-' + i, title: preview.item.title, src: image.url, downloadName: '图片排序-' + (i + 1),
    }))} index={preview.index} onIndex={index => setPreview({ ...preview, index })} onClose={() => setPreview(undefined)} />}
  </aside>
}
