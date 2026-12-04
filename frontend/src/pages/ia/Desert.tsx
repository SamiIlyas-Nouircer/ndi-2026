import type { CSSProperties } from 'react'
import type { Snapshot } from '../../api'
import { skyBody } from './scene'

// Sossusvlei at the top of the page, alive with the mission's data. Star dunes with a face in
// the light and a face in shadow, the dead camel thorns of Deadvlei on their white clay pan, a
// living camel thorn, a quiver tree, oryx on a ridge. The sun or the moon stands where it is
// now over Sesriem; sand blows at the measured wind speed; the explorer walks or rests with
// QrX16; CH2019 patrols. Decorative: the same facts are given in text beside it.

function Explorer() {
  return (
    <g className="explorer">
      <path className="leg leg-l" d="M-3 -16 L-4 0" />
      <path className="leg leg-r" d="M3 -16 L4 0" />
      <rect className="pack" x="-12" y="-33" width="7" height="15" rx="2" />
      <rect className="jacket" x="-7" y="-35" width="14" height="20" rx="4" />
      <circle className="face" cy="-41" r="5" />
      <path className="hat" d="M-9 -44 h18 M-5 -44 q5 -8 10 0 z" />
    </g>
  )
}

function Rover() {
  return (
    <g className="rover">
      <path className="antenna" d="M15 -22 V-40" />
      <circle className="beacon" cx="15" cy="-41" r="2.2" />
      <rect className="cargo" x="-15" y="-31" width="23" height="10" rx="2" />
      <rect className="hull" x="-25" y="-23" width="50" height="13" rx="3" />
      <g transform="translate(-15 -7)">
        <g className="wheel">
          <circle r="7.5" />
          <path d="M-5 0 H5 M0 -5 V5" />
        </g>
      </g>
      <g transform="translate(15 -7)">
        <g className="wheel">
          <circle r="7.5" />
          <path d="M-5 0 H5 M0 -5 V5" />
        </g>
      </g>
    </g>
  )
}

function Scout({ alert }: { alert: boolean }) {
  return (
    <g className={`scout${alert ? ' is-alert' : ''}`}>
      <path className="mast" d="M0 -13 V-40" />
      <rect className="camera" x="-6" y="-48" width="12" height="9" rx="2" />
      <circle className="eye" cx="0" cy="-43.5" r="2.4" />
      <rect className="hull" x="-13" y="-15" width="26" height="8" rx="2" />
      <circle className="tyre" cx="-8" cy="-4" r="4.5" />
      <circle className="tyre" cx="8" cy="-4" r="4.5" />
    </g>
  )
}

// A dead camel thorn of Deadvlei: nine centuries old, scorched black by the sun.
function DeadTree({ x, y, h, flip = false }: { x: number; y: number; h: number; flip?: boolean }) {
  return (
    <g className="dead-tree" transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <path strokeWidth={h * 0.09} d={`M0 0 C${-h * 0.04} ${-h * 0.3} ${h * 0.06} ${-h * 0.5} 0 ${-h * 0.64}`} />
      <path
        strokeWidth={h * 0.05}
        d={`M0 ${-h * 0.45} C${h * 0.2} ${-h * 0.6} ${h * 0.3} ${-h * 0.72} ${h * 0.42} ${-h * 0.92}
            M0 ${-h * 0.62} C${-h * 0.1} ${-h * 0.8} ${-h * 0.28} ${-h * 0.86} ${-h * 0.36} ${-h}
            M${h * 0.24} ${-h * 0.66} l${h * 0.2} ${-h * 0.04}
            M${-h * 0.16} ${-h * 0.82} l${-h * 0.01} ${-h * 0.17}
            M0 ${-h * 0.3} C${-h * 0.15} ${-h * 0.4} ${-h * 0.25} ${-h * 0.42} ${-h * 0.36} ${-h * 0.54}`}
      />
    </g>
  )
}

function Oryx({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g className="oryx" transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-16 -22 C-10 -27 8 -27 14 -24 L20 -31 L25 -37 L28 -35 L25 -28 C24 -24 20 -20 16 -17 C8 -13 -8 -13 -16 -16 Z" />
      <path className="oryx-lines" d="M-12 -16 L-13 0 M-7 -15 L-6 0 M9 -15 L8 0 M13 -17 L15 0 M-16 -21 L-21 -9" />
      <path className="oryx-horns" d="M23 -36 L13 -60 M25.5 -36 L18 -60" />
    </g>
  )
}

