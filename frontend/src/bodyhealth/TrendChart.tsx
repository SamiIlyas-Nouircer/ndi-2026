import { useState } from 'react'
import type { BodyHistoryPoint, MetricId } from '../api'
import { clock } from './labels'

type SeriesId = MetricId | 'resp_rate'

const SERIES: { id: SeriesId; label: string; color: string }[] = [
  { id: 'heart_rate', label: 'Pouls', color: '#fb7185' },
  { id: 'spo2', label: 'SpO2', color: '#38bdf8' },
  { id: 'body_temp', label: 'Temp.', color: '#fbbf24' },
  { id: 'resp_rate', label: 'Resp.', color: '#a78bfa' },
  { id: 'hydration', label: 'Hydra.', color: '#34d399' },
]
const W = 300
const H = 170
const LEFT = 30
const BOTTOM = 18
const TICKS = 4

function seriesValue(p: BodyHistoryPoint, id: SeriesId): number | undefined {
  if (id === 'resp_rate') return p.resp_rate ?? undefined
  return p.values[id]
}

// Interactive SVG trend chart with hover crosshair and series toggles (zero charting library overhead).
export function TrendChart({ history }: { history: BodyHistoryPoint[] }) {
  const [shown, setShown] = useState<Record<SeriesId, boolean>>({
    heart_rate: true,
    spo2: true,
    body_temp: false,
    resp_rate: false,
    hydration: true,
  })
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const visible = SERIES.filter((s) => shown[s.id])
  const all = visible.flatMap((s) => history.flatMap((p) => seriesValue(p, s.id) ?? []))
  const lo = all.length ? Math.floor(Math.min(...all) - 2) : 0
  const hi = all.length ? Math.ceil(Math.max(...all) + 2) : 1
  const x = (i: number) => LEFT + (i / Math.max(1, history.length - 1)) * (W - LEFT - 4)
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (H - BOTTOM - 10)

  const line = (id: SeriesId) =>
    history
      .map((p, i) => [i, seriesValue(p, id)] as const)
      .filter(([, v]) => v !== undefined)
      .map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v as number).toFixed(1)}`)
      .join(' ')

  const activePoint = hoverIdx !== null ? history[hoverIdx] : null

  return (
    <div className="bh-stack">
      <div className="bh-row">
        <span className="bh-small">Flux simulé ({history.length} mesures, toutes les 10 min)</span>
        <span className="bh-row-tight">
          {SERIES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`bh-series ${shown[s.id] ? 'on' : ''}`}
              aria-pressed={shown[s.id]}
              onClick={() => setShown({ ...shown, [s.id]: !shown[s.id] })}
            >
              <span className="bh-dot" style={{ background: s.color }} />
              {s.label}
            </button>
          ))}
        </span>
      </div>
      {history.length < 2 ? (
        <p className="bh-empty">En attente de mesures…</p>
      ) : (
        <>
          <svg
            className="bh-chart"
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label="Tendances des constantes"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              if (!rect.width) return
              const relX = ((e.clientX - rect.left) / rect.width) * W
              const norm = Math.max(0, Math.min(1, (relX - LEFT) / (W - LEFT - 4)))
              setHoverIdx(Math.round(norm * (history.length - 1)))
            }}
          >
            {Array.from({ length: TICKS + 1 }, (_, k) => {
              const v = lo + ((hi - lo) * k) / TICKS
              return (
                <g key={k}>
                  <line className="bh-gridline" x1={LEFT} x2={W} y1={y(v)} y2={y(v)} />
                  <text className="bh-axis" x={LEFT - 4} y={y(v) + 3} textAnchor="end">
                    {Math.round(v)}
                  </text>
                </g>
              )
            })}
            {[0, Math.floor((history.length - 1) / 2), history.length - 1].map((i) => (
              <text key={i} className="bh-axis" x={x(i)} y={H - 4} textAnchor="middle">
                {clock(history[i].time)}
              </text>
            ))}
            {hoverIdx !== null && (
              <line className="bh-gridline" x1={x(hoverIdx)} x2={x(hoverIdx)} y1={4} y2={H - BOTTOM} />
            )}
            {visible.map((s) => (
              <path key={s.id} data-series={s.id} d={line(s.id)} fill="none" stroke={s.color} strokeWidth="2" />
            ))}
          </svg>
          {activePoint && (
            <p className="bh-small bh-mono">
              {clock(activePoint.time)} ·{' '}
              {visible
                .map((s) => {
                  const v = seriesValue(activePoint, s.id)
                  return v === undefined ? null : `${s.label} ${v}`
                })
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
