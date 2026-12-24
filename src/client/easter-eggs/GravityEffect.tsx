import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EASTER_EGG_CONFIG } from './easter-eggs.config.ts'
import { useReducedMotion } from './AnimationController.ts'
import { useEasterEggs } from './EasterEggManager.tsx'
import css from './easter-eggs.module.css'

interface PhysicsBody {
  id: string
  src: string
  originX: number
  originY: number
  width: number
  height: number
  radius: number
  mass: number
  restitution: number
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  omega: number
  dragging: boolean
  el: HTMLImageElement | null
  sourceEl: HTMLImageElement
}

const MATERIAL_PHYSICS: Record<string, { mass: number; restitution: number }> = {
  felt: { mass: 0.72, restitution: 0.62 },
  hoop: { mass: 1.15, restitution: 0.5 },
  reorder: { mass: 0.56, restitution: 0.45 },
  charm: { mass: 1.38, restitution: 0.7 },
  leather: { mass: 1.02, restitution: 0.54 },
}

/**
 * 彩蛋三：工作室重力失控。
 * 严格使用顶部 5 个微缩手工艺图标的视觉副本参与 2D 刚体物理模拟（重力、弹性、旋转、互撞、抓取投掷），
 * 原始导航保留完整布局占位；8 秒后或按 Esc 平滑飞回原位并彻底清理所有 DOM 与监听器，
 * 绝不修改工作区排序、选中状态、默认首页或任何正在运行的任务。
 */
