import { type MutableRefObject, useEffect, useRef } from 'react'
import { ASSET, BRAND } from './assets'
import s from './Portal.module.css'
import { inOut, lerpQuad, type Quad, quadToMatrix3d, rectQuad, scaleQuad, segment as seg } from './quad'

/** Written by Page (GSAP + ScrollTrigger), read here every frame. All 0 -> 1. */
export type PortalState = { scale: number; face: number; flash: number; p: number }

const IMG_W = 4096
const IMG_H = 2640
const PLANE_W = 652
const PLANE_H = 1024
// The glass card in the photo, in image pixels: top left, top right, bottom right, bottom left.
const CARD_CORNERS: [number, number][] = [
  [1738, 944],
  [2359, 994],
  [2359, 1984],
  [1738, 2052],
]
const DOLLY = 0.18 // camera move towards the card
const DOLLY_END = 0.7
const TURN_END = 0.45
const TURN_HEIGHT = 1.06
const GROW = [0.5, 0.82] as const
const OVERHANG = 1.2
const LIGHT_OFF = [0.15, 0.4] as const
const RIM_ON = [0.1, 0.4] as const
const FILL_ON = [0.35, 0.62] as const

const CARD_NAME = 'S. LÉVIN'
// Our base camp at Sesriem, the start of every route in the cockpit.
const CARD_NUMBER = '24.4857 S 15.8013 E'

type Props = { state: MutableRefObject<PortalState>; photo: string | null; reduced: boolean }

// The desert photo with the glass card standing in it, the card's light glued onto the glass and
// the portal that opens on scroll. Two sibling layers: Media (under the hero copy), Over (above it).
export function Portal({ state, photo, reduced }: Props) {
  const media = useRef<HTMLDivElement>(null)
  const over = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)
  const portal = useRef<HTMLDivElement>(null)
  const rim = useRef<HTMLDivElement>(null)
  const fill = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let dirty = true
    let last = ''
    let frame = 0
    const ro = new ResizeObserver(() => {
      dirty = true
    })
    ro.observe(media.current!)
    ro.observe(box.current!)

    const draw = () => {
      frame = requestAnimationFrame(draw)
      const st = state.current
      const key = `${st.scale},${st.face},${st.flash},${st.p}`
      if (!dirty && key === last) return
      dirty = false
      last = key
      const p = reduced ? 0 : st.p
      const m = media.current!
      const b = box.current!
      const W = m.offsetWidth
      const H = m.offsetHeight
      const [bx, by, bw, bh] = [b.offsetLeft, b.offsetTop, b.offsetWidth, b.offsetHeight]

      m.style.transform = over.current!.style.transform = `scale(${st.scale})`
      if (!W || !bw) return // not laid out (hidden): nothing to map yet

      const base = CARD_CORNERS.map(([x, y]) => ({ x: bx + (x / IMG_W) * bw, y: by + (y / IMG_H) * bh })) as Quad
      const c = { x: base.reduce((a, q) => a + q.x, 0) / 4, y: base.reduce((a, q) => a + q.y, 0) / 4 }
      const d = 1 + DOLLY * inOut(seg(p, 0, DOLLY_END))
      b.style.transformOrigin = `${c.x - bx}px ${c.y - by}px`
      b.style.transform = `scale(${d})`
      const inPhoto = scaleQuad(base, c, d)
      const h = ((inPhoto[3].y - inPhoto[0].y + inPhoto[2].y - inPhoto[1].y) / 2) * TURN_HEIGHT
      const turned = lerpQuad(inPhoto, rectQuad(c.x, c.y, (h * PLANE_W) / PLANE_H, h), inOut(seg(p, 0, TURN_END)))
      const coverH = Math.max(H, (W * PLANE_H) / PLANE_W) * OVERHANG
      const cover = rectQuad(W / 2, H / 2, (coverH * PLANE_W) / PLANE_H, coverH)
      const quad = lerpQuad(turned, cover, seg(p, ...GROW) ** 3)
      light.current!.style.transform = portal.current!.style.transform = quadToMatrix3d(PLANE_W, PLANE_H, quad)

      light.current!.style.opacity = String(st.face * (1 - seg(p, ...LIGHT_OFF)))
      rim.current!.style.opacity = String(reduced ? 0 : Math.max(st.flash, seg(p, ...RIM_ON)))
      fill.current!.style.opacity = String(reduced ? 0 : seg(p, ...FILL_ON))
    }
    frame = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
    }
  }, [state, reduced])

  return (
    <>
      <div ref={media} className={s.media} data-layer="media">
        <div ref={box} className={s.photo}>
          {photo && <img src={photo} alt="" />}
        </div>
        <div ref={light} className={`${s.plane} ${s.light}`} aria-hidden="true">
          <div className={s.face}>
            <img className={s.logo} src={`${BRAND}/card-logo.svg`} alt="" />
            <img className={s.chip} src={`${ASSET}/card-chip.svg`} alt="" />
            <span className={`t ${s.name}`}>{CARD_NAME}</span>
            <span className={`t ${s.number}`}>{CARD_NUMBER}</span>
          </div>
        </div>
      </div>
      <div ref={over} className={s.over} data-layer="over" aria-hidden="true">
        <div ref={portal} className={s.plane}>
          <div ref={fill} className={s.fill} />
          <div ref={rim} className={s.rim} />
        </div>
      </div>
    </>
  )
}
