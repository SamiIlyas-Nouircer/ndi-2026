// The expedition area around Sesriem as a network of tracks. Robots and the
// explorer move along it, and can leave it for a short off-track walk.

export type Coordinate = [latitude: number, longitude: number]
export type ActorId = 'explorer' | 'CH2019' | 'QrX16'
export type Surface = 'road' | 'gravel' | 'sand' | 'rock' | 'open'
export type PlaceId = 'camp' | 'canyon' | 'dune' | 'riverbed' | 'ridge'
export type HazardId = 'snake' | 'scorpions' | 'soft-sand' | 'steep' | 'rockfall' | 'flash-flood'
export type Severity = 'avoid' | 'caution'

export const imageryBounds: [Coordinate, Coordinate] = [
  [-24.565, 15.66],
  [-24.403, 15.87],
]

/** Walking speed on a road, in metres per simulated millisecond, and the share of it kept on each surface. */
export const baseSpeed = 0.35
export const surfacePace: Record<Surface, number> = { road: 1, gravel: 0.5, sand: 0.4, rock: 0.3, open: 0.3 }
export const surfaceLabel: Record<Surface, string> = { road: 'Road', gravel: 'Gravel', sand: 'Soft sand', rock: 'Rock', open: 'Off-track' }
/** Simulation clock: one tick every 80 ms. */
export const timing = { tick: 80 }

/** Displayed minutes per simulated millisecond. */
export const minutesPerMs = 1 / 2250

export const places: Record<PlaceId, { name: string; at: Coordinate }> = {
  camp: { name: 'Sesriem Campsite', at: [-24.48566, 15.8013] },
  canyon: { name: 'Sesriem Canyon', at: [-24.517239, 15.8061] },
  dune: { name: 'Elim Dune', at: [-24.483618, 15.7866] },
  riverbed: { name: 'Tsauchab riverbed', at: [-24.5185, 15.766] },
  ridge: { name: 'Ridge viewpoint', at: [-24.505, 15.823] },
}
export const destinationIds: PlaceId[] = ['canyon', 'dune', 'riverbed', 'ridge']
export const camp = places.camp.at

const node: Record<string, Coordinate> = {
  camp: places.camp.at, canyon: places.canyon.at, dune: places.dune.at, riverbed: places.riverbed.at, ridge: places.ridge.at,
  junction: [-24.489607, 15.80115],
  fork: [-24.4924, 15.7942],
  bend: [-24.507847, 15.7809],
  gravelBend: [-24.495733, 15.8025],
  gravelMid: [-24.5014, 15.8036],
  crossing: [-24.5108, 15.8055],
  duneBend: [-24.48811, 15.79245],
}

type EdgeDef = { id: string; name: string; from: string; to: string; surface: Surface; via: Coordinate[] }

