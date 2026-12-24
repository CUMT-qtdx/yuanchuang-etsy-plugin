import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EASTER_EGG_CONFIG } from './easter-eggs.config.ts'
import { useReducedMotion, useSpriteFrame } from './AnimationController.ts'
import { useEasterEggs } from './EasterEggManager.tsx'
import { BEAR_SPRITES, BEAR_XMAS_SPRITES, FX_SPRITES, type BearAnimState } from './sprite-assets.ts'
import css from './easter-eggs.module.css'

const BEAR_FPS: Record<BearAnimState, number> = {
  peek: 5,
  idle: 2,
  blink: 5,
  wave: 7,
  talk: 8,
  laugh: 8,
  shakeHead: 6,
  exit: 5,
}

interface Snowflake {
  id: number
  left: number
  delay: number
  duration: number
  size: number
}

export function BearCharacter(): React.JSX.Element | null {
  const eggs = useEasterEggs()
  const reduced = useReducedMotion()

  const [rendered, setRendered] = useState(false)
  const [anim, setAnim] = useState<BearAnimState>('peek')
  const [typedText, setTypedText] = useState('')
  const [snowflakes, setSnowflakes] = useState<Snowflake[]>([])
  const [linkageAnchor, setLinkageAnchor] = useState<{ left: number; top: number } | null>(null)

  const idleTimerRef = useRef<number>()
  const phaseTimerRef = useRef<number>()
  const typeTimerRef = useRef<number>()
  const exitTimerRef = useRef<number>()
  const lastSnowSeqRef = useRef(0)

  const clearTimers = (): void => {
    if (idleTimerRef.current) { window.clearTimeout(idleTimerRef.current); idleTimerRef.current = undefined }
    if (phaseTimerRef.current) { window.clearTimeout(phaseTimerRef.current); phaseTimerRef.current = undefined }
    if (typeTimerRef.current) { window.clearInterval(typeTimerRef.current); typeTimerRef.current = undefined }
    if (exitTimerRef.current) { window.clearTimeout(exitTimerRef.current); exitTimerRef.current = undefined }
  }

  const startAutoDismissTimer = (): void => {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current)
    idleTimerRef.current = window.setTimeout(() => {
      setAnim('wave')
      phaseTimerRef.current = window.setTimeout(() => {
        setAnim('exit')
        exitTimerRef.current = window.setTimeout(() => {
          setRendered(false)
          eggs?.dismissBear()
        }, 420)
      }, 750)
    }, EASTER_EGG_CONFIG.bearIdleDismissMs)
  }

  // 监听小熊召唤与切换对话事件
  useEffect(() => {
    if (!eggs || !eggs.enabled) {
      clearTimers()
      setRendered(false)
      setLinkageAnchor(null)
      return
    }
    const { visible, dialogue, mood, seq } = eggs.bear
    if (!visible) {
      if (rendered) {
        clearTimers()
        setAnim('exit')
        exitTimerRef.current = window.setTimeout(() => { setRendered(false); setLinkageAnchor(null) }, 380)
      }
      return
    }

    // 抓猫联动时直接贴靠在正在睡觉的小猫所在进度条右侧边缘，避免一左一右隔太远失去互动感
    if (mood === 'linkage' && typeof document !== 'undefined') {
      const catEl = document.querySelector('[data-easter-cat]')
      const barEl = catEl?.closest('[data-generation-progress]') ?? document.querySelector('[data-generation-progress]')
      if (barEl) {
        const rect = barEl.getBoundingClientRect()
        if (rect.width > 80 && rect.height > 40) {
          const left = Math.max(120, Math.min(window.innerWidth - 122, Math.round(rect.right - 92)))
          const top = Math.max(132, Math.min(window.innerHeight - 16, Math.round(rect.bottom + 8)))
          setLinkageAnchor({ left, top })
        } else {
          setLinkageAnchor(null)
        }
      } else {
        setLinkageAnchor(null)
      }
    } else {
      setLinkageAnchor(null)
    }

    clearTimers()
    const wasHidden = !rendered
    setRendered(true)

    // 打字机效果展示对话气泡
    if (reduced) {
      setTypedText(dialogue)
    } else {
      setTypedText('')
      const chars = Array.from(dialogue)
      let i = 0
      typeTimerRef.current = window.setInterval(() => {
        i++
        setTypedText(chars.slice(0, i).join(''))
        if (i >= chars.length && typeTimerRef.current) {
          window.clearInterval(typeTimerRef.current)
          typeTimerRef.current = undefined
        }
      }, 36)
    }

    if (mood === 'linkage') {
      // 联动剧情：先探出头看向睡觉小猫说话，待小猫逃走后无奈摇头！
      setAnim(wasHidden ? 'peek' : 'talk')
      phaseTimerRef.current = window.setTimeout(() => {
        setAnim('talk')
        phaseTimerRef.current = window.setTimeout(() => {
          setAnim('shakeHead')
          phaseTimerRef.current = window.setTimeout(() => {
            setAnim('idle')
          }, 1800)
        }, 1250)
      }, wasHidden ? 460 : 80)
    } else if (wasHidden) {
      setAnim('peek')
      phaseTimerRef.current = window.setTimeout(() => {
        setAnim('wave')
        phaseTimerRef.current = window.setTimeout(() => {
          setAnim('talk')
          phaseTimerRef.current = window.setTimeout(() => {
            setAnim('idle')
          }, 1200)
        }, 720)
      }, 520)
    } else {
      setAnim(seq % 3 === 0 ? 'laugh' : 'talk')
      phaseTimerRef.current = window.setTimeout(() => {
        setAnim('idle')
      }, 1250)
    }

    startAutoDismissTimer()
  }, [eggs?.bear.visible, eggs?.bear.seq, eggs?.enabled])

  // 圣诞节当天首次生成成功时飘落少量克制像素雪花
  useEffect(() => {
    const seq = eggs?.snowSeq ?? 0
    if (!eggs?.enabled || seq === 0 || seq === lastSnowSeqRef.current) return
    lastSnowSeqRef.current = seq
    if (reduced) return
    const batch: Snowflake[] = Array.from({ length: 16 }, (_, idx) => ({
      id: seq * 100 + idx,
      left: 4 + ((idx * 6.2 + Math.random() * 4) % 92),
      delay: Math.random() * 1.4,
      duration: 3.4 + Math.random() * 2.2,
      size: 14 + Math.round(Math.random() * 8),
    }))
    setSnowflakes(batch)
    const timer = window.setTimeout(() => setSnowflakes([]), 6200)
    return () => window.clearTimeout(timer)
  }, [eggs?.snowSeq, eggs?.enabled, reduced])

  useEffect(() => () => clearTimers(), [])

  const useScarf = eggs?.holiday.bearAccessory === 'red-scarf'
  const strip = (useScarf ? BEAR_XMAS_SPRITES : BEAR_SPRITES)[anim]
  const frame = useSpriteFrame(strip.frames, BEAR_FPS[anim], rendered)

  if (typeof document === 'undefined') return null

  const hasSnow = snowflakes.length > 0
  if (!rendered && !hasSnow) return null

  return createPortal(
    <>
      {hasSnow ? (
        <div className={css.snowLayer} aria-hidden="true">
          {snowflakes.map(flake => (
            <img
              key={flake.id}
              src={FX_SPRITES.snowflake}
              alt=""
              className={css.snowflake}
              style={{
                left: `${flake.left}%`,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animationDelay: `${flake.delay}s`,
                animationDuration: `${flake.duration}s`,
              }}
            />
          ))}
        </div>
      ) : null}

      {rendered ? (
        <aside
          className={css.bearStage}
          data-easter-bear={anim}
          data-docked={linkageAnchor ? 'linkage' : 'corner'}
          style={linkageAnchor ? { left: `${linkageAnchor.left}px`, top: `${linkageAnchor.top}px`, right: 'auto', bottom: 'auto' } : undefined}
          aria-live="polite"
        >
          {typedText ? (
            <div className={css.bearBubble} data-mood={eggs?.bear.mood}>
              <span>{typedText}</span>
              <i className={css.bubbleTail} aria-hidden="true" />
            </div>
          ) : null}
          <button
            type="button"
            className={css.bearSpriteBtn}
            title="点击小熊切换悄悄话"
            aria-label="小熊，点击切换对话"
            onClick={() => {
              eggs?.cycleBearDialogue()
            }}
          >
            <span
              className={css.spriteFrame}
              style={{
                width: linkageAnchor ? '94px' : '108px',
                height: linkageAnchor ? '94px' : '108px',
                backgroundImage: `url("${strip.src}")`,
                backgroundSize: `${strip.frames * 100}% 100%`,
                backgroundPosition: `${strip.frames > 1 ? (frame / (strip.frames - 1)) * 100 : 0}% 0%`,
              }}
            />
          </button>
        </aside>
      ) : null}
    </>,
    document.body,
  )
}
