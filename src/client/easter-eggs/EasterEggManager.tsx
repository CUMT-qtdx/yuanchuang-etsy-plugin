import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  bumpDailyGenerationCount,
  EASTER_EGG_CONFIG,
  isEasterEggDebugAvailable,
  readDailyGenerationCount,
  readEasterEggsEnabled,
  writeEasterEggsEnabled,
} from './easter-eggs.config.ts'
import { pickBearDialogue } from './dialogue.config.ts'
import { createCatCaughtLinkage, type LinkageEvent } from './CharacterInteraction.ts'
import { claimChristmasFirstSnow, resolveHolidayTheme, type HolidayThemeConfig, type HolidayThemeId } from './HolidayManager.ts'
import type { CatAnimState } from './sprite-assets.ts'

export type CatCommandType = 'appear' | 'walk' | 'sleep' | 'wake' | 'flee' | 'clear'

export interface CatCommand {
  readonly seq: number
  readonly type: CatCommandType
  readonly targetRunKey?: string
}

export interface BearRuntimeState {
  readonly visible: boolean
  readonly dialogue: string
  readonly mood: 'normal' | 'linkage' | 'greet'
  readonly seq: number
}

export interface EasterEggContextValue {
  readonly enabled: boolean
  readonly setEnabled: (next: boolean) => void
  readonly debugAvailable: boolean
  readonly holidayOverride: HolidayThemeId | 'auto'
  readonly setHolidayOverride: (next: HolidayThemeId | 'auto') => void
  readonly holiday: HolidayThemeConfig
  /** 当前唯一持有奶橘猫的任务 runKey（全局同一时间最多一只猫） */
  readonly activeCatRunKey: string | null
  readonly catIsSleeping: boolean
  readonly catCommand: CatCommand | null
  readonly claimAutoCat: (runKey: string) => boolean
  readonly releaseCat: (runKey: string) => void
  readonly reportCatState: (runKey: string, state: CatAnimState) => void
  readonly bear: BearRuntimeState
  readonly summonBear: (options?: { forceLinkage?: boolean }) => void
  readonly cycleBearDialogue: () => void
  readonly dismissBear: () => void
  readonly linkage: LinkageEvent | null
  readonly gravitySeq: number
  readonly gravityActive: boolean
  readonly triggerGravity: () => void
  readonly finishGravity: () => void
  readonly snowSeq: number
  readonly notifyTaskCompleted: () => void
  readonly notifyTaskFailed: () => void
  /** 开发调试控制 */
  readonly dispatchCatCommand: (type: CatCommandType) => void
  readonly triggerLinkageDemo: () => void
  readonly clearAllEggs: () => void
  readonly forceSnowDemo: () => void
}

const EasterEggContext = createContext<EasterEggContextValue | null>(null)

export function useEasterEggs(): EasterEggContextValue | null {
  return useContext(EasterEggContext)
}

/** 供设置页与工作台跨模块实时同步“工作室彩蛋”开关 */
export const EASTER_EGGS_TOGGLE_EVENT = 'etsy-easter-eggs-toggle'

export function broadcastEasterEggsEnabled(enabled: boolean): void {
  writeEasterEggsEnabled(enabled)
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<boolean>(EASTER_EGGS_TOGGLE_EVENT, { detail: enabled }))
  }
}