const edgeDefs: EdgeDef[] = [
  { id: 'camp-road', name: 'Camp road', from: 'camp', to: 'junction', surface: 'road', via: [[-24.4873, 15.80123]] },
  { id: 'access-1', name: 'Main access road', from: 'junction', to: 'fork', surface: 'road', via: [] },
  { id: 'access-2', name: 'Main access road', from: 'fork', to: 'bend', surface: 'road', via: [[-24.4992, 15.7899]] },
  { id: 'access-3', name: 'Main access road', from: 'bend', to: 'canyon', surface: 'road', via: [[-24.513292, 15.7869], [-24.517647, 15.79815]] },
  { id: 'gravel-1', name: 'Gravel track', from: 'junction', to: 'gravelBend', surface: 'gravel', via: [] },
  { id: 'gravel-2', name: 'Gravel track', from: 'gravelBend', to: 'gravelMid', surface: 'gravel', via: [] },
  { id: 'gravel-3', name: 'Gravel track', from: 'gravelMid', to: 'crossing', surface: 'gravel', via: [[-24.507303, 15.80475]] },
  { id: 'gravel-4', name: 'Gravel track', from: 'crossing', to: 'canyon', surface: 'gravel', via: [[-24.515, 15.806]] },
  { id: 'dune-1', name: 'Dune trail', from: 'camp', to: 'duneBend', surface: 'sand', via: [[-24.486476, 15.79875]] },
  { id: 'dune-2', name: 'Dune trail', from: 'duneBend', to: 'dune', surface: 'sand', via: [[-24.4858, 15.78866]] },
  { id: 'dune-link', name: 'Dune link', from: 'duneBend', to: 'fork', surface: 'sand', via: [[-24.4902, 15.7933]] },
  { id: 'wash', name: 'Wash crossing', from: 'fork', to: 'gravelMid', surface: 'sand', via: [[-24.4975, 15.7975]] },
  { id: 'riverbed', name: 'Riverbed track', from: 'bend', to: 'riverbed', surface: 'sand', via: [[-24.5135, 15.7725]] },
  { id: 'canyon-floor', name: 'Canyon floor', from: 'canyon', to: 'riverbed', surface: 'rock', via: [[-24.5195, 15.8], [-24.5205, 15.793], [-24.52, 15.78]] },
  { id: 'ridge-path', name: 'Ridge path', from: 'gravelBend', to: 'ridge', surface: 'gravel', via: [[-24.499, 15.814]] },
  { id: 'ridge-descent', name: 'Ridge descent', from: 'ridge', to: 'crossing', surface: 'rock', via: [[-24.5085, 15.815]] },
  { id: 'east-track', name: 'East track', from: 'camp', to: 'ridge', surface: 'gravel', via: [[-24.487, 15.8125], [-24.495, 15.8205]] },
]

export type Hazard = {
  id: HazardId
  title: string
  detail: string
  severity: Severity
  at: Coordinate
  radius: number
}

/** Hidden until the camera scout passes within range. */
export const hazards: Hazard[] = [
  { id: 'snake', title: 'Possible snake', severity: 'avoid', at: [-24.4992, 15.7899], radius: 180,
    detail: 'A horned adder may be resting on the road. Keep at least 10 m away and do not try to move it.' },
  { id: 'scorpions', title: 'Scorpion burrows', severity: 'avoid', at: [-24.4902, 15.7933], radius: 140,
    detail: 'Several burrows of thick-tailed scorpions next to the trail. Avoid resting or kneeling here.' },
  { id: 'soft-sand', title: 'Soft sand drift', severity: 'caution', at: [-24.4975, 15.7975], radius: 160,
    detail: 'Deep loose sand doubles the effort at 47 °C. Expect to walk at half pace and drink more.' },
  { id: 'steep', title: 'Steep rocky descent', severity: 'caution', at: [-24.5085, 15.815], radius: 200,
    detail: 'A 30 % slope with loose stones. Risk of a fall, and hard on the knees with a full pack.' },
  { id: 'rockfall', title: 'Loose rockfall', severity: 'avoid', at: [-24.5205, 15.793], radius: 170,
    detail: 'Fresh rockfall under the canyon wall, with more blocks hanging above the path.' },
  { id: 'flash-flood', title: 'Flash-flood wash', severity: 'caution', at: [-24.5135, 15.7725], radius: 180,
    detail: 'The dry riverbed fills within minutes after storms upstream. Do not linger in the channel.' },
]

export const hazardById = Object.fromEntries(hazards.map((hazard) => [hazard.id, hazard])) as Record<HazardId, Hazard>

// Local flat projection in metres, plenty accurate over a few kilometres.
const metresPerDegree = 111_320
const lngScale = Math.cos(-24.5 * Math.PI / 180)
const toXY = ([lat, lng]: Coordinate) => [lng * lngScale * metresPerDegree, lat * metresPerDegree] as const
const fromXY = (x: number, y: number): Coordinate => [y / metresPerDegree, x / (lngScale * metresPerDegree)]

