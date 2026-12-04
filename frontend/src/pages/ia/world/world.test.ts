import { describe, expect, it } from 'vitest'
import type { McpEvent } from '../../../api'
import { camp, routes } from '../../../namib/mission'
import { Shape, rgb } from './build'
import { along, ROUTES, SITES, stage, toModel } from './geo'
import { across, CANYON, crests, ELIM, heightAt, land, onPan, PAN } from './land'
import { actor, scenery, SPOTS } from './pieces'
import { course, direction, discElevation, hexToRgb, lightElevation } from './sky'
import { aloft, cast, closeUp, fromTheSky, grid } from './stage'
import { BARRIER, flight, fresh, GATES, heading, onTrack } from './trail'

describe('the model shares the map of the mission', () => {
  it('puts the camp at the origin, in kilometres', () => {
    expect(toModel(camp)).toEqual([0, 0])
    expect(SITES.camp).toEqual([0, 0])
  })

  it('finds Elim Dune 1.5 km to the west and the canyon 3.5 km to the south', () => {
    expect(SITES.dune[0]).toBeCloseTo(-1.49, 1)
    expect(SITES.dune[1]).toBeCloseTo(-0.23, 1) // a little to the north
    expect(SITES.canyon[0]).toBeCloseTo(0.49, 1)
    expect(SITES.canyon[1]).toBeCloseTo(3.5, 1)
  })

  it('keeps the three routes of the map, from the camp to their destination', () => {
    expect(Object.keys(ROUTES).sort()).toEqual(Object.keys(routes).sort())
    for (const points of Object.values(ROUTES)) expect(points[0]).toEqual([0, 0])
    expect(ROUTES['dune-trail'].at(-1)).toEqual(SITES.dune)
    expect(ROUTES['access-road'].at(-1)).toEqual(SITES.canyon)
    expect(ROUTES['gravel-track'].at(-1)).toEqual(SITES.canyon)
  })
})

describe('the relief', () => {
  it('is flat where the camp stands', () => {
    for (const [x, z] of [[0, 0], [0.04, 0], [0, -0.05], [-0.03, 0.03]]) expect(Math.abs(heightAt(x, z))).toBeLessThan(0.001)
  })

  it('raises Elim Dune where the map puts it, above everything around', () => {
    const summit = heightAt(ELIM[0], ELIM[1])
    expect(summit).toBeGreaterThan(0.4)
    for (let a = 0; a < 12; a++) {
      const x = ELIM[0] + 0.7 * Math.cos(a)
      const z = ELIM[1] + 0.7 * Math.sin(a)
      expect(heightAt(x, z)).toBeLessThan(summit)
    }
    expect(land(ELIM[0], ELIM[1])[1]).toBe(1)
  })

  it('cuts the canyon below the plain', () => {
    expect(heightAt(CANYON[0], CANYON[1])).toBeLessThan(-0.08)
    expect(heightAt(CANYON[0], CANYON[1] - 0.5)).toBeGreaterThan(-0.03)
  })

  it('keeps the plain and the clay pan free of dunes, and the sand sea full of them', () => {
    expect(land(0.5, 1.5)[1]).toBeLessThan(0.01)
    expect(land(PAN.x, PAN.z)[1]).toBeLessThan(0.2)
    let crest = 0
    for (let x = -7; x < -4; x += 0.1) for (let z = 0; z < 3; z += 0.1) crest = Math.max(crest, land(x, z)[0])
    expect(crest).toBeGreaterThan(0.25)
  })

  it('has no cliff: two points a metre apart are never far in height', () => {
    for (let i = 0; i < 400; i++) {
      const x = -6 + (i % 20) * 0.45
      const z = -2 + Math.floor(i / 20) * 0.35
      expect(Math.abs(heightAt(x + 0.001, z) - heightAt(x, z))).toBeLessThan(0.004)
      expect(Math.abs(heightAt(x, z + 0.001) - heightAt(x, z))).toBeLessThan(0.004)
    }
    // across the line west of Elim where the angle around the dune wraps
    expect(Math.abs(heightAt(ELIM[0] - 0.3, ELIM[1] + 0.0005) - heightAt(ELIM[0] - 0.3, ELIM[1] - 0.0005))).toBeLessThan(0.002)
  })
})

