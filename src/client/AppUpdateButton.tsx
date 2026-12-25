import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PLUGIN_VERSION, UPDATE_API, type UpdateInfo, type UpdateProgress } from '../protocol.ts'
import type { WorkroomId } from '../studios/registry.ts'
import { etsyCall } from './etsy-api.ts'
import css from './app-update.module.css'
import { renderMarkdown } from './markdown.tsx'

interface RulePackRow {
  workroom: WorkroomId
  label: string
  moduleVersion: string
  builtinRuleVersion: string
  activeRuleVersion: string
  source: 'builtin' | 'hot-updated'
  summary: string
  remoteRuleVersion?: string
  updateAvailable: boolean
}

const AUTO_OPEN_KEY = 'dsh-imagegen:update-auto-opened-version'
const autoOpenedInSession = new Set<string>()

/** 记录每个新版本是否已自动弹出过更新窗口，保证同一新版本仅首次自动提示一次。 */
export function shouldAutoOpenUpdatePopover(version: string): boolean {
  const key = version.trim()
  if (!key || autoOpenedInSession.has(key)) return false
  try {
    if (window.localStorage.getItem(AUTO_OPEN_KEY) === key) {
      autoOpenedInSession.add(key)
      return false
    }
    window.localStorage.setItem(AUTO_OPEN_KEY, key)
  } catch {
    // 受限存储环境退回本次会话内去重，不阻断提示展示。
  }
  autoOpenedInSession.add(key)
  return true
}

async function post<T>(url: string, body: unknown = {}): Promise<T> {
  const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const value = await response.json() as T & { ok?: boolean; message?: string }
  if (!response.ok || value.ok !== true) throw new Error(value.message || `更新请求失败（HTTP ${response.status}）`)
  return value
}

