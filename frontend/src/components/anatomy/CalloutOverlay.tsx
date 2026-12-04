import type { CalloutPin } from './AnatomyModel'

type Props = {
  pins: CalloutPin[]
  width: number
  onSelect?: (key: string) => void
}

const PIN_COLOR: Record<CalloutPin['tone'], string> = {
  critical: '#ef4444',
  warning: '#f59e0b',
  selected: '#38bdf8',
}

// SVG leader-line pins and clickable callout pills anchored over highlighted / selected 3D structures.
export function CalloutOverlay({ pins, width, onSelect }: Props) {
  if (pins.length === 0) return null
  const mid = width > 0 ? width / 2 : 240

  return (
    <div className="oa3d-callouts" aria-label="Repères anatomiques 3D">
      <svg className="oa3d-callout-lines" aria-hidden="true">
        {pins.map((p, idx) => {
          const right = p.x >= mid
          const labelX = right ? p.x + 36 : p.x - 36
          const labelY = p.y - 16 - (idx % 2) * 14
          const color = PIN_COLOR[p.tone]
          return (
            <g key={p.key}>
              <polyline
                points={`${p.x},${p.y} ${(p.x + labelX) / 2},${labelY} ${labelX},${labelY}`}
                fill="none"
                stroke={color}
                strokeWidth="1.5"
                strokeOpacity="0.85"
              />
              <circle cx={p.x} cy={p.y} r="4" fill={color} />
            </g>
          )
        })}
      </svg>
      {pins.map((p, idx) => {
        const right = p.x >= mid
        const labelX = right ? p.x + 38 : p.x - 38
        const labelY = p.y - 16 - (idx % 2) * 14
        return (
          <button
            key={p.key}
            type="button"
            className={`oa3d-callout-pin tone-${p.tone} ${right ? 'is-right' : 'is-left'}`}
            style={{ left: `${labelX}px`, top: `${labelY}px` }}
            onClick={() => onSelect?.(p.key)}
          >
            <span className="bh-dot" />
            {p.label}
          </button>
        )
      })}
    </div>
  )
}