describe('the sun, the moon and their light', () => {
  it('follows the sun from 6 h to 19 h, the moon at night', () => {
    expect(course(6)).toEqual({ body: 'soleil', along: 0, climb: 0 })
    expect(course(12.5)).toMatchObject({ body: 'soleil', along: 0.5, climb: 1 })
    expect(course(23).body).toBe('lune')
    expect(course(-1)).toEqual(course(23))
    for (const h of [0, 3, 5.9, 9, 18.9, 19, 22]) {
      const { along, climb } = course(h)
      expect(along).toBeGreaterThanOrEqual(0)
      expect(along).toBeLessThanOrEqual(1)
      expect(climb).toBeGreaterThanOrEqual(0)
    }
  })

  it('points in a direction of length one', () => {
    for (const [b, e] of [[0, 0], [1.2, 0.3], [-2, 0.9]]) expect(Math.hypot(...direction(b, e))).toBeCloseTo(1, 6)
    expect(direction(0, Math.PI / 2)[1]).toBeCloseTo(1, 6)
  })

  it('keeps the disc low enough to grab while its light climbs high', () => {
    expect(discElevation(0)).toBeLessThan(0) // it rises from behind the dunes
    expect(discElevation(1)).toBeLessThan(lightElevation(1) / 3)
    expect(lightElevation(0)).toBeGreaterThan(0)
  })

  it('reads the colours of the palette', () => {
    expect(hexToRgb('#ff8000')).toEqual([1, 128 / 255, 0])
  })
})

describe('the mesh of the ground', () => {
  it('is a grid of triangles, finer in the middle', () => {
    const { position, cell, index } = grid(8)
    expect(position).toHaveLength(81 * 2)
    expect(cell).toHaveLength(81)
    expect(index).toHaveLength(8 * 8 * 6)
    expect(Math.max(...index)).toBe(80)
    expect(Math.min(...cell)).toBeGreaterThan(0)
    expect(cell[40]).toBeLessThan(cell[0]) // the centre is finer than the corner
  })
})

describe('finding a way across the model', () => {
  it('walks a path from its start to its end', () => {
    const path = ROUTES['dune-trail']
    expect(along(path, 0).at).toEqual(path[0])
    expect(along(path, 1).at[0]).toBeCloseTo(path.at(-1)![0], 6)
    expect(along(path, 7).at[1]).toBeCloseTo(path.at(-1)![1], 6)
    expect(along(path, -1).at).toEqual(path[0])
    const mid = along(path, 0.5)
    expect(Math.hypot(...mid.heading)).toBeCloseTo(1, 6)
    expect(mid.at[0]).toBeLessThan(0) // on the way west, toward the dune
    expect(mid.at[0]).toBeGreaterThan(SITES.dune[0])
  })

  it('lays the stage out as the eye sees it: to the right, and away', () => {
    expect(stage(0, 0).map(Math.abs)).toEqual([0, 0])
    expect(Math.hypot(...stage(1, 0))).toBeCloseTo(1, 2)
    expect(stage(0, 1)[0]).toBeLessThan(0) // away is toward the sand sea, in the west
  })

  it('knows the clay pan', () => {
    expect(onPan(PAN.x, PAN.z)).toBe(1)
    expect(onPan(0, 0)).toBe(0)
    expect(onPan(PAN.x + 3, PAN.z)).toBe(0)
  })
})

