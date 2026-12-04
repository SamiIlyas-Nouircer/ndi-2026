import type { MissionView } from '../api'
import { Anatomy3D } from '../bodyhealth/Anatomy3D'
import '../bodyhealth/bodyhealth.css'

const riskLabel = { normal: 'Stable', warning: 'Attention', critical: 'Critique' } as const

export function MissionHealthPanel({ health, age }: {
  health: NonNullable<MissionView['health']>
  age?: number
}) {
  return (
    <div className="namib-mission-health" lang="fr">
      <h1>Santé de l’explorateur</h1>
      <p className="namib-location">Bracelet simulé · {riskLabel[health.risk]}{age !== undefined && ` · mesure il y a ${age} s`}</p>
      <dl className="namib-mission-vitals">
        {health.metrics.map((metric) => (
          <div key={metric.id} data-status={metric.status}>
            <dt>{metric.label}</dt>
            <dd>{metric.value === null ? 'Indisponible' : `${metric.value} ${metric.unit}`}</dd>
          </div>
        ))}
      </dl>
      <div className="bh namib-health-anatomy">
        <Anatomy3D zones={health.zones} risk={health.risk} />
      </div>
      <a href="#/bodyhealth">Ouvrir bodyHealth</a>
    </div>
  )
}
