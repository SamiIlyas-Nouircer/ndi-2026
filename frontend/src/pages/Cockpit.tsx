import { api } from '../api'
import { usePoll } from '../usePoll'

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// Cockpit numérique portable: everything at a glance, big numbers for a tired explorer.
export function Cockpit() {
  const { data: snap, error } = usePoll(api.cockpit, 10_000)
  const { data: forecast } = usePoll(api.forecast, 60_000)

  if (!snap) return <p aria-busy="true">{error ?? 'Connexion aux capteurs…'}</p>
  const { environment: env, position: pos, vitals: v } = snap

  return (
    <section>
      <h1>Cockpit</h1>
      {error && <p className="error">Données figées : {error}</p>}
      <div className="grid">
        <article className="card metric">
          <h2>Air</h2>
          <p className="big">{env.air_temp_c} °C</p>
          <p>Sol {env.ground_temp_c} °C · UV {env.uv_index}</p>
        </article>
        <article className={`card metric ${env.sandstorm ? 'danger' : ''}`}>
          <h2>Vent</h2>
          <p className="big">{env.wind_kmh} km/h</p>
          <p>{env.sandstorm ? 'Tempête de sable' : `Humidité ${env.humidity_pct} %`}</p>
        </article>
        <article className="card metric">
          <h2>Corps</h2>
          <p className="big">{v.body_temp_c} °C</p>
          <p>
            {v.heart_rate_bpm} bpm · SpO2 {v.spo2_pct} % · {v.activity}
          </p>
        </article>
        <article className={`card metric ${v.hydration_pct < 60 ? 'warn' : ''}`}>
          <h2>Hydratation</h2>
          <p className="big">{v.hydration_pct} %</p>
        </article>
        <article className="card metric">
          <h2>Position</h2>
          <p className="big">{pos.distance_to_camp_km} km</p>
          <p>
            du camp · hélisurface {pos.distance_to_helipad_km} km · cap {pos.heading_deg}°
          </p>
        </article>
      </div>

      <h2>Robots</h2>
      <ul className="list">
        {snap.robots.map((r) => (
          <li key={r.id} className={`card ${r.status === 'ok' ? '' : 'warn'}`}>
            <strong>{r.id}</strong> — {r.battery_pct} % · {r.status} : {r.detail}
            <br />
            <small className="muted">{r.role}</small>
            {r.id === 'QrX16' && (
              <div><a className="action-link" href="#/escape">Cyber Escape · Entraînement QrX16</a></div>
            )}
          </li>
        ))}
      </ul>

      {forecast && (
        <>
          <h2>Prévisions</h2>
          <table className="forecast">
            <thead>
              <tr>
                <th>Heure</th>
                <th>Air</th>
                <th>Vent</th>
                <th>Tempête</th>
              </tr>
            </thead>
            <tbody>
              {forecast.map((h) => (
                <tr key={h.time} className={h.storm_risk_pct >= 50 ? 'warn' : ''}>
                  <td>{time(h.time)}</td>
                  <td>{h.air_temp_c} °C</td>
                  <td>{h.wind_kmh} km/h</td>
                  <td>{h.storm_risk_pct} %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}