describe('the kit that builds the pieces', () => {
  it('reads colours', () => {
    expect(rgb('#ff0080')).toEqual([1, 0, 128 / 255])
  })

  it('skips a face with too few vertices to form a triangle', () => {
    const s = new Shape()
    s.face([], '#ffffff')
    s.face([[0, 0, 0], [1, 0, 0]], '#ffffff', [0, 1, 0])
    expect(s.count).toBe(0)
  })

  it('turns a face away from the inside of its piece', () => {
    const s = new Shape()
    const square = [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] as [number, number, number][]
    s.face(square, '#ffffff', [0.5, 0, 0.5])
    s.face(square, '#ffffff', [0.5, 2, 0.5])
    expect(s.count).toBe(12) // two squares, two triangles each
    expect(s.normal.slice(0, 3).map((v) => v + 0)).toEqual([0, 1, 0])
    expect(s.normal.slice(18, 21).map((v) => v + 0)).toEqual([0, -1, 0])
  })

  it('builds boxes, balls and limbs out of flat faces', () => {
    const box = new Shape()
    box.box([0, 0, 0], [2, 2, 2], '#804020', 1)
    expect(box.count).toBe(36)
    expect(Math.max(...box.position)).toBe(1)
    expect(new Set(box.glow)).toEqual(new Set([1]))
    const ball = new Shape()
    ball.ball([0, 0, 0], [1, 2, 1], '#804020')
    expect(ball.count).toBe(60)
    expect(Math.max(...ball.position)).toBeLessThanOrEqual(2)
    const pole = new Shape()
    pole.limb([0, 0, 0], [0, 3, 0], 0.1, 0, '#804020', 4)
    expect(pole.count).toBe(4 * 6 + 6) // four sides, one cap; the tip is a point
    for (let i = 0; i < pole.count; i++) {
      const [x, , z, nx, , nz] = [...pole.position.slice(i * 3, i * 3 + 3), ...pole.normal.slice(i * 3, i * 3 + 3)]
      if (Math.abs(pole.normal[i * 3 + 1]) < 0.5) expect(x * nx + z * nz).toBeGreaterThanOrEqual(-1e-9) // faces look outward
    }
  })

  it('places a piece where it is told, turned and scaled, with its shadow on its ground', () => {
    const s = new Shape()
    s.place([10, 2, -4], Math.PI / 2, 0.5, () => s.box([2, 1, 0], [0.2, 0.2, 0.2], '#000000'))
    const xs = s.position.filter((_, i) => i % 3 === 0)
    const zs = s.position.filter((_, i) => i % 3 === 2)
    expect(Math.min(...xs)).toBeGreaterThan(9.9) // a quarter turn sends the piece's x along -z
    expect(Math.max(...xs)).toBeLessThan(10.1)
    expect(Math.max(...zs)).toBeLessThan(-4.9)
    expect(new Set(s.ground)).toEqual(new Set([2]))
    expect(new Set(s.shade)).toEqual(new Set([1]))
    s.place([0, 0, 0], 0, 1, () => s.box([0, 0, 0], [1, 1, 1], '#000000'), false)
    expect(s.shade.at(-1)).toBe(0)
  })
})

describe('the pieces on the model', () => {
  const set = scenery()

  it('stand on the relief, not under it', () => {
    expect(set.count).toBeGreaterThan(1500)
    for (let i = 0; i < set.count; i++) {
      const [x, y, z] = set.position.slice(i * 3, i * 3 + 3)
      expect(Number.isFinite(x + y + z)).toBe(true)
      expect(y).toBeGreaterThan(heightAt(x, z) - 0.05) // on a slope, a hoof may sink a little
    }
  })

  it('put the tent at the camp and a pennant on top of Elim Dune', () => {
    const near = (cx: number, cz: number, r: number) => {
      let top = -1
      for (let i = 0; i < set.count; i++) {
        const [x, y, z] = set.position.slice(i * 3, i * 3 + 3)
        if (Math.hypot(x - cx, z - cz) < r) top = Math.max(top, y - heightAt(cx, cz))
      }
      return top
    }
    expect(near(0, 0, 0.1)).toBeGreaterThan(0.07) // the tent
    expect(near(ELIM[0], ELIM[1], 0.05)).toBeGreaterThan(0.14) // the pennant
    expect(near(CANYON[0], CANYON[1], 0.05)).toBeGreaterThan(0.14)
    expect(near(SPOTS.acacia[0], SPOTS.acacia[1], 0.15)).toBeGreaterThan(0.17) // the camel thorn is the tallest
  })

  it('builds each moving piece around its own feet', () => {
    for (const kind of ['explorer', 'rover', 'scout'] as const) {
      const piece = actor(kind)
      const ys = piece.position.filter((_, i) => i % 3 === 1)
      expect(Math.min(...ys)).toBeCloseTo(0, 2)
      expect(Math.max(...ys)).toBeLessThan(0.1)
      expect(Math.max(...piece.position.map(Math.abs))).toBeLessThan(0.1)
    }
    expect(Math.max(...actor('rover').glow)).toBe(1) // its beacon
  })
})

