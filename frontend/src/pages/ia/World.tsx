import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { Snapshot } from '../../api'
import { Desert } from './Desert'
import type { Pins, Stage, Tone } from './world/stage'

// The scene at the top of the page. Where the browser can draw in 3D, it is a relief model of
// the mission map that a person can turn; everywhere else it is the drawn desert, which also
// shows while the model loads. Decorative either way: the same facts are given in text.

type Props = {
  hour: number
  snap: Snapshot | null
  colours: Record<string, string>
  night: number
  cut: boolean // the AI link is cut
  beat?: { id: number; tone: Tone } | null // the latest request of an assistant, and how it ended
}

// Three ways to look at the place, offered in a switch like the cockpit's own.
const VIEWS = [
  { id: 'relief', label: 'Relief' },
  { id: 'ciel', label: 'From the sky' },
  { id: 'dessin', label: 'Drawing' },
] as const
type View = (typeof VIEWS)[number]['id']
const KEPT = 'namib.ia.vue'

// The view a person chose last time, if they chose one and the browser lets us remember it.
function keptView(): View | null {
  try {
    const kept = localStorage.getItem(KEPT)
    return VIEWS.some((v) => v.id === kept) ? (kept as View) : null
  } catch {
    return null
  }
}

// What each robot does and how it is, in the words of this page (the cockpit says them in French).
const JOBS: Record<string, string> = { QrX16: 'pack mule, comes back to camp by itself', CH2019: 'patrols around the camp' }
const STATES: Record<string, string> = { ok: 'ok', alerte: 'alert', 'batterie faible': 'low battery' }

// The labels pinned on the model, named as on the mission map. The explorer and the robots
// carry a live reading from the cockpit, and more of it when the pointer rests on them.
function labels(snap: Snapshot | null): Record<string, [name: string, reading?: string, more?: string]> {
  const robot = (id: string): [string, string?, string?] => {
    const found = snap?.robots.find((r) => r.id === id)
    return found ? [id, `${Math.round(found.battery_pct)}%`, `${JOBS[id] ?? found.role} · ${STATES[found.status] ?? found.status}`] : [id]
  }
  const body = snap?.vitals
  return {
    camp: ['Base camp'],
    summit: ['Elim Dune'],
    canyon: ['Sesriem Canyon'],
    explorer: body
      ? ['Explorer', `${Math.round(body.heart_rate_bpm)} bpm`, `hydration ${Math.round(body.hydration_pct)}% · SpO₂ ${Math.round(body.spo2_pct)}%`]
      : ['Explorer'],
    rover: robot('QrX16'),
    scout: robot('CH2019'),
  }
}

