import type { EmergencyEvent, Sos } from '../api'
import { Icon } from './Icon'
import { SOS_STATUS_LABEL, clock, coords } from './labels'

type Props = {
  log: Sos[]
  emergencyHistory?: EmergencyEvent[]
  busy: boolean
  onSos: () => void
  onAck: (id: string) => void
}

const STATUS_TONE: Record<Sos['status'], string> = {
  transmis: 'risk-normal',
  en_attente: 'risk-warning',
  echec: 'risk-critical',
}

// Simulated relay to the HQ « Star Command »: latest receipt, SOS log, and persistent emergency timeline.
export function SosPanel({ log, emergencyHistory = [], busy, onSos, onAck }: Props) {
  const latest = log[0]
  return (
    <div className="bh-stack">
      <div className="bh-row">
        <span className="bh-small">Relais simulé vers le QG Star Command</span>
        <button type="button" className="bh-sos small" disabled={busy} onClick={onSos}>
          <Icon name="sos" size={14} /> Envoyer un SOS
        </button>
      </div>

      {latest && (
        <div className="bh-receipt">
          <div className="bh-row">
            <span className="bh-mono bh-strong">{latest.id}</span>
            <span className={`bh-badge ${STATUS_TONE[latest.status]}`}>{SOS_STATUS_LABEL[latest.status]}</span>
          </div>
          <p className="bh-strong">{latest.incident_title ?? 'SOS manuel de l’explorateur'}</p>
          <p className="bh-small">
            <Icon name="pin" size={12} /> {coords(latest.lat, latest.lon)} · {latest.trigger}
          </p>
        </div>
      )}

      {log.length === 0 ? (
        <p className="bh-empty">Aucun SOS ni escalade enregistré.</p>
      ) : (
        <ul className="bh-scroll bh-stack-tight">
          {log.map((s) => (
            <li key={s.id} className="bh-log-item">
              <span className="bh-log-text">
                <span>
                  <span className="bh-mono bh-strong">{s.id}</span> <span className="bh-small">{clock(s.at)}</span>
                </span>
                <span className="bh-small">{s.incident_title ?? 'SOS manuel'}</span>
              </span>
              {s.acknowledged ? (
                <span className="bh-badge risk-normal">Vu</span>
              ) : (
                <button type="button" className="bh-chip" onClick={() => onAck(s.id)}>
                  Acquitter
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {emergencyHistory.length > 0 && (
        <div className="bh-stack-tight">
          <p className="bh-small bh-strong">Historique conservé ({emergencyHistory.length})</p>
          <ul className="bh-scroll-sm bh-stack-tight">
            {emergencyHistory.slice(0, 10).map((e) => (
              <li key={e.id} className="bh-log-item">
                <span className="bh-log-text">
                  <span>
                    <span className="bh-mono">{clock(e.at)}</span> · <span className="bh-strong">{e.title}</span>
                  </span>
                  <span className="bh-small">{e.detail}</span>
                </span>
                <span className={`bh-badge risk-${e.severity}`}>{e.kind}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