const STREAKS = [
  { y: 372, len: 120, delay: 0 },
  { y: 384, len: 80, delay: -0.6 },
  { y: 398, len: 150, delay: -1.3 },
  { y: 410, len: 90, delay: -0.2 },
  { y: 424, len: 130, delay: -1.8 },
  { y: 438, len: 70, delay: -0.9 },
  { y: 452, len: 110, delay: -2.4 },
  { y: 466, len: 90, delay: -1.5 },
]

// The Namib is a dark-sky reserve: a deterministic field of stars (same sky on every visit).
const STARS = Array.from({ length: 64 }, (_, i) => {
  const a = (i * 9301 + 49297) % 233280
  const b = (a * 9301 + 49297) % 233280
  return { x: Math.round((a / 233280) * 1200), y: Math.round((b / 233280) * 270), r: 0.7 + (i % 4) * 0.35 }
})

export function Desert({ hour, snap }: { hour: number; snap: Snapshot | null }) {
  const sky = skyBody(hour)
  const walking = snap?.vitals.activity === 'marche'
  const snake = snap?.robots.some((r) => r.id === 'CH2019' && r.status === 'alerte') ?? false
  const storm = snap?.environment.sandstorm ?? false
  const streaks = storm ? [...STREAKS, ...STREAKS.map((s) => ({ ...s, y: s.y - 150, delay: s.delay - 0.5 }))] : STREAKS
  return (
    <svg className="desert" viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ia-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--sky-top)" />
          <stop offset="0.62" stopColor="var(--sky-mid)" />
          <stop offset="1" stopColor="var(--sky-low)" />
        </linearGradient>
        <radialGradient id="ia-glow">
          <stop offset="0" stopColor="var(--sun)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity="0" />
        </radialGradient>
        <filter id="ia-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
          <feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.09  0 0 0 0 0.05  1.4 0 0 0 -0.55" />
        </filter>
      </defs>

      <rect className="sky" width="1200" height="350" fill="url(#ia-sky)" />
      <g className="night-sky">
        <ellipse className="milky-way" cx="430" cy="120" rx="560" ry="52" transform="rotate(-17 430 120)" />
        <ellipse className="milky-way" cx="470" cy="112" rx="330" ry="22" transform="rotate(-17 470 112)" />
        <g className="stars">
          {STARS.map((s, i) => (
            <circle key={i} cx={s.x} cy={s.y} r={s.r} style={{ animationDelay: `${-(i % 9) * 0.6}s` }} />
          ))}
          <path className="shooting-star" d="M130 12 l64 14" />
        </g>
      </g>

      <g className={`sky-body is-${sky.body}`} style={{ transform: `translate(${sky.x}px, ${sky.y}px)` }}>
        <circle className="glow" r="190" fill="url(#ia-glow)" />
        <circle className="halo" r="84" />
        <circle className="disc" r="50" />
        {sky.body === 'lune' && (
          <>
            <circle className="crater" cx="-14" cy="-11" r="8" />
            <circle className="crater" cx="16" cy="13" r="5.5" />
            <circle className="crater" cx="4" cy="-26" r="3.5" />
          </>
        )}
      </g>
      <g className="birds" transform="translate(700 120)">
        <path d="M0 0 q8 -8 16 0 q8 -8 16 0 M50 -22 q6 -6 12 0 q6 -6 12 0" />
      </g>
      <g className="mirage">
        <path d="M60 318 q40 -5 80 0 t80 0 t80 0 t80 0 M700 322 q40 -5 80 0 t80 0 t80 0" />
      </g>

      <path className="far" d="M0 318 C110 286 210 300 330 276 S520 262 640 290 S870 252 990 276 S1130 262 1200 284 V520 H0Z" />

      <g className="dune-3">
        <path className="lit" d="M800 196 C905 244 1045 296 1200 306 V380 H470 Z" />
        <path className="shade" d="M440 372 C545 338 680 262 800 196 C788 250 852 286 826 380 H440 Z" />
        <path className="crest" d="M800 196 C788 250 852 286 826 380" />
        <Oryx x={974} y={268} />
        <Oryx x={1030} y={282} s={0.78} />
      </g>

      <g className="dune-2">
        <path className="lit" d="M0 396 C120 362 200 330 282 318 C400 356 560 398 760 390 C900 384 1060 366 1200 380 V450 H0Z" />
        <path className="shade" d="M0 396 C120 362 200 330 282 318 C270 356 322 388 300 450 H0Z" />
        <path className="crest" d="M282 318 C270 356 322 388 300 450" />
      </g>

      <g className="deadvlei">
        <ellipse className="pan" cx="650" cy="424" rx="300" ry="17" />
        <DeadTree x={548} y={427} h={60} />
        <DeadTree x={650} y={423} h={76} flip />
        <DeadTree x={742} y={428} h={52} />
      </g>

      <path className="ground" d="M0 446 C300 430 760 456 1200 436 V520 H0Z" />

      <g className="camp" transform="translate(250 470)">
        <path className="tent" d="M-34 0 L0 -40 L34 0 Z" />
        <path className="tent-door" d="M-9 0 L0 -18 L9 0 Z" />
        <path className="pole" d="M0 -40 V-58" />
        <path className="flag" d="M0 -58 L18 -53 L0 -48 Z" />
      </g>

      <g className={`caravan${walking ? ' is-walking' : ''}`} transform={walking ? 'translate(390 462)' : 'translate(302 472)'}>
        <g className="caravan-move">
          <Explorer />
          <g transform={walking ? 'translate(-62 2)' : 'translate(62 0)'}>
            <Rover />
          </g>
        </g>
      </g>

      <g className="patrol" transform="translate(470 480)">
        <g className="patrol-move">
          <Scout alert={snake} />
          {snake && <path className="snake" d="M26 -2 q6 -6 12 0 t12 0 t12 0 l5 -3" />}
        </g>
      </g>

      <g className="flora">
        <g className="quiver" transform="translate(104 478)">
          <path className="bark" d="M-10 0 L-5 -62 L5 -62 L10 0 Z" />
          <path
            className="limbs"
            d="M0 -58 C-6 -72 -20 -80 -29 -97 M0 -58 C2 -76 -8 -90 -12 -107 M0 -58 C4 -76 8 -92 9 -109 M0 -58 C10 -72 22 -82 29 -99"
          />
          {[
            [-29, -97],
            [-12, -107],
            [9, -109],
            [29, -99],
          ].map(([cx, cy]) => (
            <path
              key={cx}
              className="rosette"
              transform={`translate(${cx} ${cy})`}
              d="M0 0 l-9 -10 M0 0 l-3 -14 M0 0 l4 -14 M0 0 l9 -10 M0 0 l-13 -4 M0 0 l13 -4"
            />
          ))}
        </g>
        <g className="acacia" transform="translate(1058 474)">
          <path className="limbs" d="M0 0 C-5 -42 7 -74 -2 -100 M-2 -72 C-24 -94 -44 -104 -62 -116 M1 -82 C20 -102 42 -108 60 -120" />
          <ellipse className="crown" cx="-8" cy="-132" rx="104" ry="23" />
          <ellipse className="crown" cx="-56" cy="-120" rx="54" ry="15" />
          <ellipse className="crown" cx="50" cy="-124" rx="60" ry="16" />
          <ellipse className="crown-light" cx="4" cy="-141" rx="74" ry="10" />
        </g>
        <g className="welwitschia" transform="translate(905 486)">
          <path d="M0 0 C-20 -10 -44 -4 -62 6 M0 0 C-14 -14 -34 -16 -50 -8 M0 0 C20 -10 44 -4 62 6 M0 0 C14 -14 34 -16 50 -8" />
          <circle r="5" />
        </g>
        <ellipse className="rock" cx="176" cy="482" rx="30" ry="12" />
        <path className="grass" d="M214 488 l-6 -18 M218 488 l2 -22 M222 488 l9 -16 M818 484 l-5 -15 M822 484 l3 -19 M826 484 l8 -13" />
      </g>

      <g className={`wind${storm ? ' is-storm' : ''}`}>
        {storm && <rect className="haze" width="1200" height="520" />}
        {streaks.map((s, i) => (
          <path key={i} d={`M0 ${s.y} h${s.len}`} style={{ animationDelay: `${s.delay}s` } as CSSProperties} />
        ))}
      </g>

      <rect className="grain" width="1200" height="520" filter="url(#ia-grain)" />
    </svg>
  )
}
