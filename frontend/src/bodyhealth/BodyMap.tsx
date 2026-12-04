import type { BodyRisk, BodyZone, MetricStatus } from '../api'
import { RISK_LABEL, STATUS_LABEL, ZONES, ZONE_LABEL } from './labels'

type Zones = Partial<Record<BodyZone, MetricStatus>>

// Front view: the explorer faces us, so his left side is on the right of the drawing.
const LIMBS: { zone: BodyZone; x: number; y: number; w: number; h: number }[] = [
  { zone: 'bras_d', x: 34, y: 84, w: 24, h: 140 },
  { zone: 'bras_g', x: 142, y: 84, w: 24, h: 140 },
  { zone: 'jambe_d', x: 67, y: 212, w: 30, h: 192 },
  { zone: 'jambe_g', x: 103, y: 212, w: 30, h: 192 },
]

// 2D body, used when WebGL is unavailable: zones glow with the worst status that touches them.
export function BodyMap({ zones, risk }: { zones: Zones; risk: BodyRisk }) {
  const status = (z: BodyZone) => zones[z] ?? 'normal'
  const cls = (z: BodyZone) => `zone zone-${status(z)}`
  const title = (z: BodyZone) => `${ZONE_LABEL[z]} : ${STATUS_LABEL[status(z)].toLowerCase()}`

  return (
    <div className={`bh-stage risk-${risk}`}>
      <div className="bh-row bh-stage-head">
        <span className="bh-caps">Vue du corps</span>
        <span className={`bh-badge risk-${risk}`}>{RISK_LABEL[risk]}</span>
      </div>
      <svg className="bh-body" viewBox="0 0 200 420" role="img" aria-label={`Carte du corps — ${ZONES.map(title).join(', ')}`}>
        <g className={cls('corps')} data-zone="corps">
          <title>{title('corps')}</title>
          <circle cx="100" cy="42" r="26" />
          <rect x="91" y="64" width="18" height="16" />
          <rect x="62" y="78" width="76" height="142" rx="26" />
          {LIMBS.map((l) => (
            <rect key={l.zone} x={l.x} y={l.y} width={l.w} height={l.h} rx="12" />
          ))}
        </g>
        <g className={`overlay ${cls('tete')}`} data-zone="tete">
          <title>{title('tete')}</title>
          <circle cx="100" cy="42" r="22" />
        </g>
        {LIMBS.map((l) => (
          <g key={l.zone} className={`overlay ${cls(l.zone)}`} data-zone={l.zone}>
            <title>{title(l.zone)}</title>
            <rect x={l.x + 3} y={l.y + 3} width={l.w - 6} height={l.h - 6} rx="10" />
          </g>
        ))}
        <g className={`organ ${cls('poumons')}`} data-zone="poumons">
          <title>{title('poumons')}</title>
          <ellipse cx="84" cy="122" rx="13" ry="27" />
          <ellipse cx="116" cy="122" rx="13" ry="27" />
        </g>
        <g className={`organ ${cls('coeur')}`} data-zone="coeur">
          <title>{title('coeur')}</title>
          <path d="M108 136c-4-7-15-5-13 3 1 6 13 13 13 13s12-7 13-13c2-8-9-10-13-3z" />
        </g>
        <text className="bh-side" x="46" y="414" textAnchor="middle">
          D
        </text>
        <text className="bh-side" x="154" y="414" textAnchor="middle">
          G
        </text>
      </svg>
      <ZoneLegend zones={zones} />
    </div>
  )
}

// Chips listing the zones that are not « normal », under the body (2D or 3D).
export function ZoneLegend({ zones }: { zones: Zones }) {
  const flagged = ZONES.filter((z) => (zones[z] ?? 'normal') !== 'normal')
  return (
    <ul className="bh-legend" aria-label="Zones touchées">
      {flagged.length === 0 ? (
        <li className="bh-small">Aucune zone touchée</li>
      ) : (
        flagged.map((z) => (
          <li key={z} className={`bh-zone-chip st-${zones[z]}`}>
            {ZONE_LABEL[z]} · {STATUS_LABEL[zones[z] ?? 'normal']}
          </li>
        ))
      )}
    </ul>
  )
}
