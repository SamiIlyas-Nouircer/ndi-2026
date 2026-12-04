import type { BodyWeather } from '../api'

type Props = { weather: BodyWeather | null; error: string | null; onRefresh: () => void }

const BADGE = { critical: 'Danger', warning: 'Vigilance', normal: 'Dégagé' }
const WX_SOURCE = { simulator: 'Simulateur', openweathermap: 'OWM', 'open-meteo': 'Open-Meteo' }

// Weather card: conditions at explorer coordinates plus storm and heat-rise hazard alerts.
export function WeatherWidget({ weather, error, onRefresh }: Props) {
  if (!weather) {
    return error ? (
      <section className="bh-panel bh-weather" aria-label="Météo">
        <div className="bh-row">
          <h2 className="bh-caps">Météo</h2>
          <button type="button" className="bh-link" onClick={onRefresh}>
            Réessayer
          </button>
        </div>
        <p className="bh-small bh-muted">{error}</p>
      </section>
    ) : (
      <section className="bh-panel bh-weather bh-small" aria-busy="true">
        Chargement de la météo…
      </section>
    )
  }

  const level = weather.alerts.some((a) => a.severity === 'critical')
    ? 'critical'
    : weather.alerts.length > 0
      ? 'warning'
      : 'normal'

  return (
    <section className={`bh-panel bh-weather wx-${level}`} aria-label="Météo">
      <div className="bh-row">
        <span className="bh-row-tight bh-min">
          <h2 className="bh-caps">Météo</h2>
          <span className="bh-wx-place">{weather.location}</span>
        </span>
        <span className="bh-row-tight">
          {weather.source && <span className="bh-tag">{WX_SOURCE[weather.source]}</span>}
          <span className={`bh-badge risk-${level}`}>{BADGE[level]}</span>
        </span>
      </div>

      <div className="bh-row bh-wx-now">
        <span className="bh-row-tight">
          <span className="bh-wx-temp bh-mono">{weather.temp_c}°C</span>
          <span className="bh-small">Ressenti {weather.feels_like_c} °C</span>
        </span>
        <span className="bh-wx-sky">
          <strong>{weather.description}</strong>
          <span className="bh-block">
            Vent {Math.round(weather.wind_kmh)} km/h · {Math.round(weather.humidity_pct)} % HR
          </span>
        </span>
      </div>

      {weather.alerts.length > 0 && (
        <ul className="bh-stack-tight bh-wx-alerts">
          {weather.alerts.map((a) => (
            <li key={a.type} className={`bh-wx-alert sev-${a.severity}`}>
              <strong>{a.title}</strong>
              <span className="bh-block">{a.detail}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
