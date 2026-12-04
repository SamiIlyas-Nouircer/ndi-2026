// The 3D model is the territory of the mission map: same camp, same destinations, same routes,
// read from the map's own coordinates. Model units are kilometres from the camp: x grows to the
// east, z to the south, y is the height.

import { camp, canyon, dune, routes, type Coordinate, type RouteId } from '../../../namib/mission'

const KM_PER_DEG_LAT = 110.77
const KM_PER_DEG_LON = 111.32 * Math.cos((camp[0] * Math.PI) / 180)

export type Spot = [x: number, z: number]

export function toModel([lat, lon]: Coordinate): Spot {
  return [(lon - camp[1]) * KM_PER_DEG_LON, (camp[0] - lat) * KM_PER_DEG_LAT]
}

// Across the stage as the eye sees it from home: to the right, and away toward the sand sea.
export const RIGHT: Spot = [-0.519, -0.854]
export const AWAY: Spot = [-0.854, 0.519]
export const stage = (right: number, away: number): Spot => [right * RIGHT[0] + away * AWAY[0], right * RIGHT[1] + away * AWAY[1]]

// A point part of the way along a path (0 at its start, 1 at its end), and the way it heads.
export function along(points: Spot[], part: number): { at: Spot; heading: Spot } {
  const lengths = points.slice(1).map(([x, z], i) => Math.hypot(x - points[i][0], z - points[i][1]))
  let left = Math.min(1, Math.max(0, part)) * lengths.reduce((a, b) => a + b, 0)
  let i = 0
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++]
  const [ax, az] = points[i]
  const [bx, bz] = points[i + 1]
  const t = lengths[i] > 0 ? left / lengths[i] : 0
  return { at: [ax + (bx - ax) * t, az + (bz - az) * t], heading: [(bx - ax) / (lengths[i] || 1), (bz - az) / (lengths[i] || 1)] }
}

export const SITES = { camp: toModel(camp), dune: toModel(dune), canyon: toModel(canyon) }

export const ROUTES = Object.fromEntries(
  Object.entries(routes).map(([id, route]) => [id, route.points.map(toModel)]),
) as Record<RouteId, Spot[]>
