// What stands on the model. Very little: the landscape is the picture. The camp is three white
// shelters and a mast; everything else is drawn with light. Faint threads on the sand are the
// routes of the mission map, a slim mast marks each destination, and the explorer and the two
// robots are pins of light that move.

import { Shape, type Vec } from './build'
import { ROUTES, SITES, stage, type Spot } from './geo'
import { ELIM, heightAt } from './land'

// Metres become kilometres, magnified so a piece reads from the eye's distance.
const PAWN = 0.03
const onGround = ([x, z]: Spot, lift = 0): Vec => [x, heightAt(x, z) + lift, z]

export const SPOTS = {
  tent: stage(0, 0),
  explorer: stage(0.17, -0.1),
  rover: stage(0.31, -0.07),
  patrol: stage(0.6, -0.14), // CH2019 circles this point, clear of QrX16
  summit: ELIM,
  canyon: SITES.canyon,
}

const C = {
  shell: '#f4f1ea', warm: '#ffd9a0', track: '#fff3dc', metal: '#b9b5ab',
  explorer: '#fff4dc', rover: '#8dffb4', scout: '#9fe3ff', place: '#8fbaff',
}
// The camp turns its doors toward the eye.
export const CAMP_YAW = 2.17

// A shelter: a smooth white dome, like the ones polar and desert expeditions really use.
function dome(s: Shape, x: number, z: number, r: number) {
  const rings: [number, number][] = [[r, 0], [r * 0.985, r * 0.22], [r * 0.9, r * 0.45], [r * 0.74, r * 0.68], [r * 0.5, r * 0.87], [r * 0.24, r * 0.97], [0, r]]
  s.lathe([x, 0, z], rings, [C.shell], 18, 0, true)
}

function camp(s: Shape) {
  dome(s, 0, 0, 2.3)
  dome(s, -3.6, 1.2, 1.5)
  dome(s, 2.9, 2.4, 1.15)
  s.box([0, 0.7, 2.27], [0.9, 1.4, 0.12], C.warm, 1) // lit doorways
  s.box([-3.6, 0.5, 2.68], [0.6, 1, 0.1], C.warm, 1)
  s.limb([4.2, 0, -1.6], [4.2, 6.2, -1.6], 0.06, 0.03, C.metal, 5) // the mast of the link with the HQ
  s.ball([4.2, 6.3, -1.6], [0.12, 0.12, 0.12], C.warm, 1)
}

// A thread laid on the relief along a path: the stronger its glow, the more it shines at night.
function thread(s: Shape, points: Spot[], half: number, colour: string, glow: number) {
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]
    const [bx, bz] = points[i]
    const length = Math.hypot(bx - ax, bz - az)
    const pieces = Math.max(1, Math.ceil(length / 0.03))
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length]
    const at = (t: number, side: number): Vec => {
      const x = ax + (bx - ax) * t - dz * side
      const z = az + (bz - az) * t + dx * side
      return [x, heightAt(x, z) + 0.0035, z]
    }
    for (let k = 0; k < pieces; k++) {
      const [from, to] = [k / pieces, (k + 1) / pieces]
      s.face([at(from, -half), at(to, -half), at(to, half), at(from, half)], colour, [ax, -9, az], glow)
    }
  }
}

// A slim mast with a light on top, for the two destinations.
function mast(s: Shape, height: number, colour: string) {
  s.limb([0, 0, 0], [0, height, 0], 0.07, 0.03, C.metal, 5)
  s.ball([0, height + 0.12, 0], [0.15, 0.15, 0.15], colour, 1)
}

// Everything that does not move, in one mesh.
export function scenery(): Shape {
  const s = new Shape()
  s.place(onGround(SPOTS.tent), CAMP_YAW, PAWN, () => camp(s))
  s.place([0, 0, 0], 0, 1, () => Object.values(ROUTES).forEach((points) => thread(s, points, 0.0035, C.track, 0.12)), false)
  s.place(onGround(ELIM), 0, PAWN, () => mast(s, 1.6, C.place), false)
  s.place(onGround(SITES.canyon), 0, PAWN, () => mast(s, 3.2, C.place), false)
  return s
}

export type Actor = 'explorer' | 'rover' | 'scout'

// The three that move are pins of light, each with its colour.
export function actor(kind: Actor): Shape {
  const s = new Shape()
  const pin = (colour: string, height: number) => () => {
    s.limb([0, 0, 0], [0, 0.03, 0], 0.32, 0.32, colour, 12, 0.7)
    s.limb([0, 0.03, 0], [0, height, 0], 0.03, 0.02, colour, 4, 1)
    s.ball([0, height + 0.13, 0], [0.15, 0.15, 0.15], colour, 1)
  }
  const make = { explorer: pin(C.explorer, 1.7), rover: pin(C.rover, 1.3), scout: pin(C.scout, 1.3) }[kind]
  s.place([0, 0, 0], 0, PAWN, make)
  return s
}
