// 2D fallback of the robot (no WebGL): each solved puzzle snaps one module back in place.
const PARTS = [
  {
    broken: 'translate(-120px,40px) rotate(-90deg)',
    shapes: (
      <>
        <rect x="165" y="250" width="26" height="90" rx="6" fill="url(#esc-metal)" />
        <rect x="209" y="250" width="26" height="90" rx="6" fill="url(#esc-metal)" />
        <rect x="155" y="333" width="42" height="14" rx="4" fill="#2a2420" />
        <rect x="203" y="333" width="42" height="14" rx="4" fill="#2a2420" />
        <rect x="160" y="236" width="80" height="22" rx="6" fill="#2a2420" />
      </>
    ),
  },
  {
    broken: 'translate(130px,110px) rotate(80deg)',
    shapes: (
      <>
        <rect x="140" y="150" width="120" height="90" rx="12" fill="url(#esc-metal)" />
        <rect x="140" y="170" width="120" height="12" fill="#e0702f" />
      </>
    ),
  },
  {
    broken: 'translate(-10px,160px) rotate(90deg)',
    shapes: (
      <>
        <rect x="108" y="155" width="26" height="100" rx="10" fill="url(#esc-metal)" />
        <rect x="266" y="155" width="26" height="100" rx="10" fill="url(#esc-metal)" />
      </>
    ),
  },
  {
    broken: 'translate(110px,190px) rotate(140deg)',
    shapes: (
      <>
        <rect x="160" y="88" width="80" height="58" rx="10" fill="url(#esc-metal)" />
        <rect x="172" y="108" width="56" height="14" rx="4" fill="#5fe0ff" />
        <line x1="222" y1="88" x2="222" y2="66" stroke="#2a2420" strokeWidth="4" />
        <circle cx="222" cy="62" r="6" fill="#ff3b1f" />
      </>
    ),
  },
  {
    broken: 'translate(-60px,170px)',
    shapes: <circle cx="200" cy="200" r="16" fill="#5dffa0" stroke="#e0702f" strokeWidth="5" />,
  },
]

export function Robot2D({ solved, won }: { solved: number; won: boolean }) {
  return (
    <svg className={`esc-2d${won ? ' won' : ''}`} viewBox="0 0 400 400" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <linearGradient id="esc-metal" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f0ebe0" />
          <stop offset="1" stopColor="#a8a090" />
        </linearGradient>
      </defs>
      <ellipse cx="200" cy="350" rx="150" ry="26" fill="#1c1a1f" stroke={won ? '#5dffa0' : '#ff4d3a'} strokeWidth="2" />
      {PARTS.map((p, i) => (
        <g
          key={p.broken}
          data-part={i}
          className={i < solved ? 'pt' : 'pt broken'}
          style={{ transform: i < solved ? 'none' : p.broken }}
        >
          {p.shapes}
        </g>
      ))}
    </svg>
  )
}
