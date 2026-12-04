import { useEffect, useRef } from 'react'
import s from './Cursor.module.css'

const FOLLOW = 0.7 // share of the distance left after one 60 fps frame

// With a mouse: a glass disc that eases toward the pointer (frame-rate independent). Touch: nothing.
export function Cursor() {
  const disc = useRef<HTMLDivElement>(null)
  const fine = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

  useEffect(() => {
    if (!fine) return
    const el = disc.current!
    const root = document.documentElement
    root.setAttribute('data-portale-cursor', '')
    const target = { x: 0, y: 0 }
    const pos = { x: 0, y: 0 }
    let seen = false
    let last = performance.now()
    let frame = 0
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const k = 1 - FOLLOW ** ((now - last) / 16.67)
      last = now
      pos.x += (target.x - pos.x) * k
      pos.y += (target.y - pos.y) * k
      el.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%)`
    }
    const move = (e: PointerEvent) => {
      target.x = e.clientX
      target.y = e.clientY
      if (!seen) {
        seen = true
        pos.x = target.x
        pos.y = target.y
      }
      el.style.opacity = '1'
    }
    const leave = (e: MouseEvent) => {
      if (!e.relatedTarget) el.style.opacity = '0'
    }
    window.addEventListener('pointermove', move)
    document.addEventListener('mouseout', leave)
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      document.removeEventListener('mouseout', leave)
      root.removeAttribute('data-portale-cursor')
    }
  }, [fine])

  return fine ? <div ref={disc} className={s.cursor} aria-hidden="true" /> : null
}