describe('the three that move', () => {
  it('rest at the camp when the explorer rests', () => {
    const now = cast(12, false)
    expect(now.explorer.at).toEqual(SPOTS.explorer)
    expect(now.rover.at).toEqual(SPOTS.rover)
    expect(now.explorer.hop).toBe(0)
  })

  it('walk the dune trail out and back, QrX16 behind the explorer', () => {
    const trail = ROUTES['dune-trail']
    const far = (at: [number, number]) => Math.hypot(at[0], at[1])
    const start = cast(0, true)
    const out = cast(20, true)
    const turn = cast(45, true)
    const back = cast(70, true)
    expect(far(start.explorer.at)).toBeGreaterThan(0.1) // already out of the camp
    expect(far(out.explorer.at)).toBeGreaterThan(far(start.explorer.at))
    expect(far(turn.explorer.at)).toBeGreaterThan(far(out.explorer.at))
    expect(far(back.explorer.at)).toBeLessThan(far(turn.explorer.at))
    expect(far(out.rover.at)).toBeLessThan(far(out.explorer.at)) // it follows on the way out
    expect(far(back.rover.at)).toBeGreaterThan(far(back.explorer.at)) // and on the way back
    expect(far(turn.explorer.at)).toBeLessThan(far(trail.at(-1)!)) // they do not climb to the summit
    expect(out.explorer.hop).toBeGreaterThanOrEqual(0)
  })

  it('send CH2019 round its patrol whatever the others do', () => {
    for (const t of [0, 3, 9.5, 40]) {
      const { at } = cast(t, false).scout
      expect(Math.hypot(at[0] - SPOTS.patrol[0], at[1] - SPOTS.patrol[1])).toBeCloseTo(0.12, 6)
    }
    expect(cast(0, false).scout.at).not.toEqual(cast(5, false).scout.at)
  })
})

describe('the line of defense on the model', () => {
  it('runs from the relay, on the left of the stage, to the camp', () => {
    expect(GATES).toHaveLength(7)
    expect(Math.hypot(...GATES[6])).toBeLessThan(1e-9)
    expect(Math.hypot(...GATES[0])).toBeGreaterThan(0.5)
    for (let i = 1; i < 7; i++) expect(Math.hypot(...GATES[i])).toBeLessThan(Math.hypot(...GATES[i - 1])) // ever closer to the camp
    expect(onTrack(0)).toEqual(GATES[0])
    expect(onTrack(-3)).toEqual(GATES[0])
    expect(Math.hypot(...onTrack(99))).toBeLessThan(1e-9)
    const half = onTrack(2.5)
    expect(half[0]).toBeCloseTo((GATES[2][0] + GATES[3][0]) / 2, 9)
    expect(Math.abs(heading(0) - heading(6))).toBeLessThan(1) // the track does not turn back on itself
  })

  it('carries an accepted request all the way to the camp', () => {
    const request = { end: 6, tone: 'ok' as const }
    expect(flight(request, 0)).toMatchObject({ part: 0, fade: 0, over: false })
    expect(flight(request, 1.2).part).toBeCloseTo(3, 6)
    expect(flight(request, 1.2)).toMatchObject({ fade: 1, flash: 0 })
    const arrived = flight(request, 2.5)
    expect(arrived.part).toBe(6)
    expect(arrived.flash).toBeGreaterThan(0.8) // the camp lights up
    expect(flight(request, 3.2).over).toBe(true)
  })

  it('stops a refused request short of its gate, and throws it back', () => {
    const request = { end: 1, tone: 'blocked' as const }
    const hit = flight(request, 0.31)
    expect(hit.part).toBeLessThan(1)
    expect(hit.flash).toBeGreaterThan(0.9)
    const thrown = flight(request, 0.9)
    expect(thrown.part).toBeLessThan(hit.part)
    expect(thrown.over).toBe(false)
    expect(flight(request, 2).over).toBe(true)
    expect(flight(request, 2).fade).toBe(0)
  })

  it('stops everything at the barrier when the link is cut', () => {
    const request = { end: 0, tone: 'blocked' as const, cut: true }
    for (const age of [0.1, 0.3, 1, 2]) expect(flight(request, age).part).toBeLessThan(BARRIER)
  })

  it('sends down the track what is new in the activity feed, oldest first', () => {
    const event = (id: number, outcome: McpEvent['outcome']): McpEvent => ({ id, at: '', name: 'x', caller: 'ia', outcome, duration_ms: 1, detail: null })
    const feed = [event(5, 'liaison_coupee'), event(4, 'injection_neutralisee'), event(3, 'refuse'), event(2, 'ok')]
    expect(fresh([], null)).toEqual({ signals: [], seen: null })
    // On arrival, only the latest request is replayed.
    expect(fresh(feed, null)).toEqual({ signals: [{ end: 0, tone: 'blocked', flagged: undefined, cut: true }], seen: 5 })
    expect(fresh(feed, 5).signals).toEqual([])
    const news = fresh(feed, 2)
    expect(news.seen).toBe(5)
    expect(news.signals.map((s) => [s.end, s.tone, s.flagged])).toEqual([[1, 'blocked', undefined], [6, 'flagged', 4], [0, 'blocked', undefined]])
  })

  it('rises above the camp and both destinations for the view from the sky', () => {
    const { eye, target, shift, clear } = fromTheSky(true)
    expect(eye[1]).toBeGreaterThan(8)
    expect(target[0]).toBeGreaterThan(SITES.dune[0])
    expect(target[0]).toBeLessThan(SITES.canyon[0])
    expect(eye[2]).toBeGreaterThan(target[2]) // from a little to the south: the north stays at the top
    expect([shift > 0, clear]).toEqual([true, 1])
    expect(fromTheSky(false).shift).toBe(0)
  })

  it('brings the eye close to a checkpoint, above the ground', () => {
    for (const stop of [0, 3, 6]) {
      const [gx, gz] = GATES[stop]
      for (const wide of [true, false]) {
        const { eye, target } = closeUp(stop, wide)
        expect(Math.hypot(eye[0] - gx, eye[2] - gz)).toBeLessThan(0.6)
        expect(eye[1]).toBeGreaterThan(heightAt(eye[0], eye[2]) + 0.05)
        expect(Math.hypot(target[0] - gx, target[2] - gz)).toBeCloseTo(wide ? 0.11 : 0, 2)
      }
    }
  })
})

