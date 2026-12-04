import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { McpEvent, Snapshot } from '../../api'
import { Desert } from './Desert'
import { stopIndex, STOPS, type StopId } from './gates'
import { Icon } from './icons'
import type { Pins, Stage } from './world/stage'
import { fresh } from './world/trail'

// The scene at the top of the page. Where the browser can draw in 3D, it is a relief model of
// the mission map that a person can turn; everywhere else it is the drawn desert, which also
// shows while the model loads. Decorative either way: the same facts are given in text.

type Props = {
  hour: number
  snap: Snapshot | null
  colours: Record<string, string>
  night: number
  events: McpEvent[] // the activity of the assistants, newest first
  cut: boolean // the AI link is cut
  selected: StopId | null
  onSelect: (stop: StopId | null) => void
}

// Three ways to look at the place, offered in a switch like the cockpit's own.
const VIEWS = [
  { id: 'relief', label: 'Relief' },
  { id: 'ciel', label: 'Vu du ciel' },
  { id: 'dessin', label: 'Dessin' },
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

// The labels pinned on the model, named as on the mission map. The explorer and the robots
// carry a live reading from the cockpit.
function labels(snap: Snapshot | null): Record<string, [name: string, reading?: string]> {
  const battery = (id: string) => {
    const robot = snap?.robots.find((r) => r.id === id)
    return robot ? `${Math.round(robot.battery_pct)} %` : undefined
  }
  return {
    camp: ['Camp de base'],
    summit: ['Dune Elim'],
    canyon: ['Canyon de Sesriem'],
    explorer: ['Explorateur', snap ? `${Math.round(snap.vitals.heart_rate_bpm)} bpm` : undefined],
    rover: ['QrX16', battery('QrX16')],
    scout: ['CH2019', battery('CH2019')],
  }
}

const canModel = () =>
  typeof window !== 'undefined' &&
  'WebGL2RenderingContext' in window &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function World({ hour, snap, colours, night, events, cut, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const held = useRef<{ x: number; y: number } | null>(null)
  const seen = useRef<number | null>(null)
  const [able] = useState(canModel)
  const asked = useRef(keptView() === 'relief' || keptView() === 'ciel') // the person chose the model themselves
  const [view, setView] = useState<View>(() => (able ? (keptView() ?? 'relief') : 'dessin'))
  const [live, setLive] = useState(false)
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

  // Every new request of an assistant leaves the relay as a light on the track. On arrival,
  // only the latest one is replayed.
  useEffect(() => {
    if (!live) return
    const news = fresh(events, seen.current)
    seen.current = news.seen
    for (const one of news.signals) stage.current?.signal(one)
  }, [live, events])

  // « Vu du ciel » lifts the eye above the model.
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

  // Choosing a checkpoint flies the eye to it.
  useEffect(() => {
    if (live) stage.current?.focus(selected ? stopIndex(selected) : null)
  }, [live, selected])

  // Drag the ground to turn the model; the sun has its own handle.
  const hold = (e: PointerEvent<HTMLDivElement>) => {
    if (drawn || (e.target as Element).closest('.sky-body, .pin-stop, .view-switch')) return
    held.current = { x: e.clientX, y: e.clientY }
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget.getBoundingClientRect()
    if (!held.current) {
      if (el.width > 0) stage.current?.sway(((e.clientX - el.left) / el.width) * 2 - 1)
      return
    }
    stage.current?.turn(e.clientX - held.current.x, held.current.y - e.clientY)
    held.current = { x: e.clientX, y: e.clientY }
  }
  const drop = () => {
    held.current = null
  }

  return (
    <div
      className={`world${live && wants ? ' is-live' : ''}${view === 'ciel' ? ' is-sky' : ''}`}
      ref={box}
      onPointerDown={hold}
      onPointerMove={drag}
      onPointerUp={drop}
      onPointerLeave={drop}
    >
      {drawn && <Desert hour={hour} snap={snap} />}
      <canvas className="world-canvas" ref={canvas} role="presentation" />
      {able && (
        <div className="view-switch" role="group" aria-label="Affichage du décor">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => choose(v.id)}>
              {v.label}
            </button>
          ))}
          {view === 'ciel' && (
            <a href="#/map" className="view-link">
              Ouvrir la carte de mission
            </a>
          )}
        </div>
      )}
      {live && !drawn && selected && (
        <p className="scene-caption" aria-hidden="true">
          <strong>{STOPS[stopIndex(selected)].label}</strong>
          {STOPS[stopIndex(selected)].role}
        </p>
      )}
      {live && !drawn && (
        <div className="pins" aria-hidden="true">
          {Object.entries(labels(snap)).map(([id, [name, reading]]) => (
            <span key={id} className={`pin pin-${id}`} data-pin={id} hidden>
              <b>
                {name}
                {reading && <i>{reading}</i>}
              </b>
            </span>
          ))}
          {STOPS.map((s) => (
            <button
              key={s.id}
              type="button"
              tabIndex={-1}
              className={`pin pin-stop${selected === s.id ? ' is-open' : ''}`}
              data-pin={`stop-${s.id}`}
              hidden
              onClick={() => onSelect(selected === s.id ? null : s.id)}
            >
              <span>
                <Icon name={s.id} size={15} />
              </span>
            </button>
          ))}
          <div className="sky-body sun-handle" data-pin="sun" hidden />
        </div>
      )}
    </div>
  )
}
