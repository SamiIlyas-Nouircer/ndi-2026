import { expect, it } from 'vitest'
import { camp, canyon, dune, interpolate, routeProgress, routes, timing } from './mission'
import { planDestination } from './routePlanner'

it('offers a faster canyon trip and a longer route along less exposed tracks', () => {
  const plan = planDestination(canyon)
  expect(plan?.options.map((route) => route.profile)).toEqual(['fastest', 'lower-exposure'])
  const [fast, low] = plan!.options
  expect(fast.minutes).toBeLessThan(low.minutes)
  expect(low.exposedMeters).toBe(0)
  expect(fast.track.points).toEqual(routes['access-road'].points)
  expect(low.track.points.at(-1)).toEqual(canyon)
})

it('reaches a pin partway along a track without going past it', () => {
  const trail = routes['dune-trail'].points
  const midway = interpolate(trail[2], trail[3], 0.5)
  const plan = planDestination([midway[0] + 0.00015, midway[1]])
  expect(plan?.offset).toBeGreaterThan(0)
  expect(plan?.options).toHaveLength(1)
  const track = plan!.options[0].track
  expect(track.points.slice(0, -1)).toEqual(trail.slice(0, 3))
  expect(routeProgress(track, timing.arrival)).toEqual({ traveled: track.points, remaining: [] })
  expect(plan?.position[0]).toBeCloseTo(midway[0], 3)
})

it('uses a single route to Elim Dune and declines distant pins or the starting point', () => {
  expect(planDestination(dune)?.options).toHaveLength(1)
  expect(planDestination(camp)).toBeNull()
  expect(planDestination([-24.54, 15.85])).toBeNull()
})

it('keeps an exact off-track pin when free exploration is enabled', () => {
  const pin = [-24.58, 15.9] as const
  expect(planDestination([...pin])).toBeNull()
  const plan = planDestination([...pin], true)
  expect(plan?.position).toEqual(pin)
  expect(plan?.options[0].profile).toBe('off-track')
  expect(plan?.options[0].track.points).toEqual([camp, pin])
})

it('declines invalid positions and too-short off-track trips', () => {
  expect(planDestination([NaN, camp[1]], true)).toBeNull()
  expect(planDestination([85, camp[1]], true)).toBeNull()
  expect(planDestination(camp, true)).toBeNull()
})

it('reroutes between two points on the same trail segment without returning to camp', () => {
  const trail = routes['dune-trail'].points
  const origin = interpolate(trail[1], trail[2], 0.25)
  const destination = interpolate(trail[1], trail[2], 0.75)
  const plan = planDestination(destination, false, origin)
  expect(plan?.options).toHaveLength(1)
  const points = plan!.options[0].track.points
  expect(points[0]).toEqual(origin)
  expect(points.at(-1)?.[0]).toBeCloseTo(destination[0], 8)
  expect(points.at(-1)?.[1]).toBeCloseTo(destination[1], 8)
  expect(points).not.toContainEqual(camp)
  expect(points).not.toContainEqual(trail[2])
  expect(planDestination(camp, false, origin)?.options[0].track.points.at(-1)).toEqual(camp)
})

it('keeps a free-roam detour anchored to the current position', () => {
  const origin = canyon
  const destination: [number, number] = [-24.54, 15.85]
  expect(planDestination(destination, true, origin)?.options[0].track.points).toEqual([origin, destination])
})