export function metresBetween(a: Coordinate, b: Coordinate) {
  const [ax, ay] = toXY(a)
  const [bx, by] = toXY(b)
  return Math.hypot(bx - ax, by - ay)
}

export function interpolate(from: Coordinate, to: Coordinate, progress: number): Coordinate {
  return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress]
}

export function pathLength(points: Coordinate[]) {
  let total = 0
  for (let i = 1; i < points.length; i++) total += metresBetween(points[i - 1], points[i])
  return total
}

function nearestOnSegment(point: Coordinate, a: Coordinate, b: Coordinate) {
  const [px, py] = toXY(point)
  const [ax, ay] = toXY(a)
  const [bx, by] = toXY(b)
  const dx = bx - ax
  const dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0
  return { t, gap: Math.hypot(px - ax - dx * t, py - ay - dy * t), at: fromXY(ax + dx * t, ay + dy * t) }
}

/** Shortest distance in metres from a point to a polyline. */
export function distanceToPath(point: Coordinate, path: Coordinate[]) {
  if (path.length === 1) return metresBetween(point, path[0])
  let best = Infinity
  for (let i = 1; i < path.length; i++) best = Math.min(best, nearestOnSegment(point, path[i - 1], path[i]).gap)
  return best
}

export type Edge = { id: string; name: string; from: string; to: string; surface: Surface; points: Coordinate[]; length: number; offsets: number[] }

export const edges: Edge[] = edgeDefs.map((def) => {
  const points = [node[def.from], ...def.via, node[def.to]]
  const offsets = [0]
  for (let i = 1; i < points.length; i++) offsets.push(offsets[i - 1] + metresBetween(points[i - 1], points[i]))
  return { ...def, points, offsets, length: offsets[offsets.length - 1] }
})

/** The three named routes from the camp, as other pages (the IA 3D world) draw them. */
export type RouteId = 'access-road' | 'gravel-track' | 'dune-trail'
const routeEdges: Record<RouteId, { name: string; edges: string[] }> = {
  'access-road': { name: 'Main access road', edges: ['camp-road', 'access-1', 'access-2', 'access-3'] },
  'gravel-track': { name: 'Gravel track', edges: ['camp-road', 'gravel-1', 'gravel-2', 'gravel-3', 'gravel-4'] },
  'dune-trail': { name: 'Dune trail', edges: ['dune-1', 'dune-2'] },
}
export const routes = Object.fromEntries(Object.entries(routeEdges).map(([id, route]) => [id, {
  name: route.name,
  points: route.edges.flatMap((edgeId, index) => edges.find((edge) => edge.id === edgeId)!.points.slice(index ? 1 : 0)),
}])) as Record<RouteId, { name: string; points: Coordinate[] }>
export const canyon = places.canyon.at
export const dune = places.dune.at

/** Point at `metres` along an edge. */
function pointOn(edge: Edge, metres: number): Coordinate {
  if (metres <= 0) return edge.points[0]
  if (metres >= edge.length) return edge.points[edge.points.length - 1]
  const next = edge.offsets.findIndex((offset) => offset > metres)
  const span = edge.offsets[next] - edge.offsets[next - 1]
  return interpolate(edge.points[next - 1], edge.points[next], (metres - edge.offsets[next - 1]) / span)
}

/** Points of an edge between two distances, in travel order. */
function slice(edge: Edge, from: number, to: number): Coordinate[] {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const inner = edge.points.filter((_, i) => edge.offsets[i] > low && edge.offsets[i] < high)
  const ordered = [pointOn(edge, low), ...inner, pointOn(edge, high)]
  return from <= to ? ordered : ordered.reverse()
}