describe('what makes the scene alive', () => {
  it('finds the crests of the dunes, where the wind lifts the sand', () => {
    const lines = crests()
    expect(lines.length).toBeGreaterThan(400)
    for (const [x, z] of lines) expect(land(x, z)[1]).toBeGreaterThan(0.3) // always on a dune
    expect(lines.some(([x, z]) => Math.hypot(x - ELIM[0], z - ELIM[1]) < 0.1)).toBe(true) // the arms of Elim Dune
    const sea = lines.filter(([x]) => x < ELIM[0] - 1)
    expect(sea.length).toBeGreaterThan(100)
    for (const [x, z] of sea.slice(0, 40)) expect(Math.abs(((across(x, z) - 0.68) % 1 + 1.5) % 1 - 0.5)).toBeLessThan(0.08) // right on the crest
  })

  it('sends balloons up at dawn only, and birds by day only', () => {
    expect(aloft(10, 7).balloon.size).toBeGreaterThan(0.5)
    expect(aloft(10, 7).balloon2.size).toBeGreaterThan(0.5)
    expect(aloft(10, 14).balloon.size).toBe(0)
    expect(aloft(10, 2).balloon.size).toBe(0)
    expect(aloft(10, 14).flock.size).toBeGreaterThan(0.4)
    expect(aloft(10, 23).flock.size).toBe(0)
    expect(aloft(10, 7).balloon.at[1]).toBeGreaterThan(0.5) // well above the dunes
    expect(aloft(0, 14).flock.at).not.toEqual(aloft(20, 14).flock.at) // they wheel
  })

  it('turns round things on a lathe, with a colour per side', () => {
    const s = new Shape()
    s.lathe([0, 0, 0], [[0, 2], [1, 1], [1, 0]], ['#ff0000', '#ffffff'], 6)
    expect(s.count).toBe(6 * 3 + 6 * 6) // a cone of triangles on a drum of squares
    expect(s.colour.slice(0, 3)).toEqual([1, 0, 0])
    expect(s.colour.slice(9, 12)).toEqual([1, 1, 1])
  })

  it('marks what the wind moves and what swings by itself', () => {
    const s = new Shape()
    s.place([0, 0, 0], 0, 0.5, () => {
      s.box([0, 0, 0], [1, 1, 1], '#000000')
      s.swaying(0.01, () => s.box([0, 0, 0], [1, 1, 1], '#000000'))
      s.swinging(-1, 2, () => s.box([0, 0, 0], [1, 1, 1], '#000000'))
    })
    expect([s.wave[0], s.wave[36], s.wave[72]]).toEqual([0, 0.01, 0])
    expect(s.joint.slice(0, 2)).toEqual([0, 0])
    expect(s.joint.slice(144, 146)).toEqual([-1, 1]) // the hinge height follows the size of the piece
    const walker = actor('explorer')
    expect(new Set(walker.joint.filter((_, i) => i % 2 === 0))).toEqual(new Set([0, 1, -1])) // legs and arms swing
    expect(Math.max(...actor('flock').joint.filter((_, i) => i % 2 === 0))).toBe(2) // wings beat
    expect(Math.min(...scenery().wave)).toBeLessThan(0) // flags and flames flutter
  })
})
