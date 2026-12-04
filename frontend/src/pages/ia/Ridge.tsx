import type { CSSProperties } from 'react'
import type { McpEvent, McpOutcome } from '../../api'
import { journey, STOPS, stopIndex, tally, type StopId } from './gates'
import { Icon } from './icons'

const LAST = STOPS.length - 1

// The track winds across the sand: one and a half waves. The same formula places the
// checkpoints and moves the marker in CSS (top = 34px - 14px * sin(t * 3π)).
const TRACK = Array.from({ length: 61 }, (_, i) => {
  const t = i / 60
  return `${i ? 'L' : 'M'}${(t * 100).toFixed(2)} ${(34 - 14 * Math.sin(t * 3 * Math.PI)).toFixed(2)}`
}).join(' ')

const at = (i: number) => ({ '--t': i / LAST }) as CSSProperties

// The line of defense: the path a request travels on the server. The latest request is a
// marker that runs along the track and stops where the server stopped it. Each checkpoint
// can be opened to see what it guards and to filter the logbook.
export function Ridge({
  latest,
  byOutcome,
  cut = false,
  selected = null,
  onSelect = () => {},
}: {
  latest: McpEvent | null
  byOutcome: Partial<Record<McpOutcome, number>>
  cut?: boolean
  selected?: StopId | null
  onSelect?: (stop: StopId | null) => void
}) {
  const j = latest ? journey(latest.outcome) : null
  const end = j ? stopIndex(j.stop) : -1
  const open = STOPS.find((s) => s.id === selected)
  return (
    <figure className={`ridge${cut ? ' is-cut' : ''}`}>
      <div className="ridge-track">
        <svg className="ridge-path" viewBox="0 0 100 68" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d={TRACK} />
        </svg>
        {cut && <span className="ridge-barrier" style={at(0.5)} aria-hidden="true" />}
        {latest && j && (
          <span
            key={latest.id}
            className={`ridge-packet tone-${j.tone}`}
            style={{ '--to': end / LAST } as CSSProperties}
            aria-hidden="true"
          />
        )}
        <ol className="ridge-stops">
          {STOPS.map((s, i) => {
            const here = j?.stop === s.id ? ` is-${j.tone}` : ''
            const flagged = j?.flagged === s.id ? ' is-flagged' : ''
            const passed = i < end && !flagged ? ' is-passed' : ''
            const chosen = selected === s.id ? ' is-open' : ''
            return (
              <li key={s.id} className={`ridge-stop${here}${flagged}${passed}${chosen}`} style={at(i)}>
                <button
                  type="button"
                  className="ridge-node"
                  aria-pressed={selected === s.id}
                  aria-label={`Contrôle ${s.label} : ${s.role}`}
                  onClick={() => onSelect(selected === s.id ? null : s.id)}
                >
                  <Icon name={s.id} size={25} />
                </button>
                <span className="ridge-label">{s.label}</span>
                <span className="ridge-count">{tally(s.id, byOutcome)}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <figcaption aria-live="polite">
        {cut ? (
          <>
            <strong>Liaison coupée.</strong> Aucune IA ne peut joindre le site tant qu'une personne ne la rétablit
            pas.
          </>
        ) : open ? (
          <>
            <strong>{open.label}</strong> : {open.role}. {tally(open.id, byOutcome)}. Le journal de bord ne montre
            plus que ce contrôle.
          </>
        ) : latest && j ? (
          <>
            Dernière demande, <strong>{latest.name}</strong> : {j.sentence}.
          </>
        ) : (
          "Aucune demande pour l'instant. Branchez une IA pour la voir passer les contrôles."
        )}
      </figcaption>
    </figure>
  )
}