/** Nearest point of the network. */
export function snap(point: Coordinate) {
  let best = { edge: edges[0], along: 0, gap: Infinity, at: edges[0].points[0] }
  for (const edge of edges) {
    for (let i = 1; i < edge.points.length; i++) {
      const hit = nearestOnSegment(point, edge.points[i - 1], edge.points[i])
      if (hit.gap < best.gap) {
        best = { edge, gap: hit.gap, at: hit.at, along: edge.offsets[i - 1] + hit.t * (edge.offsets[i] - edge.offsets[i - 1]) }
      }
    }
  }
  return best
}

/** A step of a walk: the point to reach and the surface underfoot on the way. */
export type Waypoint = { at: Coordinate; surface: Surface; name: string; edge: string }

export type Path = {
  waypoints: Waypoint[]
  /** All points, starting at the origin. */
  points: Coordinate[]
  metres: number
  /** Walking time for the explorer, in simulated milliseconds. */
  ms: number
  /** Track names in walking order. */
  names: string[]
  /** Track segments used. */
  edgeIds: string[]
  /** Known hazards on the way. */
  hazards: Hazard[]
}

export type Avoid = { known: Hazard[]; penalise?: string[] }

/** Within this distance of the network a point counts as on it. */
const onTrack = 12

function hazardFactor(points: Coordinate[], known: Hazard[]) {
  let factor = 1
  for (const hazard of known) {
    if (distanceToPath(hazard.at, points) < hazard.radius) factor *= hazard.severity === 'avoid' ? 40 : 2.5
  }
  return factor
}

type Link = { to: string; points: Coordinate[]; surface: Surface; name: string; edge: string }

/**
 * Safest quick way from one point to another: along the tracks, avoiding known
 * hazards, with an off-track walk at either end if a point is away from the tracks.
 */
export function planPath(from: Coordinate, to: Coordinate, avoid: Avoid = { known: [] }): Path {
  const start = snap(from)
  const end = snap(to)
  const links = new Map<string, Link[]>()
  const link = (a: string, b: string, points: Coordinate[], edge: Edge) => {
    if (!links.has(a)) links.set(a, [])
    links.get(a)!.push({ to: b, points, surface: edge.surface, name: edge.name, edge: edge.id })
  }
  for (const edge of edges) {
    link(edge.from, edge.to, edge.points, edge)
    link(edge.to, edge.from, [...edge.points].reverse(), edge)
  }
  const { edge: se, along: sa } = start
  const { edge: ee, along: ea } = end
  link('S', se.from, slice(se, sa, 0), se)
  link('S', se.to, slice(se, sa, se.length), se)
  link(ee.from, 'E', slice(ee, 0, ea), ee)
  link(ee.to, 'E', slice(ee, ee.length, ea), ee)
  if (se === ee) link('S', 'E', slice(se, sa, ea), se)

  const cost = (item: Link) => pathLength(item.points) / surfacePace[item.surface]
    * hazardFactor(item.points, avoid.known) * (avoid.penalise?.includes(item.edge) ? 12 : 1)
  const best = new Map<string, number>([['S', 0]])
  const previous = new Map<string, { from: string; via: Link }>()
  const open = new Set(['S'])
  while (open.size) {
    let current = ''
    for (const id of open) if (!current || best.get(id)! < best.get(current)!) current = id
    open.delete(current)
    if (current === 'E') break
    for (const item of links.get(current) ?? []) {
      const total = best.get(current)! + cost(item)
      if (total < (best.get(item.to) ?? Infinity)) {
        best.set(item.to, total)
        previous.set(item.to, { from: current, via: item })
        open.add(item.to)
      }
    }
  }

  const steps: Link[] = []
  for (let at = 'E'; at !== 'S';) {
    const step = previous.get(at)!
    steps.unshift(step.via)
    at = step.from
  }
  const waypoints: Waypoint[] = []
  const add = (at: Coordinate, surface: Surface, name: string, edge: string) => {
    const last = waypoints.at(-1)?.at ?? from
    if (metresBetween(last, at) > 0.5) waypoints.push({ at, surface, name, edge })
  }
  if (start.gap > onTrack) add(start.at, 'open', 'Off-track', 'off')
  for (const step of steps) for (const point of step.points.slice(1)) add(point, step.surface, step.name, step.edge)
  if (end.gap > onTrack) add(to, 'open', 'Off-track', 'off')
  return describe(from, waypoints, avoid.known)
}

