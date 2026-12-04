import { interpolate, makeTrack, routeProgress, timing, type Coordinate } from './mission'

type WaypointOrder = { kind: 'waypoint'; from: Coordinate; target: Coordinate; started: number; duration: number }

export type RoverOrder =
  | WaypointOrder
  | { kind: 'patrol'; from: Coordinate; radius: number; started: number }
  | { kind: 'scan'; approach: WaypointOrder; track: ReturnType<typeof makeTrack>; duration: number }
  | { kind: 'stopped'; position: Coordinate }

const metersPerDegree = 111_195
const patrolApproach = 1600
const patrolLap = 7000

export function distanceMeters(a: Coordinate, b: Coordinate) {
  const longitudeScale = Math.cos((a[0] + b[0]) * Math.PI / 360)
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) * longitudeScale) * metersPerDegree
}

export function waypointOrder(from: Coordinate, target: Coordinate, started: number): WaypointOrder {
  return { kind: 'waypoint', from, target, started, duration: Math.min(18000, Math.max(1800, distanceMeters(from, target) * 4)) }
}

export function roverMoving(order: RoverOrder, now: number) {
  if (order.kind === 'scan') return now < order.approach.started + order.approach.duration + order.duration
  return order.kind === 'patrol' || (order.kind === 'waypoint' && now - order.started < order.duration)
}

export function scanOrder(from: Coordinate, points: Coordinate[], started: number): RoverOrder | null {
  if (points.length < 2) return null
  const track = makeTrack(points)
  if (track.length === 0) return null
  const approach = waypointOrder(from, points[0], started)
  return { kind: 'scan', approach, track, duration: Math.min(12000, Math.max(3000, track.length * metersPerDegree * 4)) }
}

export function scanCoverage(order: Extract<RoverOrder, { kind: 'scan' }>, now: number) {
  const elapsed = now - order.approach.started - order.approach.duration
  const progress = Math.min(1, Math.max(0, elapsed / order.duration))
  return { progress, ...routeProgress(order.track, progress * timing.arrival) }
}

export function roverPosition(order: RoverOrder, explorer: Coordinate, now: number): Coordinate {
  if (order.kind === 'stopped') return order.position
  if (order.kind === 'scan') {
    if (roverMoving(order.approach, now)) return roverPosition(order.approach, explorer, now)
    return scanCoverage(order, now).traveled.at(-1) ?? order.track.points[0]
  }
  const elapsed = Math.max(0, now - order.started)
  if (order.kind === 'waypoint') {
    return elapsed >= order.duration ? order.target : interpolate(order.from, order.target, elapsed / order.duration)
  }

  const angle = Math.max(0, elapsed - patrolApproach) / patrolLap * Math.PI * 2
  const longitudeScale = Math.cos(explorer[0] * Math.PI / 180)
  const patrolPoint: Coordinate = [
    explorer[0] + Math.cos(angle) * order.radius / metersPerDegree,
    explorer[1] + Math.sin(angle) * order.radius / (metersPerDegree * longitudeScale),
  ]
  return interpolate(order.from, patrolPoint, Math.min(1, elapsed / patrolApproach))
}
