import { camp, interpolate, makeTrack, routes, type Coordinate, type RouteId } from './mission'
import { distanceMeters } from './roverMotion'

const metersPerDegree = 111_195
const longitudeScale = Math.cos(camp[0] * Math.PI / 180)
const maxSnapMeters = 180
const walkingSpeedKmh: Record<RouteId, number> = { 'access-road': 5, 'gravel-track': 2.4, 'dune-trail': 3 }

type Edge = { from: Coordinate; to: Coordinate; minutes: number; exposed: boolean }
type Profile = 'fastest' | 'lower-exposure'

function distance(a: Coordinate, b: Coordinate) {
  return Math.hypot(a[0] - b[0], (a[1] - b[1]) * longitudeScale) * metersPerDegree
}

const key = (point: Coordinate) => point.join(',')
const edges = (Object.keys(routes) as RouteId[]).flatMap((id) => {
  const route = routes[id]
  return route.points.slice(1).flatMap((to, index): Edge[] => {
    // The two canyon approaches share the same first two segments.
    if (id === 'gravel-track' && index < 2) return []
    const from = route.points[index]
    const minutes = distance(from, to) * 60 / (walkingSpeedKmh[id] * 1000)
    return [{ from, to, minutes, exposed: id === 'access-road' && index >= 2 }]
  })
})

function snap(point: Coordinate, graph: Edge[]) {
  return graph.map((edge) => {
    const dy = edge.to[0] - edge.from[0]
    const dx = (edge.to[1] - edge.from[1]) * longitudeScale
    const projection = ((point[0] - edge.from[0]) * dy + (point[1] - edge.from[1]) * longitudeScale * dx)
      / (dx * dx + dy * dy)
    const fraction = Math.max(0, Math.min(1, projection))
    const position = fraction === 0 ? edge.from : fraction === 1 ? edge.to : interpolate(edge.from, edge.to, fraction)
    return { edge, fraction, position, offset: distance(point, position) }
  }).sort((a, b) => a.offset - b.offset)[0]
}

function splitEdge(graph: Edge[], { edge, position, fraction }: ReturnType<typeof snap>) {
  if (fraction === 0 || fraction === 1) return graph
  return graph.filter((item) => item !== edge).concat(
    { ...edge, to: position, minutes: edge.minutes * fraction },
    { ...edge, from: position, minutes: edge.minutes * (1 - fraction) },
  )
}

function search(origin: Coordinate, destination: Coordinate, graph: Edge[], profile: Profile) {
  const target = key(destination)
  const pending = [{ point: origin, points: [origin], minutes: 0, meters: 0, exposedMeters: 0 }]
  const visited = new Set<string>()

  while (pending.length) {
    pending.sort((a, b) => profile === 'lower-exposure'
      ? a.exposedMeters - b.exposedMeters || a.minutes - b.minutes
      : a.minutes - b.minutes)
    const path = pending.shift()!
    const node = key(path.point)
    if (visited.has(node)) continue
    if (node === target) {
      return { profile, track: makeTrack(path.points), minutes: path.minutes, meters: path.meters, exposedMeters: path.exposedMeters }
    }
    visited.add(node)
    for (const edge of graph) {
      const point = node === key(edge.from) ? edge.to : node === key(edge.to) ? edge.from : null
      if (!point || visited.has(key(point))) continue
      const meters = distance(path.point, point)
      pending.push({
        point,
        points: [...path.points, point],
        minutes: path.minutes + edge.minutes,
        meters: path.meters + meters,
        exposedMeters: path.exposedMeters + (edge.exposed ? meters : 0),
      })
    }
  }
  return null
}

export function planDestination(point: Coordinate, freeExploration = false, origin: Coordinate = camp) {
  if (!point.every(Number.isFinite) || Math.abs(point[0]) >= 85) return null
  if (freeExploration) {
    const meters = distanceMeters(origin, point)
    if (meters < 10) return null
    return {
      position: point,
      offset: 0,
      options: [{ profile: 'off-track' as const, track: makeTrack([origin, point]), minutes: meters * 60 / 3000, meters, exposedMeters: 0 }],
    }
  }
  const departure = snap(origin, edges)
  if (departure.offset > maxSnapMeters) return null
  const fromGraph = splitEdge(edges, departure)
  const arrival = snap(point, fromGraph)
  const { position, offset } = arrival
  if (offset > maxSnapMeters || distance(origin, position) < 10) return null
  const split = splitEdge(fromGraph, arrival)
  const graph = departure.offset === 0 ? split : [...split, {
    from: origin, to: departure.position, minutes: departure.offset * 60 / 3000, exposed: false,
  }]
  const fastest = search(origin, position, graph, 'fastest')
  if (!fastest) return null
  const lowerExposure = search(origin, position, graph, 'lower-exposure')
  return {
    position,
    offset,
    options: lowerExposure && lowerExposure.exposedMeters < fastest.exposedMeters ? [fastest, lowerExposure] : [fastest],
  }
}
