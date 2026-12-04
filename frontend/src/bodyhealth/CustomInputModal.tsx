import { useState } from 'react'
import type { BodyHealth, TelemetryIn } from '../api'
import { Icon } from './Icon'

type Props = {
  data: BodyHealth
  busy: boolean
  onApply: (payload: TelemetryIn) => void
  onClose: () => void
}

// Modal for injecting custom simulated telemetry readings into the hybrid detection engine.
export function CustomInputModal({ data, busy, onApply, onClose }: Props) {
  const val = (id: string) => data.metrics.find((m) => m.id === id)?.value
  const [hr, setHr] = useState(String(val('heart_rate') ?? 78))
  const [temp, setTemp] = useState(String(val('body_temp') ?? 37.0))
  const [spo2, setSpo2] = useState(String(val('spo2') ?? 98))
  const [resp, setResp] = useState(String(data.resp_rate_bpm ?? 16))
  const [hydr, setHydr] = useState(String(val('hydration') ?? 75))
  const [score, setScore] = useState(String(data.activity_score ?? 60))
  const [activity, setActivity] = useState<'marche' | 'repos'>(data.activity === 'marche' ? 'marche' : 'repos')

  function submit() {
    onApply({
      heart_rate_bpm: Number(hr),
      body_temp_c: Number(temp),
      spo2_pct: Number(spo2),
      resp_rate_bpm: Number(resp),
      hydration_pct: Number(hydr),
      activity_score: Number(score),
      activity,
    })
  }

  return (
    <div className="bh-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="bh-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bh-custom-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bh-modal-head">
          <h2 id="bh-custom-title">Saisie télémétrique personnalisée</h2>
          <button type="button" className="bh-chip" aria-label="Fermer" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <form
          className="bh-modal-form"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="bh-form-grid">
            <label>
              Pouls (bpm)
              <input type="number" min={25} max={230} value={hr} onInput={(e) => setHr(e.currentTarget.value)} required />
            </label>
            <label>
              Température (°C)
              <input type="number" step="0.1" min={30} max={45} value={temp} onInput={(e) => setTemp(e.currentTarget.value)} required />
            </label>
            <label>
              SpO2 (%)
              <input type="number" min={50} max={100} value={spo2} onInput={(e) => setSpo2(e.currentTarget.value)} required />
            </label>
            <label>
              Fréq. resp. (resp/m)
              <input type="number" min={4} max={60} value={resp} onInput={(e) => setResp(e.currentTarget.value)} required />
            </label>
            <label>
              Hydratation (%)
              <input type="number" step="any" min={0} max={100} value={hydr} onInput={(e) => setHydr(e.currentTarget.value)} required />
            </label>
            <label>
              Activité (0–100)
              <input type="number" min={0} max={100} value={score} onInput={(e) => setScore(e.currentTarget.value)} required />
            </label>
          </div>
          <label>
            État d'activité
            <select value={activity} onChange={(e) => setActivity(e.currentTarget.value as 'marche' | 'repos')}>
              <option value="marche">Actif (Marche)</option>
              <option value="repos">Inactif (Repos)</option>
            </select>
          </label>

          <div className="bh-modal-actions">
            {data.custom_active && (
              <button type="button" className="bh-chip warn" disabled={busy} onClick={() => onApply({ clear: true })}>
                Revenir au simulateur
              </button>
            )}
            <button type="button" className="bh-chip" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="bh-btn-primary" disabled={busy}>
              Appliquer
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
