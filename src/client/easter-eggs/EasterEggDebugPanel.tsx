import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Bug, Sparkles, X } from 'lucide-react'
import { GenerationProgress } from '../GenerationProgress.tsx'
import { useEasterEggs } from './EasterEggManager.tsx'
import { HOLIDAY_THEMES, type HolidayThemeId } from './HolidayManager.ts'
import type { ProgressThemeId } from '../generation-progress-themes.ts'
import css from './easter-eggs.module.css'

/**
 * 仅本地测试 / 开发模式可见的彩蛋调试面板（正式对外版本自动隐藏）。
 * 支持一键触发所有彩蛋状态、联动剧情、节日皮肤，并内置零额度消耗的模拟进度条舞台供实时验收。
 */
export function EasterEggDebugPanel(props: { activeTheme?: ProgressThemeId }): React.JSX.Element | null {
  const eggs = useEasterEggs()
  const [open, setOpen] = useState(false)
  const [simVisible, setSimVisible] = useState(false)
  const [simPercent, setSimPercent] = useState(57)

  if (!eggs || !eggs.debugAvailable || typeof document === 'undefined') return null

  const ensureSimAndDispatch = (cmd: 'appear' | 'walk' | 'sleep' | 'wake' | 'flee'): void => {
    setSimVisible(true)
    window.setTimeout(() => eggs.dispatchCatCommand(cmd), 60)
  }

  return createPortal(
    <div className={css.debugRoot} data-easter-debug="">
      {simVisible ? (
        <div className={css.debugSimStage}>
          <div className={css.debugSimHead}>
            <span>模拟进度条舞台（零额度消耗）</span>
            <button type="button" onClick={() => setSimVisible(false)} aria-label="关闭模拟舞台"><X size={13} /></button>
          </div>
          <GenerationProgress
            theme={props.activeTheme ?? 'wool'}
            layout="horizontal"
            mode="felt"
            phase={simPercent >= 100 ? 'completed' : simPercent >= 85 ? 'fetching' : simPercent >= 35 ? 'generating' : simPercent >= 15 ? 'analyzing' : 'submitted'}
            status={simPercent >= 100 ? 'completed' : 'running'}
            runKey="__debug_cat__"
            title="调试模拟任务 · 进度条彩蛋预览"
            badge="本地模拟"
            percent={simPercent}
            estimated={false}
          />
          <div className={css.debugPctRow}>
            {[0, 22, 57, 90, 100].map(p => (
              <button key={p} type="button" aria-pressed={simPercent === p} onClick={() => setSimPercent(p)}>{p}%</button>
            ))}
          </div>
        </div>
      ) : null}

      {open ? (
        <section className={css.debugPanel} aria-label="彩蛋调试面板">
          <div className={css.debugHead}>
            <strong><Sparkles size={13} />彩蛋调试面板（本地测试）</strong>
            <button type="button" onClick={() => setOpen(false)} aria-label="收起调试面板"><X size={14} /></button>
          </div>

          <div className={css.debugRow}>
            <label className={css.debugSwitch}>
              <input type="checkbox" checked={eggs.enabled} onChange={e => eggs.setEnabled(e.target.checked)} />
              <span>工作室彩蛋总开关</span>
            </label>
          </div>

          <div className={css.debugGroup}>
            <small>奶橘猫（进度条）</small>
            <div className={css.debugBtns}>
              <button type="button" onClick={() => ensureSimAndDispatch('appear')}>小猫出现</button>
              <button type="button" onClick={() => ensureSimAndDispatch('walk')}>小猫散步</button>
              <button type="button" onClick={() => ensureSimAndDispatch('sleep')}>小猫睡觉</button>
              <button type="button" onClick={() => ensureSimAndDispatch('wake')}>小猫惊醒</button>
              <button type="button" onClick={() => ensureSimAndDispatch('flee')}>小猫逃跑</button>
            </div>
          </div>

          <div className={css.debugGroup}>
            <small>小熊 & 联动 & 重力</small>
            <div className={css.debugBtns}>
              <button type="button" onClick={() => eggs.summonBear()}>小熊出现</button>
              <button type="button" onClick={() => eggs.cycleBearDialogue()}>切换文案</button>
              <button type="button" onClick={() => { setSimVisible(true); window.setTimeout(() => eggs.triggerLinkageDemo(), 120) }}>小熊抓猫联动</button>
              <button type="button" onClick={() => eggs.triggerGravity()}>重力失控</button>
            </div>
          </div>

          <div className={css.debugGroup}>
            <small>节日模式</small>
            <div className={css.debugHolidayRow}>
              <select
                aria-label="节日模式"
                value={eggs.holidayOverride}
                onChange={e => eggs.setHolidayOverride(e.target.value as HolidayThemeId | 'auto')}
              >
                <option value="auto">自动按日期</option>
                {(Object.keys(HOLIDAY_THEMES) as HolidayThemeId[]).map(id => (
                  <option key={id} value={id}>{HOLIDAY_THEMES[id].label}</option>
                ))}
              </select>
              <button type="button" onClick={() => eggs.forceSnowDemo()}>飘雪演示</button>
            </div>
          </div>

          <div className={css.debugFoot}>
            <button type="button" className={css.clearBtn} onClick={() => { eggs.clearAllEggs(); setSimVisible(false) }}>
              清除所有彩蛋
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          className={css.debugFab}
          data-easter-debug-toggle=""
          title="仅本地测试版可见：打开彩蛋调试面板"
          onClick={() => setOpen(true)}
        >
          <Bug size={13} />彩蛋调试
        </button>
      )}
    </div>,
    document.body,
  )
}