export function AppUpdateButton(): React.JSX.Element {
  const [info, setInfo] = useState<UpdateInfo>()
  const [progress, setProgress] = useState<UpdateProgress>()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(false)
  const [rulePacks, setRulePacks] = useState<RulePackRow[]>([])
  const [ruleBusy, setRuleBusy] = useState(false)
  const [ruleNotice, setRuleNotice] = useState('')
  const [ruleOpen, setRuleOpen] = useState(false)
  const live = useRef(true)

  const loadRulePacks = useCallback(async (remote = false): Promise<void> => {
    setRuleBusy(true)
    if (remote) {
      setRuleOpen(true)
      setRuleNotice('正在检查并同步最新提示词规则…')
    }
    try {
      const res = await etsyCall<{
        items: RulePackRow[]
        updated?: Array<{ workroom: WorkroomId; label: string; ruleVersion: string; summary: string }>
      }>(remote ? 'rule-packs-check' : 'rule-packs-status')
      if (live.current && Array.isArray(res?.items)) {
        setRulePacks(res.items)
        if (remote) {
          const updated = Array.isArray(res.updated) ? res.updated : []
          if (updated.length > 0) {
            const detail = updated.map(u => `${u.label}（${u.ruleVersion}）`).join('、')
            setRuleNotice(`✓ ${detail} 已完成规则更新，立即生效（无需重启）`)
          } else {
            const avail = res.items.filter(item => item.updateAvailable)
            if (avail.length > 0) {
              setRuleNotice(`发现 ${avail.length} 个工作台规则包可更新`)
            } else {
              setRuleNotice('✓ 全部 5 个工作台规则已是最新（启动时自动静默同步，无需重启）')
            }
          }
        }
      }
    } catch (caught) {
      if (live.current && remote) {
        const msg = caught instanceof Error ? caught.message : ''
        setRuleNotice(msg ? `暂未连上规则更新源（${msg}），当前内置规则正常使用` : '暂未连上规则更新源，当前内置规则正常使用')
      }
    } finally {
      if (live.current) setRuleBusy(false)
    }
  }, [])

  const applyPack = async (workroom: WorkroomId): Promise<void> => {
    setRuleBusy(true); setRuleNotice('')
    try {
      const res = await etsyCall<{ items: RulePackRow[] }>('rule-packs-apply', { workroom })
      if (live.current) {
        setRulePacks(res.items)
        setRuleNotice('已热更新该工作台提示词规则，下次出图立即生效（无需重启）')
      }
    } catch (caught) {
      if (live.current) setRuleNotice(caught instanceof Error ? caught.message : '规则包更新失败')
    } finally {
      if (live.current) setRuleBusy(false)
    }
  }

  const resetPack = async (workroom: WorkroomId): Promise<void> => {
    setRuleBusy(true); setRuleNotice('')
    try {
      const res = await etsyCall<{ items: RulePackRow[] }>('rule-packs-reset', { workroom })
      if (live.current) {
        setRulePacks(res.items)
        setRuleNotice('已还原为安装包内置默认规则')
      }
    } catch (caught) {
      if (live.current) setRuleNotice(caught instanceof Error ? caught.message : '还原失败')
    } finally {
      if (live.current) setRuleBusy(false)
    }
  }

  useEffect(() => {
    if (open && rulePacks.length === 0) void loadRulePacks(false)
  }, [open, rulePacks.length, loadRulePacks])
  const autoApply = useRef(false)
  const applying = useRef(false)
  const shownFailure = useRef<number>()

  const check = async (manual = false): Promise<void> => {
    if (checking) return
    setChecking(true)
    if (manual) { setOpen(true); setMessage('') }
    try {
      const result = await post<{ ok: true; update: UpdateInfo }>(UPDATE_API.check, { force: manual })
      if (live.current) {
        setInfo(result.update)
        if (result.update.updateAvailable && result.update.latestVersion) {
          if (shouldAutoOpenUpdatePopover(result.update.latestVersion)) setOpen(true)
        } else if (manual) {
          setMessage('当前已是最新版本')
        }
      }
    } catch (error) {
      if (manual && live.current) setMessage(error instanceof Error ? error.message : '检查失败，请稍后重试')
    } finally {
      if (live.current) setChecking(false)
    }
  }

  const status = async (): Promise<void> => {
    try {
      const result = await post<{ ok: true; progress: UpdateProgress }>(UPDATE_API.status)
      if (live.current) {
        if (result.progress.phase === 'failed') {
          autoApply.current = false
          applying.current = false
          setBusy(false)
          if (shownFailure.current !== result.progress.updatedAt) {
            shownFailure.current = result.progress.updatedAt
            setOpen(true)
          }
        }
        setProgress(result.progress)
      }
    } catch { /* 退出和重启期间连接暂时断开，等待应用重新打开。 */ }
  }

  const applyUpdate = useCallback(async (version: string): Promise<void> => {
    if (applying.current) return
    applying.current = true
    setBusy(true)
    setMessage('')
    try {
      await post(UPDATE_API.apply, { version })
      if (live.current) {
        setProgress(previous => ({
          ...(previous || { receivedBytes: 0, totalBytes: 0 }),
          phase: 'restarting',
          version,
          updatedAt: Date.now(),
          message: '正在退出 DSH 并安装新版，请稍候',
        }))
      }
    } catch (error) {
      if (live.current) {
        setMessage(error instanceof Error ? error.message : '更新未开始')
        setBusy(false)
      }
      applying.current = false
    }
  }, [])

  useEffect(() => {
    live.current = true
    void check()
    void status()
    const interval = window.setInterval(() => { void check() }, 15 * 60_000)
    return () => { live.current = false; window.clearInterval(interval) }
  }, [])

  useEffect(() => {
    if (!progress || !['downloading', 'restarting', 'installing'].includes(progress.phase)) return
    const timer = window.setInterval(() => { void status() }, 500)
    return () => window.clearInterval(timer)
  }, [progress?.phase])

  // 点击「立即更新」后，下载校验通过且弹窗仍打开时自动进入安装重启。
  useEffect(() => {
    if (!autoApply.current || !open || !info?.updateAvailable || !info.latestVersion) return
    if (progress?.phase !== 'ready' || progress.version !== info.latestVersion) return
    autoApply.current = false
    void applyUpdate(info.latestVersion)
  }, [progress?.phase, progress?.version, info?.updateAvailable, info?.latestVersion, open, applyUpdate])

  const locking = progress?.phase === 'restarting' || progress?.phase === 'installing'
  const dismiss = useCallback((): void => {
    if (locking) return
    // 用户点击取消离开弹窗时，取消待执行的自动重启，避免后台突然退出。
    autoApply.current = false
    setOpen(false)
  }, [locking])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); dismiss() }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, dismiss])

  const updateNow = async (): Promise<void> => {
    if (!info?.updateAvailable || !info.latestVersion || busy || locking) return
    if (progress?.phase === 'ready' && progress.version === info.latestVersion) {
      await applyUpdate(info.latestVersion)
      return
    }
    autoApply.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await post<{ ok: true; progress: UpdateProgress }>(UPDATE_API.download, { version: info.latestVersion })
      if (live.current) {
        if (result.progress.phase === 'failed') autoApply.current = false
        setProgress(result.progress)
      }
    } catch (error) {
      autoApply.current = false
      if (live.current) setMessage(error instanceof Error ? error.message : '下载失败')
    } finally {
      if (live.current && !applying.current) setBusy(false)
    }
  }

  const active = progress && ['downloading', 'restarting', 'installing'].includes(progress.phase)
  const percent = progress?.totalBytes ? Math.min(100, Math.floor(progress.receivedBytes / progress.totalBytes * 100)) : 0
  const hasUpdate = !!info?.updateAvailable
  const primaryLabel = locking
    ? '正在更新…'
    : progress?.phase === 'downloading'
      ? `正在下载 ${percent}%`
      : busy
        ? '正在准备…'
        : '立即更新'

  const modal = open && typeof document !== 'undefined' ? createPortal(
    <div className={css.backdrop} onClick={event => { if (event.target === event.currentTarget) dismiss() }}>
      <section className={css.modal} role="dialog" aria-modal="true" aria-labelledby="app-update-dialog-title">
        <div className={css.head}>
          <div className={css.titleGroup}>
            {hasUpdate ? <span className={css.badge}>新版本可用</span> : null}
            <h3 id="app-update-dialog-title">{hasUpdate ? `发现新版本 ${info!.latestVersion}` : '插件更新'}</h3>
          </div>
          <button type="button" className={css.close} disabled={locking} onClick={dismiss} aria-label="关闭更新面板">×</button>
        </div>
        <p className={css.versionLine}>
          当前版本 <b>{PLUGIN_VERSION}</b>
          {hasUpdate ? <> → <b className={css.newVersion}>{info!.latestVersion}</b></> : null}
        </p>
        {info?.releaseNotes ? <div className={css.notes} aria-label="更新内容">{renderMarkdown(info.releaseNotes)}</div> : null}
        {progress?.phase === 'downloading' ? (
          <div className={css.progressBox}>
            <progress aria-label="更新下载进度" max={100} value={percent} />
            <small>正在下载 {percent}% · {(progress.receivedBytes / 1048576).toFixed(1)} / {(progress.totalBytes / 1048576).toFixed(1)} MB{autoApply.current ? '（完成后将自动重启更新）' : ''}</small>
          </div>
        ) : null}
        {progress && progress.phase !== 'idle' ? (
          <p className={css.status} role="status" data-error={progress.phase === 'failed' ? 'true' : undefined}>{progress.message}</p>
        ) : null}
        {message ? <p className={css.status} role="status" data-error={hasUpdate ? 'true' : undefined}>{message}</p> : null}
        {progress?.phase === 'failed' ? <p>若重启后仍是旧版，请从「应用 → 退出」完全退出，再运行
          <a href="https://github.com/CUMT-qtdx/yuanchuang-etsy-plugin/releases/latest" target="_blank" rel="noreferrer">最新安装包</a>。
        </p> : null}
        <details
          className={css.rulePacksBox}
          data-rule-packs-panel=""
          open={ruleOpen}
          onToggle={event => setRuleOpen(event.currentTarget.open)}
        >
          <summary>
            <span>五工作台提示词规则包（免重启自动热更）</span>
            <button
              type="button"
              className={css.ruleCheckBtn}
              disabled={ruleBusy}
              onClick={event => { event.preventDefault(); event.stopPropagation(); void loadRulePacks(true) }}
            >
              {ruleBusy ? '检查中…' : '检查规则更新'}
            </button>
          </summary>
          {ruleNotice ? <p className={css.ruleNotice} role="status">{ruleNotice}</p> : null}
          <div className={css.ruleList}>
            {rulePacks.map(item => (
              <div key={item.workroom} className={css.ruleRow} data-rule-workroom={item.workroom}>
                <div className={css.ruleInfo}>
                  <strong>{item.label}</strong>
                  <small>{item.activeRuleVersion}{item.source === 'hot-updated' ? ' · 已热更' : ' · 内置'}</small>
                </div>
                <div className={css.ruleBtns}>
                  {item.updateAvailable ? (
                    <button type="button" disabled={ruleBusy} onClick={() => { void applyPack(item.workroom) }}>
                      更新至 {item.remoteRuleVersion}
                    </button>
                  ) : null}
                  {item.source === 'hot-updated' ? (
                    <button type="button" disabled={ruleBusy} onClick={() => { void resetPack(item.workroom) }}>
                      还原内置
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </details>
        <div className={css.actions}>
          <button type="button" className={css.cancelBtn} disabled={locking} onClick={dismiss}>{hasUpdate ? '取消' : '关闭'}</button>
          {hasUpdate
            ? <button type="button" className={css.primary} disabled={busy || !!active} onClick={() => { void updateNow() }}>{primaryLabel}</button>
            : <button type="button" className={css.primary} disabled={checking || !!active} onClick={() => { void check(true) }}>{checking ? '正在检查…' : '检查最新版'}</button>}
        </div>
      </section>
    </div>,
    document.body,
  ) : null

  return <div className={css.root} data-app-update="">
    <button type="button" className={css.trigger} data-new={hasUpdate ? 'true' : undefined} onClick={() => { setOpen(value => !value); if (!info && !checking) void check() }} aria-expanded={open} aria-label="插件更新">
      {active ? progress.phase === 'downloading' ? `下载更新 ${percent}%` : '正在更新…' : hasUpdate ? `发现新版 ${info!.latestVersion}` : '检查更新'}
    </button>
    {modal}
  </div>
}
