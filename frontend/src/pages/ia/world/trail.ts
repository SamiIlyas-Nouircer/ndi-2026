// The line of defense, on the model: the relay where an assistant's request arrives, five
// gates, and the camp. A request is a light that runs along the track and stops at the gate
// that blocked it.

import type { McpEvent } from '../../../api'
import { journey, stopIndex, STOPS } from '../gates'
import { stage, type Spot } from './geo'

const LAST = STOPS.length - 1

// From the left of the stage to the camp, with a slight sway, as on the drawn trail.
export const GATES: Spot[] = STOPS.map((_, i) => {
  const t = i / LAST
  return stage(-0.53 * (1 - t), -0.3 * (1 - t) + 0.03 * Math.sin(t * Math.PI * 2))
})

// A point on the track: 0 at the relay, 1 at the first gate, 6 at the camp.
export function onTrack(part: number): Spot {
  const p = Math.min(LAST, Math.max(0, part))
  const i = Math.min(LAST - 1, Math.floor(p))
  const t = p - i
  return [GATES[i][0] + (GATES[i + 1][0] - GATES[i][0]) * t, GATES[i][1] + (GATES[i + 1][1] - GATES[i][1]) * t]
}

// The way the track heads at a gate, as a turn around the vertical axis (for a gate across it).
export function heading(i: number): number {
  const a = GATES[Math.max(0, i - 1)]
  const b = GATES[Math.min(LAST, i + 1)]
  return Math.atan2(b[0] - a[0], b[1] - a[1])
}

export const BARRIER = 0.5 // the barrier stands between the relay and the first gate
export const TONES = { ok: '#57c26b', blocked: '#e0492c', waiting: '#f2a93b', flagged: '#f2a93b' } as const
export type Tone = keyof typeof TONES

export type Signal = { end: number; tone: Tone; flagged?: number; cut?: boolean }

// The requests to send down the track when the activity feed (newest first) is read again:
// everything newer than the last one seen, oldest first. The first time, only the latest.
export function fresh(events: McpEvent[], seen: number | null): { signals: Signal[]; seen: number | null } {
  if (!events.length) return { signals: [], seen }
  const news = seen === null ? events.slice(0, 1) : events.filter((e) => e.id > seen).slice(0, 14)
  const signals = news.reverse().map((e) => {
    const j = journey(e.outcome)
    return { end: stopIndex(j.stop), tone: j.tone, flagged: j.flagged && stopIndex(j.flagged), cut: e.outcome === 'liaison_coupee' }
  })
  return { signals, seen: Math.max(seen ?? 0, ...events.map((e) => e.id)) }
}

const PACE = 0.4 // seconds from one checkpoint to the next
const SHORT = 0.24 // a blocked request stops this far short of the gate

// Where a request is, `age` seconds after it left the relay.
export function flight({ end, tone, cut }: Signal, age: number): { part: number; fade: number; flash: number; over: boolean } {
  const stopped = tone === 'blocked'
  const reach = cut ? BARRIER - 0.1 : stopped ? Math.max(0.2, end - SHORT) : end
  const travel = reach * PACE
  if (age < travel) return { part: age / PACE, fade: Math.min(1, age / 0.15), flash: 0, over: false }
  const after = age - travel
  // Blocked: it bounces back off the gate and dies out. Otherwise it is taken in where it arrived.
  const part = stopped ? reach - 0.3 * Math.sin(Math.min(1, after / 0.7) * Math.PI * 0.5) : reach
  const life = stopped ? 1.5 : 0.7
  return { part, fade: Math.max(0, 1 - after / life), flash: Math.max(0, 1 - after / 1.1), over: after >= life }
}
