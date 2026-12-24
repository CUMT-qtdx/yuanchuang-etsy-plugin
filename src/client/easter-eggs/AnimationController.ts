import { useEffect, useState } from 'react'

/** 检测系统“减少动态效果”偏好，自动同步变化。 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (): void => setReduced(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return reduced
}

/** 监听页面可见性：切换后台或最小化时暂停非必要动画，零空耗。 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() => (typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'))
  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVis = (): void => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  return visible
}

/**
 * 统一的像素逐帧调度器（默认 8~10 fps），遵循页面可见性与减少动态偏好，
 * 组件卸载时自动释放定时器，避免重复计时器与内存泄漏。
 */
export function useSpriteFrame(frameCount: number, fps: number, active: boolean): number {
  const [frame, setFrame] = useState(0)
  const visible = usePageVisible()
  const reduced = useReducedMotion()

  useEffect(() => {
    setFrame(0)
    if (!active || !visible || reduced || frameCount <= 1 || fps <= 0) return
    const intervalMs = Math.max(60, Math.round(1000 / fps))
    const timer = window.setInterval(() => {
      setFrame(prev => (prev + 1) % frameCount)
    }, intervalMs)
    return () => window.clearInterval(timer)
  }, [frameCount, fps, active, visible, reduced])

  return frame % Math.max(1, frameCount)
}