const canModel = () =>
  typeof window !== 'undefined' &&
  'WebGL2RenderingContext' in window &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function World({ hour, snap, colours, night, cut, beat = null }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const held = useRef<{ x: number; y: number } | null>(null)
  const [able] = useState(canModel)
  const asked = useRef(keptView() === 'relief' || keptView() === 'ciel') // the person chose the model themselves
  const [view, setView] = useState<View>(() => (able ? (keptView() ?? 'relief') : 'dessin'))
  const [live, setLive] = useState(false)
  const [turned, setTurned] = useState(false) // the person has taken hold of the model once: no need to say how
  const wants = able && view !== 'dessin'
  const drawn = !live || !wants

  // The model is only fetched and built when it is wanted. If the device has no graphics card,
  // or cannot keep up, the page goes back to the drawing by itself.
  useEffect(() => {
    if (!wants) return
    let gone = false
    let watch: ResizeObserver | undefined
    let sight: IntersectionObserver | undefined
    const giveUp = () => {
      if (!gone) setView('dessin')
    }
    import('./world/stage')
      .then(({ createStage }) => {
        const el = box.current
        if (gone || !el || !canvas.current) return
        const onPins = (pins: Pins) => {
          for (const tag of el.querySelectorAll<HTMLElement>('[data-pin]')) {
            const { x, y, seen } = pins[tag.dataset.pin as keyof Pins]
            tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
            tag.hidden = !seen
          }
        }
        const made = createStage(canvas.current, { onPins, onSlow: giveUp, insist: asked.current })
        stage.current = made
        made.resize(el.clientWidth, el.clientHeight)
        watch = new ResizeObserver(() => made.resize(el.clientWidth, el.clientHeight))
        watch.observe(el)
        sight = new IntersectionObserver(([entry]) => made.rest(!entry.isIntersecting))
        sight.observe(el)
        setLive(true)
      })
      .catch(giveUp)
    return () => {
      gone = true
      watch?.disconnect()
      sight?.disconnect()
      stage.current?.dispose()
      stage.current = null
      setLive(false)
    }
  }, [wants])

  useEffect(() => {
    if (!live) return
    const env = snap?.environment
    stage.current?.show({
      hour,
      colours,
      night,
      storm: env?.sandstorm ?? false,
      wind: env?.wind_kmh ?? 15,
      walking: snap?.vitals.activity === 'marche',
      cut,
    })
  }, [live, hour, colours, night, snap, cut])

  // Every request of an assistant makes the mast of the camp flash, in the colour of how it ended.
  const [beatId, beatTone] = [beat?.id, beat?.tone]
  useEffect(() => {
    if (live && beatTone) stage.current?.flash(beatTone)
  }, [live, beatId, beatTone])

  // « From the sky » lifts the eye above the model.
  useEffect(() => {
    if (live) stage.current?.overview(view === 'ciel')
  }, [live, view])
  const choose = (next: View) => {
    setView(next)
    if (next !== 'dessin') {
      asked.current = true
      stage.current?.insist()
    }
    try {
      localStorage.setItem(KEPT, next)
    } catch {
      // private browsing: the choice lasts as long as the page
    }
  }

  // The whole top of the page, the scene and the line of defense under it, can fill the screen
  // for a projector.
  const fill = () => {
    const top = box.current?.closest('.ia-top')
    if (document.fullscreenElement) void document.exitFullscreen?.()
    else void top?.requestFullscreen?.()
  }

  // Drag the ground to turn the model; the sun has its own handle.
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    if (drawn || (e.target as Element).closest('.sky-body, .view-switch')) return
    held.current = { x: e.clientX, y: e.clientY }
    setTurned(true)
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget.getBoundingClientRect()
    if (!held.current) {
      if (el.width > 0) stage.current?.sway(((e.clientX - el.left) / el.width) * 2 - 1, el.height > 0 ? ((e.clientY - el.top) / el.height) * 2 - 1 : 0)
      return
    }
    stage.current?.turn(e.clientX - held.current.x, held.current.y - e.clientY)
    held.current = { x: e.clientX, y: e.clientY }
  }
  const drop = () => {
    held.current = null
  }
  const leave = () => {
    drop()
    stage.current?.settle()
  }

  return (
    <div
      className={`world${live && wants ? ' is-live' : ''}${view === 'ciel' ? ' is-sky' : ''}`}
      ref={box}
      onPointerDown={hold}
      onPointerMove={drag}
      onPointerUp={drop}
      onPointerLeave={leave}
    >
      {drawn && <Desert hour={hour} snap={snap} />}
      {/* A new canvas each time the model opens: the last one gave its graphics context back when it closed. */}
      {wants && <canvas className="world-canvas" ref={canvas} role="presentation" />}
      {able && (
        <div className="view-switch" role="group" aria-label="View of the scene">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => choose(v.id)}>
              {v.label}
            </button>
          ))}
          <button type="button" className="fill" onClick={fill}>
            Full screen
          </button>
          {view === 'ciel' && (
            <a href="#/map" className="view-link">
              Open the mission map
            </a>
          )}
        </div>
      )}
      {live && !drawn && !turned && (
        <p className="scene-hint" aria-hidden="true">
          Drag to look around
        </p>
      )}
      {live && !drawn && (
        <div className="pins" aria-hidden="true">
          {Object.entries(labels(snap)).map(([id, [name, reading, more]]) => (
            <span key={id} className={`pin pin-${id}`} data-pin={id} hidden>
              <b>
                {name}
                {reading && <i>{reading}</i>}
                {more && <u>{more}</u>}
              </b>
            </span>
          ))}
          <div className="sky-body sun-handle" data-pin="sun" hidden />
        </div>
      )}
    </div>
  )
}
