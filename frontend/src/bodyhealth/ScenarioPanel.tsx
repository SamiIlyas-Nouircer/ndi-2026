import type { BodyScenario } from '../api'
import { RISK_LABEL } from './labels'

type Props = {
  scenarios: BodyScenario[]
  activeId: string | null
  autoSim: boolean
  nextInS: number | null
  busy: boolean
  onStart: (id: string) => void
  onRandom: () => void
  onToggleAuto: (enabled: boolean) => void
  onStop: () => void
  onReset: () => void
}

// Demo situations + random auto-simulation controls for real-time testing.
export function ScenarioPanel({
  scenarios,
  activeId,
  autoSim,
  nextInS,
  busy,
  onStart,
  onRandom,
  onToggleAuto,
  onStop,
  onReset,
}: Props) {
  return (
    <div className="bh-stack">
      <div className="bh-row">
        <button
          type="button"
          className={`bh-chip ${autoSim ? 'ok' : ''}`}
          aria-pressed={autoSim}
          disabled={busy}
          onClick={() => onToggleAuto(!autoSim)}
        >
          Auto : {autoSim ? `ON${nextInS !== null ? ` (${nextInS} s)` : ''}` : 'OFF'}
        </button>
        <span className="bh-row-tight">
          <button type="button" className="bh-chip" disabled={busy} onClick={onRandom}>
            Aléatoire
          </button>
          {activeId && (
            <button type="button" className="bh-chip warn" disabled={busy} onClick={onStop}>
              Arrêter
            </button>
          )}
          <button type="button" className="bh-chip" disabled={busy} onClick={onReset}>
            Réinitialiser
          </button>
        </span>
      </div>
      <ul className="bh-scroll bh-stack-tight">
        {scenarios.map((s) => {
          const active = s.id === activeId
          return (
            <li key={s.id}>
              <button
                type="button"
                className={`bh-scenario ${active ? 'active' : ''}`}
                aria-pressed={active}
                disabled={busy}
                onClick={() => onStart(s.id)}
              >
                <span className="bh-row">
                  <span className="bh-scenario-name">
                    <span className={`bh-dot risk-${s.risk}`} />
                    {s.name}
                  </span>
                  <span className={`bh-badge risk-${s.risk}`}>{RISK_LABEL[s.risk]}</span>
                </span>
                {active && <span className="bh-small bh-block">{s.description}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
