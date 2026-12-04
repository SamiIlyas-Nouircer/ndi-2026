import { useState } from 'react'
import { api, type MissionView } from '../api'
import { AlertBanner } from '../components/AlertBanner'
import { missionEventTitle, missionPosition, missionTime } from '../namib/missionEvents'
import { usePoll } from '../usePoll'

const STATUS = { nominal: 'Nominal', attention: 'Attention', danger: 'Danger' } as const
const loadMission = async () => ({ mission: await api.mission() })

// QG « Star Command »: what the HQ watches remotely.
export function HQ() {
  const { data: s, error } = usePoll(api.hq, 5000)
  const { data: replay, error: missionError, refresh } = usePoll(loadMission, 1000)
  if (replay?.mission) return <MissionHQ mission={replay.mission} connectionError={missionError} refresh={refresh} />
  if (!s) return <p aria-busy="true">{error ?? 'Liaison avec le QG…'}</p>
  return (
    <section>
      {(replay || missionError) && <AlertBanner />}
      <h1>QG Star Command</h1>
      <p className={`card verdict status-${s.status}`}>
        <span className="big">{STATUS[s.status]}</span>
      </p>
      <dl className="facts">
        <dt>Position</dt>
        <dd>
          {s.position.lat}, {s.position.lon} ({s.position.distance_to_camp_km} km du camp)
        </dd>
        <dt>Constantes</dt>
        <dd>
          {s.vitals.heart_rate_bpm} bpm · {s.vitals.body_temp_c} °C · hydratation {s.vitals.hydration_pct} %
        </dd>
        <dt>Vigilance</dt>
        <dd>
          {s.vigilance}
          {s.vigilance_overdue && ' (test en retard)'}
        </dd>
        <dt>Alertes</dt>
        <dd>
          {s.active_alerts} actives, {s.critical_alerts} critiques
        </dd>
        <dt>Protocoles à faire</dt>
        <dd>{s.tasks_due}</dd>
      </dl>
    </section>
  )
}

function MissionHQ({ mission, connectionError, refresh }: {
  mission: MissionView
  connectionError: string | null
  refresh: () => Promise<void>
}) {
  const [acknowledging, setAcknowledging] = useState<string | null>(null)
  const [ackError, setAckError] = useState(false)
  const wearable = mission.devices.wearable

  async function acknowledge(id: string) {
    setAcknowledging(id)
    setAckError(false)
    try {
      await api.acknowledgeMissionHQ(id)
      await refresh()
    } catch {
      setAckError(true)
    } finally {
      setAcknowledging(null)
    }
  }

  return (
    <section>
      <h1>QG Star Command</h1>
      <p>Simulation · Sesriem Canyon · Mission <code>{mission.run_id.slice(0, 8)}</code></p>
      {connectionError && <p role="status">Liaison interrompue · dernier état reçu.</p>}
      {wearable && <dl className="facts">
        <dt>Dernière position de l’explorateur</dt>
        <dd>{missionPosition(wearable.reading.position)} · {missionTime(wearable.reading.observed_at)}</dd>
        <dt>Hydratation simulée</dt>
        <dd>{wearable.reading.reading.hydration_pct} %</dd>
      </dl>}
      <h2>Journal de mission</h2>
      {ackError && <p role="alert">Accusé de réception indisponible. Réessayez.</p>}
      {mission.events.length === 0 && <p>En attente d’événements.</p>}
      <ul className="stack">
        {mission.events.map((event) => (
          <li className="card" key={event.id}>
            <strong>{missionEventTitle(event)}</strong>
            <p>{event.source} · observé à {missionTime(event.observed_at)} · reçu à {missionTime(event.received_at)}</p>
            <p>Position de la source {missionPosition(event.position)}{event.measurement_pct !== null && ` · ${event.measurement_pct} %`}</p>
            {event.evidence_id && <a href={`#/incidents/${encodeURIComponent(event.evidence_id)}`}>Voir les preuves</a>}
            <p><code>{event.id}</code></p>
            {event.hq_acknowledged_at
              ? <p>Accusé par le QG à {missionTime(event.hq_acknowledged_at)}</p>
              : <button type="button" disabled={acknowledging !== null} onClick={() => void acknowledge(event.id)}>Accuser réception</button>}
          </li>
        ))}
      </ul>
    </section>
  )
}