export function GravityEffect(): React.JSX.Element | null {
  const eggs = useEasterEggs()
  const reduced = useReducedMotion()
  const [active, setActive] = useState(false)
  const [bodies, setBodies] = useState<PhysicsBody[]>([])
  const bodiesRef = useRef<PhysicsBody[]>([])
  const dragRef = useRef<{ body: PhysicsBody; pointerId: number; offsetX: number; offsetY: number; lastX: number; lastY: number; lastT: number } | null>(null)
  const lastSeqRef = useRef(0)

  useEffect(() => {
    const seq = eggs?.gravitySeq ?? 0
    if (!eggs?.enabled || seq === 0 || seq === lastSeqRef.current) return
    lastSeqRef.current = seq
    if (reduced) {
      eggs.finishGravity()
      return
    }

    const sourceTabs = Array.from(document.querySelectorAll<HTMLElement>('[data-studio-shelf-nav] [data-studio-tab]'))
    const clones: PhysicsBody[] = []
    for (const tab of sourceTabs) {
      const id = tab.getAttribute('data-studio-tab') || ''
      const img = tab.querySelector<HTMLImageElement>('img')
      if (!img) continue
      const rect = img.getBoundingClientRect()
      if (rect.width < 4 || rect.height < 4) continue
      const props = MATERIAL_PHYSICS[id] ?? { mass: 1, restitution: 0.56 }
      clones.push({
        id,
        src: img.currentSrc || img.src,
        originX: rect.left + rect.width / 2,
        originY: rect.top + rect.height / 2,
        width: rect.width,
        height: rect.height,
        radius: Math.max(rect.width, rect.height) * 0.44,
        mass: props.mass,
        restitution: props.restitution,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        vx: (Math.random() - 0.5) * 260,
        vy: -120 - Math.random() * 140,
        angle: 0,
        omega: (Math.random() - 0.5) * 6,
        dragging: false,
        el: null,
        sourceEl: img,
      })
    }

    if (!clones.length) {
      eggs.finishGravity()
      return
    }

    // 隐藏原位图标但完整保留布局占位
    for (const body of clones) {
      body.sourceEl.style.visibility = 'hidden'
    }

    bodiesRef.current = clones
    setBodies(clones)
    setActive(true)

    let raf = 0
    let returning = false
    let returnStart = 0
    let returnSnapshots: Array<{ x: number; y: number; angle: number }> = []
    let disposed = false
    let lastTs = performance.now()
    const startTs = lastTs

    const beginReturn = (): void => {
      if (returning || disposed) return
      returning = true
      returnStart = performance.now()
      dragRef.current = null
      returnSnapshots = bodiesRef.current.map(b => {
        b.dragging = false
        return { x: b.x, y: b.y, angle: b.angle }
      })
    }

    const cleanup = (): void => {
      if (disposed) return
      disposed = true
      window.cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      for (const body of bodiesRef.current) {
        body.sourceEl.style.visibility = ''
      }
      bodiesRef.current = []
      dragRef.current = null
      setBodies([])
      setActive(false)
      eggs.finishGravity()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        beginReturn()
      }
    }

    const onPointerMove = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      const now = performance.now()
      const dt = Math.max(0.008, (now - drag.lastT) / 1000)
      const nx = event.clientX + drag.offsetX
      const ny = event.clientY + drag.offsetY
      drag.body.vx = Math.max(-1600, Math.min(1600, (nx - drag.lastX) / dt))
      drag.body.vy = Math.max(-1600, Math.min(1600, (ny - drag.lastY) / dt))
      drag.body.x = nx
      drag.body.y = ny
      drag.body.omega = drag.body.vx * 0.008
      drag.lastX = nx
      drag.lastY = ny
      drag.lastT = now
    }

    const onPointerUp = (event: PointerEvent): void => {
      const drag = dragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      drag.body.dragging = false
      dragRef.current = null
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)

    const GRAVITY = 1580
    const RETURN_MS = 560

    const step = (ts: number): void => {
      if (disposed) return
      const dt = Math.min(0.033, Math.max(0.001, (ts - lastTs) / 1000))
      lastTs = ts
      const list = bodiesRef.current

      if (!returning && ts - startTs >= EASTER_EGG_CONFIG.gravityDurationMs) {
        beginReturn()
      }

      if (returning) {
        const t = Math.min(1, (ts - returnStart) / RETURN_MS)
        const ease = 1 - Math.pow(1 - t, 3)
        for (let i = 0; i < list.length; i++) {
          const b = list[i]
          const snap = returnSnapshots[i]
          // 实时重读原始位置以防窗口尺寸变动
          const rect = b.sourceEl.getBoundingClientRect()
          const targetX = rect.left + rect.width / 2
          const targetY = rect.top + rect.height / 2
          b.x = snap.x + (targetX - snap.x) * ease
          b.y = snap.y + (targetY - snap.y) * ease
          b.angle = snap.angle * (1 - ease)
          if (b.el) {
            b.el.style.transform = `translate3d(${b.x - b.width / 2}px, ${b.y - b.height / 2}px, 0) rotate(${b.angle}rad)`
          }
        }
        if (t >= 1) {
          cleanup()
          return
        }
      } else {
        const vw = window.innerWidth
        const vh = window.innerHeight
        const floorY = vh - 10

        for (const b of list) {
          if (b.dragging) continue
          b.vy += GRAVITY * dt
          b.vx *= 0.996
          b.x += b.vx * dt
          b.y += b.vy * dt
          b.angle += b.omega * dt
          b.omega *= 0.992

          if (b.y + b.radius > floorY) {
            b.y = floorY - b.radius
            if (Math.abs(b.vy) > 45) {
              b.vy = -b.vy * b.restitution
              b.omega += b.vx * 0.005
            } else {
              b.vy = 0
              b.vx *= 0.88
              b.omega *= 0.85
            }
          }
          if (b.y - b.radius < 8) {
            b.y = 8 + b.radius
            b.vy = Math.abs(b.vy) * b.restitution
          }
          if (b.x - b.radius < 8) {
            b.x = 8 + b.radius
            b.vx = Math.abs(b.vx) * b.restitution
          } else if (b.x + b.radius > vw - 8) {
            b.x = vw - 8 - b.radius
            b.vx = -Math.abs(b.vx) * b.restitution
          }
        }

        // 图标两两弹性碰撞
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i], b = list[j]
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy)
            const minDist = a.radius + b.radius
            if (dist > 0 && dist < minDist) {
              const nx = dx / dist
              const ny = dy / dist
              const overlap = minDist - dist
              const invA = a.dragging ? 0 : 1 / a.mass
              const invB = b.dragging ? 0 : 1 / b.mass
              const invSum = invA + invB
              if (invSum <= 0) continue
              a.x -= nx * overlap * (invA / invSum)
              a.y -= ny * overlap * (invA / invSum)
              b.x += nx * overlap * (invB / invSum)
              b.y += ny * overlap * (invB / invSum)

              const rvx = b.vx - a.vx
              const rvy = b.vy - a.vy
              const velAlongNormal = rvx * nx + rvy * ny
              if (velAlongNormal < 0) {
                const e = Math.min(a.restitution, b.restitution)
                const impulse = -(1 + e) * velAlongNormal / invSum
                a.vx -= impulse * nx * invA
                a.vy -= impulse * ny * invA
                b.vx += impulse * nx * invB
                b.vy += impulse * ny * invB
                a.omega += (Math.random() - 0.5) * 3
                b.omega += (Math.random() - 0.5) * 3
              }
            }
          }
        }

        for (const b of list) {
          if (b.el) {
            b.el.style.transform = `translate3d(${b.x - b.width / 2}px, ${b.y - b.height / 2}px, 0) rotate(${b.angle}rad)`
          }
        }
      }

      raf = window.requestAnimationFrame(step)
    }

    raf = window.requestAnimationFrame(step)
    return () => { cleanup() }
  }, [eggs?.gravitySeq, eggs?.enabled, reduced])

  if (!active || typeof document === 'undefined') return null

  return createPortal(
    <div className={css.gravityLayer} data-easter-gravity="" aria-hidden="true">
      <div className={css.gravityHint}>重力失控中 · 可拖拽甩动图标 · 按 Esc 立即归位</div>
      {bodies.map(body => (
        <img
          key={body.id}
          ref={el => { body.el = el }}
          src={body.src}
          alt=""
          draggable={false}
          className={css.gravityItem}
          style={{
            width: `${body.width}px`,
            height: `${body.height}px`,
            transform: `translate3d(${body.x - body.width / 2}px, ${body.y - body.height / 2}px, 0)`,
          }}
          onPointerDown={event => {
            event.preventDefault()
            event.stopPropagation()
            body.dragging = true
            body.vx = 0
            body.vy = 0
            dragRef.current = {
              body,
              pointerId: event.pointerId,
              offsetX: body.x - event.clientX,
              offsetY: body.y - event.clientY,
              lastX: body.x,
              lastY: body.y,
              lastT: performance.now(),
            }
          }}
        />
      ))}
    </div>,
    document.body,
  )
}
