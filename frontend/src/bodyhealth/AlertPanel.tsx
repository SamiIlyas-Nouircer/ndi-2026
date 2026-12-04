import type { Escalation, Incident } from '../api'
import { structureLabel } from '../components/anatomy/anatomyCatalog'
import { Icon } from './Icon'
import { ESCALATION_LABEL, SOURCE_LABEL, ZONE_LABEL, clock } from './labels'

type Props = {
  incidents: Incident[]
  escalation: Escalation
  busy: boolean
  onAck: (id: string) => void
  onResolve: (id: string) => void
  onSos: (incidentId: string) => void
  onSelectStructure?: (key: string) => void
}

// Active incidents, with BODYGUARD's 15 s auto-escalation countdown on top when a critical one is unanswered.
export function AlertPanel({ incidents, escalation, busy, onAck, onResolve, onSos, onSelectStructure }: Props) {
  if (incidents.length === 0) {
    return (
      <section className="bh-allclear">
        <h2>
          <Icon name="check" size={20} /> Aucun incident médical
        </h2>
        <p className="bh-small">Toutes les constantes simulées sont dans les plages de référence, aucun symptôme signalé.</p>
      </section>
    )
  }

  const waiting = escalation.status === 'awaiting_confirmation' && escalation.incident_id
  return (
    <section className="bh-stack" aria-label="Incidents en cours">
      {waiting && (
        <div className="bh-countdown" role="alert">
          <div className="bh-row">
            <strong className="bh-caps">Escalade automatique</strong>
            <span className="bh-count bh-mono">{escalation.remaining_s} s</span>
          </div>
          <p>Incident critique sans réponse : confirmez que vous allez bien, ou envoyez le SOS sans attendre.</p>
          <div className="bh-row-tight">
            <button type="button" className="bh-ok" disabled={busy} onClick={() => onAck(waiting)}>
              Je vais bien
            </button>
            <button type="button" className="bh-sos wide" disabled={busy} onClick={() => onSos(waiting)}>
              <Icon name="sos" size={14} /> Envoyer le SOS
            </button>
          </div>
        </div>
      )}

      {incidents.map((i) => {
        const structs = i.structures ?? []
        return (
          <article key={i.id} className={`bh-incident sev-${i.severity}`}>
            <div className="bh-row bh-top">
              <div className="bh-incident-title">
                <Icon name="alert" size={16} />
                <div>
                  <h3>{i.title}</h3>
                  <p className="bh-small">
                    {i.id} · détecté à {clock(i.detected_at)} · {i.status === 'active' ? 'actif' : 'acquitté'}
                  </p>
                </div>
              </div>
              <span className={`bh-badge risk-${i.severity}`}>{i.severity === 'critical' ? 'CRITIQUE' : 'ATTENTION'}</span>
            </div>
            <p className="bh-text">{i.description}</p>
            <p className="bh-basis">
              <span>Origine : </span>
              <strong>{SOURCE_LABEL[i.source] ?? i.source}</strong>
              {i.basis_detail && <span className="bh-block">{i.basis_detail}</span>}
            </p>
            {structs.length > 0 ? (
              <div className="bh-row-tight">
                <span className="bh-small bh-strong">3D :</span>
                {structs.map((k) => (
                  <button key={k} type="button" className="bh-zone-chip" onClick={() => onSelectStructure?.(k)}>
                    {structureLabel(k)}
                  </button>
                ))}
              </div>
            ) : (
              i.zones.length > 0 && (
                <p className="bh-row-tight">
                  <span className="bh-small bh-strong">Zones :</span>
                  {i.zones.map((z) => (
                    <span key={z} className="bh-zone-chip">
                      {ZONE_LABEL[z]}
                    </span>
                  ))}
                </p>
              )
            )}
            <div className="bh-row bh-incident-foot">
              <span className="bh-small">
                Escalade :{' '}
                <strong>{escalation.incident_id === i.id ? ESCALATION_LABEL[escalation.status] : 'Aucune'}</strong>
              </span>
              <span className="bh-row-tight">
                {i.status === 'active' && (
                  <button type="button" className="bh-chip" disabled={busy} onClick={() => onAck(i.id)}>
                    Acquitter
                  </button>
                )}
                <button type="button" className="bh-chip ok" disabled={busy} onClick={() => onResolve(i.id)}>
                  Résoudre
                </button>
              </span>
            </div>
          </article>
        )
      })}
    </section>
  )
}