export function EasterEggProvider(props: {
  generatingCount: number
  children: React.ReactNode
}): React.JSX.Element {
  const [enabled, setEnabledState] = useState<boolean>(() => readEasterEggsEnabled())
  const [holidayOverride, setHolidayOverride] = useState<HolidayThemeId | 'auto'>('auto')
  const [activeCatRunKey, setActiveCatRunKey] = useState<string | null>(null)
  const [catIsSleeping, setCatIsSleeping] = useState(false)
  const [catCommand, setCatCommand] = useState<CatCommand | null>(null)
  const [bear, setBear] = useState<BearRuntimeState>({ visible: false, dialogue: '', mood: 'normal', seq: 0 })
  const [linkage, setLinkage] = useState<LinkageEvent | null>(null)
  const [gravitySeq, setGravitySeq] = useState(0)
  const [gravityActive, setGravityActive] = useState(false)
  const [snowSeq, setSnowSeq] = useState(0)

  const judgedRunsRef = useRef(new Set<string>())
  const lastCatTriggerRef = useRef(0)
  const recentBearLinesRef = useRef<string[]>([])
  const recentLinkageLinesRef = useRef<string[]>([])
  const lastFailedAtRef = useRef(0)
  const seqRef = useRef(1)
  const generatingCountRef = useRef(props.generatingCount)
  generatingCountRef.current = props.generatingCount
  const activeCatRef = useRef<string | null>(null)
  activeCatRef.current = activeCatRunKey
  const catSleepingRef = useRef(false)
  catSleepingRef.current = catIsSleeping

  const holiday = useMemo(() => resolveHolidayTheme(holidayOverride), [holidayOverride])
  const holidayRef = useRef(holiday)
  holidayRef.current = holiday

  const clearAllEggs = useCallback(() => {
    setActiveCatRunKey(null)
    setCatIsSleeping(false)
    setCatCommand({ seq: ++seqRef.current, type: 'clear' })
    setBear(prev => ({ ...prev, visible: false }))
    setLinkage(null)
    setGravityActive(false)
  }, [])

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next)
    broadcastEasterEggsEnabled(next)
    if (!next) clearAllEggs()
  }, [clearAllEggs])

  // 同步来自「高级设置」卡片或其它窗口的开关变更
  useEffect(() => {
    const onCustom = (event: Event): void => {
      const next = (event as CustomEvent<boolean>).detail
      if (typeof next === 'boolean') {
        setEnabledState(next)
        if (!next) clearAllEggs()
      }
    }
    const onStorage = (event: StorageEvent): void => {
      if (event.key === 'etsy-studio-easter-eggs-enabled') {
        const next = readEasterEggsEnabled()
        setEnabledState(next)
        if (!next) clearAllEggs()
      }
    }
    window.addEventListener(EASTER_EGGS_TOGGLE_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(EASTER_EGGS_TOGGLE_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [clearAllEggs])

  const claimAutoCat = useCallback((runKey: string): boolean => {
    if (!enabled) return false
    if (activeCatRef.current && activeCatRef.current !== runKey) return false
    if (activeCatRef.current === runKey) return true
    if (judgedRunsRef.current.has(runKey)) return false
    judgedRunsRef.current.add(runKey)
    const now = Date.now()
    if (lastCatTriggerRef.current > 0 && now - lastCatTriggerRef.current < EASTER_EGG_CONFIG.catCooldownMs) {
      return false
    }
    if (Math.random() >= EASTER_EGG_CONFIG.catTriggerProbability) {
      return false
    }
    lastCatTriggerRef.current = now
    activeCatRef.current = runKey
    setActiveCatRunKey(runKey)
    setCatIsSleeping(false)
    return true
  }, [enabled])

  const releaseCat = useCallback((runKey: string) => {
    if (activeCatRef.current === runKey) {
      activeCatRef.current = null
      setActiveCatRunKey(null)
      setCatIsSleeping(false)
    }
  }, [])

  const reportCatState = useCallback((runKey: string, state: CatAnimState) => {
    if (activeCatRef.current !== runKey) return
    setCatIsSleeping(state === 'sleep')
  }, [])

  const summonBear = useCallback((options?: { forceLinkage?: boolean }) => {
    if (!enabled) return
    const shouldLink = options?.forceLinkage === true || (!!activeCatRef.current && catSleepingRef.current)
    if (shouldLink) {
      const ev = createCatCaughtLinkage(++seqRef.current, recentLinkageLinesRef.current)
      setLinkage(ev)
      setBear({ visible: true, dialogue: ev.line, mood: 'linkage', seq: ++seqRef.current })
      return
    }
    const line = pickBearDialogue({
      isGenerating: generatingCountRef.current > 0,
      recentlyFailed: Date.now() - lastFailedAtRef.current < 120_000,
      todayGenerations: readDailyGenerationCount(),
      highDailyThreshold: EASTER_EGG_CONFIG.dailyHighGenerationThreshold,
    }, recentBearLinesRef.current)
    setBear({ visible: true, dialogue: line, mood: 'greet', seq: ++seqRef.current })
  }, [enabled])

  const cycleBearDialogue = useCallback(() => {
    if (!enabled) return
    const line = pickBearDialogue({
      isGenerating: generatingCountRef.current > 0,
      recentlyFailed: Date.now() - lastFailedAtRef.current < 120_000,
      todayGenerations: readDailyGenerationCount(),
      highDailyThreshold: EASTER_EGG_CONFIG.dailyHighGenerationThreshold,
    }, recentBearLinesRef.current)
    setBear(prev => ({ ...prev, visible: true, dialogue: line, mood: 'normal', seq: ++seqRef.current }))
  }, [enabled])

  const dismissBear = useCallback(() => {
    setBear(prev => ({ ...prev, visible: false }))
    setLinkage(null)
  }, [])

  const triggerGravity = useCallback(() => {
    if (!enabled) return
    setGravityActive(true)
    setGravitySeq(s => s + 1)
  }, [enabled])

  const finishGravity = useCallback(() => {
    setGravityActive(false)
  }, [])

  const notifyTaskCompleted = useCallback(() => {
    bumpDailyGenerationCount()
    if (!enabled) return
    if (claimChristmasFirstSnow(holidayRef.current, false)) {
      setSnowSeq(s => s + 1)
    }
  }, [enabled])

  const notifyTaskFailed = useCallback(() => {
    lastFailedAtRef.current = Date.now()
  }, [])

  const dispatchCatCommand = useCallback((type: CatCommandType) => {
    if (!enabled && type !== 'clear') return
    if (type === 'clear') {
      activeCatRef.current = null
      setActiveCatRunKey(null)
      setCatIsSleeping(false)
    }
    setCatCommand({ seq: ++seqRef.current, type, targetRunKey: activeCatRef.current ?? '__debug_cat__' })
  }, [enabled])

  const triggerLinkageDemo = useCallback(() => {
    if (!enabled) return
    // 先确保小猫处于睡觉状态，再延迟一拍召唤小熊抓包！
    const key = activeCatRef.current ?? '__debug_cat__'
    activeCatRef.current = key
    setActiveCatRunKey(key)
    setCatIsSleeping(true)
    catSleepingRef.current = true
    setCatCommand({ seq: ++seqRef.current, type: 'sleep', targetRunKey: key })
    window.setTimeout(() => {
      summonBear({ forceLinkage: true })
    }, 260)
  }, [enabled, summonBear])

  const forceSnowDemo = useCallback(() => {
    if (!enabled) return
    setSnowSeq(s => s + 1)
  }, [enabled])

  const value = useMemo<EasterEggContextValue>(() => ({
    enabled,
    setEnabled,
    debugAvailable: isEasterEggDebugAvailable(),
    holidayOverride,
    setHolidayOverride,
    holiday,
    activeCatRunKey,
    catIsSleeping,
    catCommand,
    claimAutoCat,
    releaseCat,
    reportCatState,
    bear,
    summonBear,
    cycleBearDialogue,
    dismissBear,
    linkage,
    gravitySeq,
    gravityActive,
    triggerGravity,
    finishGravity,
    snowSeq,
    notifyTaskCompleted,
    notifyTaskFailed,
    dispatchCatCommand,
    triggerLinkageDemo,
    clearAllEggs,
    forceSnowDemo,
  }), [
    enabled, setEnabled, holidayOverride, holiday, activeCatRunKey, catIsSleeping, catCommand,
    claimAutoCat, releaseCat, reportCatState, bear, summonBear, cycleBearDialogue, dismissBear,
    linkage, gravitySeq, gravityActive, triggerGravity, finishGravity, snowSeq,
    notifyTaskCompleted, notifyTaskFailed, dispatchCatCommand, triggerLinkageDemo, clearAllEggs, forceSnowDemo,
  ])

  return <EasterEggContext.Provider value={value}>{props.children}</EasterEggContext.Provider>
}