/** Summarise a walk that starts at `from`. */
export function describe(from: Coordinate, waypoints: Waypoint[], known: Hazard[]): Path {
  const points = [from, ...waypoints.map((step) => step.at)]
  let metres = 0
  let ms = 0
  const names: string[] = []
  const edgeIds: string[] = []
  waypoints.forEach((step, i) => {
    const length = metresBetween(points[i], step.at)
    metres += length
    ms += length / (baseSpeed * surfacePace[step.surface])
    if (length > 40 && names.at(-1) !== step.name) names.push(step.name)
    if (edgeIds.at(-1) !== step.edge) edgeIds.push(step.edge)
  })
  return { waypoints, points, metres, ms, names, edgeIds, hazards: known.filter((hazard) => distanceToPath(hazard.at, points) < hazard.radius) }
}

/** The safest path and up to two clearly different alternatives. */
export function routeOptions(from: Coordinate, to: Coordinate, known: Hazard[]): Path[] {
  const best = planPath(from, to, { known })
  const others: Path[] = []
  for (const edge of best.edgeIds.filter((id) => id !== 'camp-road' && id !== 'off')) {
    const other = planPath(from, to, { known, penalise: [edge] })
    const signature = other.names.join('>')
    if (signature !== best.names.join('>') && !others.some((option) => option.names.join('>') === signature)) others.push(other)
  }
  others.sort((a, b) => a.hazards.length - b.hazards.length || a.ms - b.ms)
  return [best, ...others.slice(0, 2)]
}

export const minutes = (ms: number) => Math.max(1, Math.round(ms * minutesPerMs))
export function summary(path: Path) {
  const names = path.names.filter((name) => name !== 'Camp road')
  if (!names.length) return 'Direct'
  return names.length > 3 ? `${names.slice(0, 2).join(' → ')} → … → ${names.at(-1)}` : names.join(' → ')
}

/** The point `metres` behind the end of a walked trail. */
export function pointBack(trail: Coordinate[], metres: number): Coordinate {
  let left = metres
  for (let i = trail.length - 1; i > 0; i--) {
    const step = metresBetween(trail[i - 1], trail[i])
    if (step >= left) return interpolate(trail[i], trail[i - 1], step ? left / step : 0)
    left -= step
  }
  return trail[0]
}

const roverStaging: Coordinate = [-24.486749, 15.82125]
const roverDelay = 1150

/** QrX16 drives from its staging area to the camp, then follows 400 m behind the explorer. */
export function roverPosition(trail: Coordinate[], elapsed: number): Coordinate {
  if (elapsed < roverDelay) return interpolate(roverStaging, camp, elapsed / roverDelay)
  return pointBack(trail, 400)
}

/** Fraction of a path that lies within 45 m of scanned ground. */
export function coverage(path: Coordinate[], scanned: Coordinate[][]) {
  const length = pathLength(path)
  if (!length) return 1
  const samples = Math.max(2, Math.ceil(length / 80))
  let seen = 0
  for (let i = 0; i <= samples; i++) {
    const at = pointAlongPath(path, length * i / samples)
    if (scanned.some((stretch) => stretch.length && distanceToPath(at, stretch) < 45)) seen++
  }
  return seen / (samples + 1)
}

export function pointAlongPath(path: Coordinate[], metres: number): Coordinate {
  let left = metres
  for (let i = 1; i < path.length; i++) {
    const step = metresBetween(path[i - 1], path[i])
    if (step >= left) return interpolate(path[i - 1], path[i], step ? left / step : 0)
    left -= step
  }
  return path[path.length - 1]
}
