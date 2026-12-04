import type { BodyHealth, MetricId } from '../api'
import { Icon, type IconName } from './Icon'
import { STATUS_LABEL } from './labels'

const ICON: Record<MetricId, IconName> = { heart_rate: 'heart', body_temp: 'thermo', spo2: 'lungs', hydration: 'drop' }
const GRID_IDS: MetricId[] = ['heart_rate', 'body_temp', 'spo2']

type Props = {
  data: BodyHealth
  busy: boolean
  onToggleSensor: () => void
  onOpenCustom: () => void
}

// 2x3 compact grid: HR, Body Temp, SpO2, Resp. Rate, Activity (0-100 + Active/Inactive), Sensor Link (+ Custom Input),
// plus a compact Hydration strip below so desert dehydration readings stay immediately visible.
export function VitalCards({ data, busy, onToggleSensor, onOpenCustom }: Props) {
  const coreMetrics = data.metrics.filter((m) => GRID_IDS.includes(m.id))
  const hydration = data.metrics.find((m) => m.id === 'hydration')
  const respStatus = data.connected ? (data.resp_rate_status ?? 'normal') : 'unavailable'
  const respValue = data.connected ? (data.resp_rate_bpm ?? '—') : '—'
  const active = data.activity === 'marche'
  const actScore = data.connected ? (data.activity_score ?? (active ? 72 : 14)) : 0

  return (
    <section className="bh-panel" aria-labelledby="bh-vitals-title">
      <div className="bh-panel-head">
        <h2 id="bh-vitals-title">Constantes</h2>
        <span className="bh-tag">{data.custom_active ? 'Personnalisé' : 'Simulé'}</span>
      </div>

      <div className="bh-vitals">
        {coreMetrics.map((m) => (
          <div key={m.id} className={`bh-metric st-${m.status}`}>
            <div className="bh-metric-head">
              <span className={`bh-metric-name ic-${m.id}`}>
                <Icon name={ICON[m.id]} size={14} />
                {m.label}
              </span>
              <span className="bh-dot" title={STATUS_LABEL[m.status]} />
            </div>
            <p className="bh-reading">
              <span className="bh-value bh-mono">{m.value ?? '—'}</span> <span className="bh-unit">{m.unit}</span>
            </p>
            <p className="bh-small">{STATUS_LABEL[m.status]}</p>
          </div>
        ))}

        <div className={`bh-metric st-${respStatus}`}>
          <div className="bh-metric-head">
            <span className="bh-metric-name ic-resp">
              <Icon name="wind" size={14} />
              Fréq. resp.
            </span>
            <span className="bh-dot" title={STATUS_LABEL[respStatus]} />
          </div>
          <p className="bh-reading">
            <span className="bh-value bh-mono">{respValue}</span> <span className="bh-unit">resp/m</span>
          </p>
          <p className="bh-small">{STATUS_LABEL[respStatus]}</p>
        </div>

        <div className={`bh-metric ${data.connected ? 'st-normal' : 'st-unavailable'}`}>
          <div className="bh-metric-head">
            <span className="bh-metric-name ic-activity">
              <Icon name="activity" size={14} />
              Activité
            </span>
            <span className="bh-small bh-mono">{data.connected ? `${actScore}/100` : '—'}</span>
          </div>
          <p className="bh-reading">
            <span className="bh-value bh-mono">{data.activity.toUpperCase()}</span>
          </p>
          <p className="bh-small">{active ? 'Actif' : 'Inactif'}</p>
        </div>

        <div className="bh-metric bh-sensor">
          <div className="bh-metric-head">
            <span className="bh-metric-name ic-sensor">
              <Icon name="sensor" size={14} />
              Capteur
            </span>
            <span className="bh-small bh-strong">{data.connected ? 'relié' : 'coupé'}</span>
          </div>
          <div className="bh-sensor-btns">
            <button
              type="button"
              className={`bh-toggle ${data.connected ? 'is-on' : 'is-off'}`}
              disabled={busy}
              onClick={onToggleSensor}
            >
              {busy ? '…' : data.connected ? 'Déconnecter' : 'Reconnecter'}
            </button>
            <button type="button" className="bh-chip bh-custom-btn" disabled={busy} onClick={onOpenCustom} title="Saisie manuelle">
              <Icon name="sliders" size={12} /> Saisie
            </button>
          </div>
        </div>
      </div>

      {hydration && (
        <div className={`bh-hydration st-${hydration.status}`}>
          <div className="bh-row">
            <span className="bh-metric-name ic-hydration">
              <Icon name="drop" size={13} />
              {hydration.label}
            </span>
            <span className="bh-mono bh-strong">
              {hydration.value ?? '—'} {hydration.unit} · <span className="bh-small">{STATUS_LABEL[hydration.status]}</span>
            </span>
          </div>
          <div className="bh-hydr-bar">
            <span style={{ width: `${hydration.value ?? 0}%` }} />
          </div>
        </div>
      )}
    </section>
  )
}
