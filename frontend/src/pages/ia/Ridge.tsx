import { useState, type CSSProperties, type PointerEvent } from 'react'
import type { McpEvent, McpOutcome } from '../../api'
import { arrivals, count, journey, STOPS, stopIndex, tally, type Audit, type Packet, type StopId } from './gates'
import { Icon } from './icons'

const KEPT = 14 // requests kept on the track at once

// The line of defense: the path a request travels on the server, drawn as a dashed track with
// its seven checkpoints, each with its name and what it has counted. Every new request is a
// marker that runs along the track and stops where the server stopped it. Each checkpoint can
// be opened to see what it guards and to filter the logbook.
export function Ridge({
  events,
  byOutcome,
  cut = false,
  selected = null,
  onSelect = () => {},
  waiting = 0,
  audit = null,
}: {
  events: McpEvent[] // the activity of the assistants, newest first
  byOutcome: Partial<Record<McpOutcome, number>>
  cut?: boolean
  selected?: StopId | null
  onSelect?: (stop: StopId | null) => void
  waiting?: number // proposals that wait for a person
  audit?: Audit | null // the audit of the defences, while it runs and just after
}) {
  const latest = events[0] ?? null
  const [flow, setFlow] = useState<{ seen: number | null; packets: Packet[] }>({ seen: null, packets: [] })
  // The feed was read again: the new requests join the ones still on the track.
  if (latest && latest.id !== flow.seen) {
    setFlow({ seen: latest.id, packets: [...flow.packets, ...arrivals(events, flow.seen)].slice(-KEPT) })
  }
  // The card leans a little toward the pointer (in CSS, where the device has one and motion is welcome).
  const lean = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return
    e.currentTarget.style.setProperty('--tx', (((e.clientX - box.left) / box.width) * 2 - 1).toFixed(2))
    e.currentTarget.style.setProperty('--ty', (((e.clientY - box.top) / box.height) * 2 - 1).toFixed(2))
  }
  const level = (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.style.removeProperty('--tx')
    e.currentTarget.style.removeProperty('--ty')
  }
  const j = latest ? journey(latest.outcome) : null
  const end = j ? stopIndex(j.stop) : -1
  const open = STOPS.find((s) => s.id === selected)
  return (
    <figure className={`ridge${cut ? ' is-cut' : ''}`} onPointerMove={lean} onPointerLeave={level}>
      <div className="ridge-track">
        {cut && <span className="ridge-barrier" aria-hidden="true" />}
        {flow.packets.map((p) => (
          <span
            key={p.id}
            className={`ridge-packet tone-${p.tone}`}
            style={{ '--to': p.to, '--wait': `${p.wait}s` } as CSSProperties}
            aria-hidden="true"
          />
        ))}
        <ol className="ridge-stops">
          {STOPS.map((s, i) => {
            const here = j?.stop === s.id ? ` is-${j.tone}` : ''
            const flagged = j?.flagged === s.id ? ' is-flagged' : ''
            const passed = i < end && !flagged ? ' is-passed' : ''
            const chosen = selected === s.id ? ' is-open' : ''
            const asked = s.id === 'humain' && waiting > 0
            return (
              <li key={s.id} className={`ridge-stop${here}${flagged}${passed}${chosen}${asked ? ' is-asked' : ''}`}>
                <button
                  type="button"
                  className="ridge-node"
                  aria-pressed={selected === s.id}
                  aria-label={`${s.label} check: ${s.role}${asked ? `, ${waiting} waiting` : ''}`}
                  onClick={() => onSelect(selected === s.id ? null : s.id)}
                >
                  <Icon name={s.id} size={21} />
                  {asked && <em>{waiting}</em>}
                </button>
                <span className="ridge-label">{s.label}</span>
                <span className={`ridge-count${count(s.id, byOutcome) ? ' has-some' : ''}`}>{tally(s.id, byOutcome)}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <figcaption aria-live="polite">
        {audit ? (
          <>
            <strong>Defence audit.</strong>{' '}
            {audit.running ? 'The server is attacking itself…' : `${audit.total} attacks launched, ${audit.held} repelled.`}
          </>
        ) : cut ? (
          <>
            <strong>Link cut.</strong> No AI can reach the site until a person restores it.
          </>
        ) : open ? (
          <>
            <strong>{open.label}</strong>: {open.role}. {tally(open.id, byOutcome)}. The logbook now shows this
            check only.
          </>
        ) : latest && j ? (
          <>
            Latest request, <strong>{latest.name}</strong>: {j.sentence}.
          </>
        ) : (
          'No request yet. Connect an AI to watch it go through the checks.'
        )}
      </figcaption>
    </figure>
  )
}
