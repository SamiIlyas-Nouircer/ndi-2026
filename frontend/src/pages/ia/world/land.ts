// The relief of the model: a rolling plain around the camp, Elim Dune as a star dune where the
// map puts it, the sand sea beyond it, and the gorge of Sesriem Canyon. One closed formula, so
// the graphics card can evaluate the very same relief for every pixel (see LAND in glsl.ts,
// which mirrors this file line for line). Here it places the pieces on the ground.

import { AWAY, RIGHT, SITES } from './geo'

export const ELIM = SITES.dune
export const CANYON = SITES.canyon
// The white clay pan behind the camp, where the dead camel thorns stand: a colour on the
// ground, not a relief. An ellipse lying across the stage.
export const PAN = { x: -0.674, z: 0.527, across: 0.48, deep: 0.2 }

// 1 in the middle of the pan, 0 outside.
export function onPan(x: number, z: number): number {
  const a = ((x - PAN.x) * RIGHT[0] + (z - PAN.z) * RIGHT[1]) / PAN.across
  const b = ((x - PAN.x) * AWAY[0] + (z - PAN.z) * AWAY[1]) / PAN.deep
  return 1 - smoothstep(0.72, 1, Math.hypot(a, b))
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// A dune in section: a long windward slope, a sharp crest, a short slip face.
const ridge = (t: number) => {
  const u = t - Math.floor(t)
  return u < 0.68 ? u / 0.68 : (1 - u) / 0.32
}

// Across the dunes of the sand sea: a crest stands wherever this number passes a whole plus 0.68.
export function across(x: number, z: number): number {
  const n2 = Math.sin(0.7 * z - 1.3 * Math.sin(0.6 * x + 2))
  return (0.94 * x + 0.34 * z) / 0.78 + 0.4 * n2 + 0.2 * Math.sin(1.9 * z + 0.4)
}
export const WIND: [number, number] = [0.94, 0.34] // the wind climbs the long slope and blows the sand off the crest

// Points along the crests, where the wind lifts the sand: the arms of Elim Dune, then the sand sea.
export function crests(): [x: number, z: number][] {
  const found: [number, number][] = []
  for (let arm = 0; arm < 3; arm++) {
    for (let r = 0.07; r < 0.72; r += 0.008) {
      const turn = (arm * Math.PI - 0.5 - 1.8 * r) / 1.5
      found.push([ELIM[0] + r * Math.cos(turn), ELIM[1] + r * Math.sin(turn)])
    }
  }
  for (let z = -2.4; z < 6.5; z += 0.085) {
    let before = across(-8.2, z)
    for (let x = -8.2 + 0.02; x < -0.9; x += 0.02) {
      const now = across(x, z)
      const crossed = Math.floor(now - 0.68) !== Math.floor(before - 0.68)
      before = now
      if (crossed && land(x, z)[0] > 0.07) found.push([x, z])
    }
  }
  return found
}

// Height in kilometres, and how much of it is dune (0 on the plain, 1 on the sand).
export function land(x: number, z: number): [height: number, dune: number] {
  const n1 = Math.sin(0.9 * x + 1.7 * Math.sin(0.5 * z + 1))
  const n2 = Math.sin(0.7 * z - 1.3 * Math.sin(0.6 * x + 2))
  let h = 0.008 * (n1 + n2)

  const u = -0.92 * x + 0.38 * z
  const sea = smoothstep(1, 2.3, u + 0.3 * n1)
  const over = across(x, z)
  const crest = ridge(over) ** 1.3
  const swell = 0.6 + 0.4 * Math.sin(1.5 * z + 1.3 * n1 + 0.8 * over)
  let dune = sea * (0.16 + 0.34 * smoothstep(1.5, 6, u)) * crest * swell

  const dx = x - ELIM[0]
  const dz = z - ELIM[1]
  const r = Math.hypot(dx, dz)
  const spiral = 1 - Math.abs(Math.sin(1.5 * Math.atan2(dz, dx) + 1.8 * r + 0.5))
  const arms = 1 + (spiral - 1) * smoothstep(0.04, 0.34, r) // the arms meet in a rounded summit
  const foot = 1 - smoothstep(0.75, 1.15, r) // the dune ends on the plain, it does not fade forever
  dune += 0.5 * Math.exp(-(r * r) / 0.6) * foot * (0.42 + 0.58 * arms ** 0.8)

  h += dune
  h *= smoothstep(0.06, 0.4, Math.hypot(x, z))

  const bed = CANYON[1] + 0.16 * Math.sin(2.3 * (x - CANYON[0])) + 0.05 * Math.sin(6.1 * x)
  const reach = 1 - smoothstep(1.1, 1.7, Math.abs(x - CANYON[0] - 0.2))
  const cut = (1 - smoothstep(0.02, 0.085, Math.abs(z - bed))) * reach
  h -= 0.11 * cut

  return [h, Math.min(1, Math.max(0, (dune - 0.012) / 0.07))]
}

export const heightAt = (x: number, z: number) => land(x, z)[0]
