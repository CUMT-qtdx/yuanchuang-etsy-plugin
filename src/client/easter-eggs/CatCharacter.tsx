import { useEffect, useRef, useState } from 'react'
import { EASTER_EGG_CONFIG } from './easter-eggs.config.ts'
import { usePageVisible, useReducedMotion, useSpriteFrame } from './AnimationController.ts'
import { useEasterEggs } from './EasterEggManager.tsx'
import { CAT_SPRITES, CAT_XMAS_SPRITES, FX_SPRITES, type CatAnimState } from './sprite-assets.ts'
import type { GenerationProgressStatus } from '../GenerationProgress.tsx'
import css from './easter-eggs.module.css'

interface PawPrint {
  id: number
  x: number
}

const CAT_FPS: Record<CatAnimState, number> = {
  idle: 4,
  peek: 4,
  walk: 9,
  run: 12,
  sit: 5,
  sleep: 3,
  wake: 8,
  lick: 6,
  stretch: 4,
  happy: 6,
  angry: 8,
  surprised: 6,
  exit: 12,
}

export function ProgressCatAnchor(props: {
  runKey: string
  active: boolean
  status: GenerationProgressStatus
  elapsedSec: number
  pointerPercent: number
  compact?: boolean
  /** 仅用于开发调试预览面板的独立演示模式 */
  debugHost?: boolean
}): React.JSX.Element | null {
  const eggs = useEasterEggs()
  const visible = usePageVisible()
  const reduced = useReducedMotion()

  const [mounted, setMounted] = useState(false)
  const [anim, setAnim] = useState<CatAnimState>('peek')
  const [xPct, setXPct] = useState(2)
  const [facing, setFacing] = useState<1 | -1>(1)
  const [fx, setFx] = useState<'none' | 'zzz' | 'bang' | 'question'>('none')
  const [paws, setPaws] = useState<PawPrint[]>([])

  const xRef = useRef(2)
  const dirRef = useRef<1 | -1>(1)
  const animRef = useRef<CatAnimState>('peek')
  const mountedRef = useRef(false)
  const appearedAtRef = useRef(0)
  const sleepDelayRef = useRef(18_000)
  const subTimerRef = useRef<number>()
  const exitTimerRef = useRef<number>()
  const clickTimesRef = useRef<number[]>([])
  const lastLinkageIdRef = useRef(0)
  const lastCmdSeqRef = useRef(0)
  const prevStatusRef = useRef<GenerationProgressStatus>(props.status)
  const pointerPctRef = useRef(props.pointerPercent)
  const pawSeqRef = useRef(1)
  const lastPawAtRef = useRef(0)

  pointerPctRef.current = props.pointerPercent
  animRef.current = anim
  mountedRef.current = mounted

  const clearTimers = (): void => {
    if (subTimerRef.current) { window.clearTimeout(subTimerRef.current); subTimerRef.current = undefined }
    if (exitTimerRef.current) { window.clearTimeout(exitTimerRef.current); exitTimerRef.current = undefined }
  }

  const updateAnim = (next: CatAnimState): void => {
    animRef.current = next
    setAnim(next)
    eggs?.reportCatState(props.runKey, next)
  }

  const startAppear = (initialState: CatAnimState = 'peek'): void => {
    clearTimers()
    appearedAtRef.current = Date.now()
    sleepDelayRef.current = (EASTER_EGG_CONFIG.catSleepMinSec + Math.random() * (EASTER_EGG_CONFIG.catSleepMaxSec - EASTER_EGG_CONFIG.catSleepMinSec)) * 1000
    xRef.current = initialState === 'peek' ? 3 : 24
    dirRef.current = 1
    setXPct(xRef.current)
    setFacing(1)
    setPaws([])
    setFx(initialState === 'sleep' ? 'zzz' : 'none')
    setMounted(true)
    updateAnim(initialState)

    if (initialState === 'peek') {
      subTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current || animRef.current !== 'peek') return
        updateAnim('walk')
      }, 1500)
    }
  }

  const startFlee = (withBang: boolean): void => {
    clearTimers()
    if (!mountedRef.current) return
    setFx(withBang ? 'bang' : 'none')
    if (withBang) {
      updateAnim('wake')
      subTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return
        dirRef.current = 1
        setFacing(1)
        updateAnim('exit')
      }, 280)
    } else {
      dirRef.current = 1
      setFacing(1)
      updateAnim('exit')
    }
    exitTimerRef.current = window.setTimeout(() => {
      setMounted(false)
      setFx('none')
      setPaws([])
      eggs?.releaseCat(props.runKey)
    }, EASTER_EGG_CONFIG.catExitDurationMs)
  }

  const startFailLeave = (): void => {
    clearTimers()
    if (!mountedRef.current) return
    updateAnim('surprised')
    setFx('question')
    subTimerRef.current = window.setTimeout(() => {
      if (!mountedRef.current) return
      setFx('none')
      dirRef.current = -1
      setFacing(-1)
      updateAnim('exit')
      exitTimerRef.current = window.setTimeout(() => {
        setMounted(false)
        setPaws([])
        eggs?.releaseCat(props.runKey)
      }, 950)
    }, 1100)
  }

  // 全局关闭彩蛋或组件卸载时彻底清理
  useEffect(() => {
    if (!eggs?.enabled && mountedRef.current) {
      clearTimers()
      setMounted(false)
      setFx('none')
      setPaws([])
    }
  }, [eggs?.enabled])

  useEffect(() => () => {
    clearTimers()
    eggs?.releaseCat(props.runKey)
  }, [props.runKey])

  // 自动触发机制：真实生成任务持续超过 10 秒时进行一次 20% 概率判定（3 分钟冷却，全局最多一只猫）
  useEffect(() => {
    if (!eggs || !eggs.enabled || props.debugHost) return
    if (!props.active || mountedRef.current) return
    if (props.elapsedSec < EASTER_EGG_CONFIG.catMinDurationSec) return
    if (eggs.claimAutoCat(props.runKey)) {
      startAppear('peek')
    }
  }, [eggs, props.active, props.elapsedSec, props.runKey, props.debugHost])

  // 监听真实任务状态变更：完成 / 失败 / 取消，绝不阻塞结果展示
  useEffect(() => {
    const prev = prevStatusRef.current
    prevStatusRef.current = props.status
    if (!mountedRef.current || prev === props.status) return
    if (props.status === 'completed') {
      startFlee(animRef.current === 'sleep')
    } else if (props.status === 'failed') {
      startFailLeave()
    } else if (props.status === 'cancelled') {
      startFlee(false)
    }
  }, [props.status])

  // 监听大熊与奶橘猫联动剧情（抓到上班睡觉！）
  useEffect(() => {
    const ev = eggs?.linkage
    if (!ev || ev.id === lastLinkageIdRef.current) return
    if (!mountedRef.current) return
    lastLinkageIdRef.current = ev.id
    if (animRef.current === 'sleep') {
      clearTimers()
      subTimerRef.current = window.setTimeout(() => {
        startFlee(true)
      }, 520)
    }
  }, [eggs?.linkage])

  // 响应开发调试指令
  useEffect(() => {
    const cmd = eggs?.catCommand
    if (!cmd || cmd.seq === lastCmdSeqRef.current) return
    lastCmdSeqRef.current = cmd.seq
    // 只有当前持有猫、或 debugHost、或当前处于 active 状态且无其他猫时响应调试指令
    const isTarget = cmd.targetRunKey === props.runKey
      || (props.debugHost && (!eggs.activeCatRunKey || eggs.activeCatRunKey === '__debug_cat__' || eggs.activeCatRunKey === props.runKey))
      || (!props.debugHost && props.active && (!eggs.activeCatRunKey || eggs.activeCatRunKey === props.runKey))
    if (!isTarget && cmd.type !== 'clear') return

    if (cmd.type === 'clear') {
      clearTimers()
      setMounted(false)
      setFx('none')
      setPaws([])
      return
    }
    if (cmd.type === 'appear') {
      startAppear('peek')
    } else if (cmd.type === 'walk') {
      if (!mountedRef.current) startAppear('walk')
      else { clearTimers(); setFx('none'); updateAnim('walk') }
    } else if (cmd.type === 'sleep') {
      if (!mountedRef.current) startAppear('sleep')
      else { clearTimers(); setFx('zzz'); updateAnim('sleep') }
    } else if (cmd.type === 'wake') {
      if (!mountedRef.current) startAppear('wake')
      else { clearTimers(); setFx('bang'); updateAnim('wake') }
    } else if (cmd.type === 'flee') {
      if (!mountedRef.current) startAppear('sleep')
      window.setTimeout(() => startFlee(true), 60)
    }
  }, [eggs?.catCommand, props.runKey, props.active, props.debugHost])

  // 独立运动循环（requestAnimationFrame）：悠闲散步、偶发好奇拍指针、舔爪/伸懒腰、15~25s 后趴下睡觉、离场冲刺留脚印
  useEffect(() => {
    if (!mounted || !visible) return
    let raf = 0
    let lastTs = performance.now()
    let nextDecisionAt = lastTs + 2400 + Math.random() * 2400

    const tick = (ts: number): void => {
      const dt = Math.min(0.08, Math.max(0, (ts - lastTs) / 1000))
      lastTs = ts
      const curAnim = animRef.current

      if (curAnim === 'walk') {
        const speed = reduced ? 3.5 : 8.5 // 每秒移动进度条宽度的百分比
        let nextX = xRef.current + dirRef.current * speed * dt
        if (nextX >= 88) { nextX = 88; dirRef.current = -1; setFacing(-1) }
        else if (nextX <= 4) { nextX = 4; dirRef.current = 1; setFacing(1) }
        xRef.current = nextX
        setXPct(nextX)

        // 检查是否接近动态指针，触发好奇观察或轻拍互动（绝不改变真实进度）
        const distToPtr = Math.abs(nextX - pointerPctRef.current)
        if (ts > nextDecisionAt) {
          nextDecisionAt = ts + 2800 + Math.random() * 3200
          const elapsedPresence = Date.now() - appearedAtRef.current
          if (elapsedPresence >= sleepDelayRef.current && (props.active || props.debugHost)) {
            setFx('zzz')
            updateAnim('sleep')
          } else if (distToPtr < 9 && Math.random() < 0.65) {
            dirRef.current = pointerPctRef.current >= nextX ? 1 : -1
            setFacing(dirRef.current)
            updateAnim('sit')
            subTimerRef.current = window.setTimeout(() => {
              if (mountedRef.current && animRef.current === 'sit') updateAnim('walk')
            }, 1900)
          } else {
            const roll = Math.random()
            if (roll < 0.25) {
              dirRef.current = dirRef.current === 1 ? -1 : 1
              setFacing(dirRef.current)
            } else if (roll < 0.45) {
              updateAnim('lick')
              subTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current && animRef.current === 'lick') updateAnim('walk')
              }, 1700)
            } else if (roll < 0.6) {
              updateAnim('stretch')
              subTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current && animRef.current === 'stretch') updateAnim('walk')
              }, 1600)
            } else if (roll < 0.78) {
              updateAnim('idle')
              subTimerRef.current = window.setTimeout(() => {
                if (mountedRef.current && animRef.current === 'idle') updateAnim('walk')
              }, 1500)
            }
          }
        }
      } else if (curAnim === 'exit' || curAnim === 'run') {
        const speed = 78
        const nextX = xRef.current + dirRef.current * speed * dt
        xRef.current = nextX
        setXPct(Math.max(-10, Math.min(112, nextX)))
        if (ts - lastPawAtRef.current > 180 && nextX > 4 && nextX < 96) {
          lastPawAtRef.current = ts
          const pawId = pawSeqRef.current++
          setPaws(prev => [...prev.slice(-4), { id: pawId, x: nextX }])
        }
      }

      raf = window.requestAnimationFrame(tick)
    }

    raf = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [mounted, visible, reduced, props.active, props.debugHost])

  const useXmas = eggs?.holiday.catAccessory === 'santa-hat'
  const strip = (useXmas ? CAT_XMAS_SPRITES : CAT_SPRITES)[anim]
  const frame = useSpriteFrame(strip.frames, CAT_FPS[anim], mounted)

  if (!mounted || !eggs?.enabled) return null

  const size = props.compact ? 32 : 40

  const handleMouseEnter = (): void => {
    if (animRef.current === 'walk' || animRef.current === 'idle') {
      updateAnim('surprised')
      clearTimers()
      subTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current && animRef.current === 'surprised') updateAnim('walk')
      }, 1100)
    }
  }

  const handleClick = (event: React.MouseEvent): void => {
    event.stopPropagation()
    const now = Date.now()
    clickTimesRef.current = [...clickTimesRef.current.filter(t => now - t < 900), now]

    if (animRef.current === 'sleep') {
      // 点击睡觉中的小猫：短暂醒来看一眼，然后继续带薪睡觉
      clearTimers()
      setFx('none')
      updateAnim('wake')
      subTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return
        setFx('zzz')
        updateAnim('sleep')
      }, 900)
      return
    }

    if (clickTimesRef.current.length >= 3) {
      // 连续点击三次：傲娇背对用户甩尾巴
      clickTimesRef.current = []
      clearTimers()
      setFx('none')
      updateAnim('angry')
      subTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current && animRef.current === 'angry') updateAnim('walk')
      }, 2800)
      return
    }

    // 单击：开心地眯眼
    clearTimers()
    setFx('none')
    updateAnim('happy')
    subTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current && animRef.current === 'happy') updateAnim('walk')
    }, 1500)
  }

  return (
    <div className={css.catTrackOverlay} data-easter-cat-layer="" aria-hidden="true">
      {paws.map(paw => (
        <img
          key={paw.id}
          src={FX_SPRITES.paw}
          alt=""
          className={css.pawPrint}
          style={{ left: `${paw.x}%` }}
        />
      ))}

      <button
        type="button"
        className={css.catSpriteBtn}
        data-easter-cat={anim}
        title="摸鱼中的奶橘猫"
        style={{
          left: `${xPct}%`,
          width: `${size}px`,
          height: `${size}px`,
          marginLeft: `${-size / 2}px`,
        }}
        onMouseEnter={handleMouseEnter}
        onClick={handleClick}
      >
        {fx !== 'none' ? (
          <img
            src={fx === 'zzz' ? FX_SPRITES.zzz : fx === 'bang' ? FX_SPRITES.bang : FX_SPRITES.question}
            alt=""
            className={fx === 'zzz' ? css.fxZzz : css.fxPop}
          />
        ) : null}
        <span
          className={css.spriteFrame}
          style={{
            width: `${size}px`,
            height: `${size}px`,
            backgroundImage: `url("${strip.src}")`,
            backgroundSize: `${strip.frames * 100}% 100%`,
            backgroundPosition: `${strip.frames > 1 ? (frame / (strip.frames - 1)) * 100 : 0}% 0%`,
            transform: facing === -1 && anim !== 'angry' ? 'scaleX(-1)' : undefined,
          }}
        />
      </button>
    </div>
  )
}
