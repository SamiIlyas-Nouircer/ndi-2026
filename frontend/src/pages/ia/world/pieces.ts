// The pieces that stand on the model, like pawns on an expedition table: the camp, the
// explorer, the two robots, the trees of the Namib, oryx on the dune, the routes of the map.
// They are far bigger than life (a tent would be a dot at this scale) but they stand where
// the map puts them.

import { ROUTES, SITES, stage, type Spot } from './geo'
import { ELIM, heightAt, land, PAN } from './land'
import { Shape, type Vec } from './build'
import { BARRIER, GATES, heading, onTrack } from './trail'

// Metres become kilometres, magnified so a pawn reads from the eye's distance.
const PAWN = 0.03

const onGround = ([x, z]: Spot, lift = 0): Vec => [x, heightAt(x, z) + lift, z]

export const SPOTS = {
  tent: stage(0, 0),
  explorer: stage(0.17, -0.1),
  rover: stage(0.31, -0.07),
  patrol: stage(0.52, -0.14), // CH2019 circles this point
  acacia: stage(0.6, -0.24),
  quiver: stage(-0.56, 0.5),
  summit: ELIM,
  canyon: SITES.canyon,
}

const C = {
  canvas: '#f3e8d0', canvasDark: '#d9c6a3', door: '#4a3426', pole: '#5b4636', flag: '#c8432b', pennant: '#145ee8',
  crate: '#b58a55', crateDark: '#8f6a3d', lamp: '#ffd27a',
  jacket: '#d9622b', pack: '#4f7446', skin: '#e8b98f', hat: '#ecdcb4', boots: '#3b2a20',
  hull: '#ece4d2', cargo: '#b58a55', wheel: '#2b2622', metal: '#8d8a82', beacon: '#7dffa8', lens: '#9fe3ff',
  bark: '#4a3426', leaf: '#5d8648', leafLight: '#7aa055', quiverBark: '#cdb78d', quiverLeaf: '#6f9463',
  dead: '#2e2019', strap: '#4f7446', strapDry: '#8a8a4a', rock: '#8a6a55', grass: '#c9a25a', oryx: '#3a2a26', horn: '#241a17',
  flame: '#ffb347', ember: '#ff7a2e', log: '#3b2a20', panel: '#1f3a5c', balloonA: '#c8432b', balloonB: '#f3e8d0', balloonC: '#e9a13b', basket: '#7a5638', bird: '#2a2024',
  track: '#fff3dc', post: '#7a5638', beam: '#5b3f2a', plate: '#faf8f1', pine: '#103d2c', stone: '#5a4030', red: '#c8432b', white: '#fbf6ea', alarm: '#ff5a3c',
}

function tent(s: Shape) {
  const [w, h, l] = [1.9, 2.7, 2.3] // half width, height, half length
  const ridgeA: Vec = [0, h, -l]
  const ridgeB: Vec = [0, h, l]
  const inside: Vec = [0, h / 2, 0]
  s.face([[-w, 0, -l], [-w, 0, l], ridgeB, ridgeA], C.canvas, inside)
  s.face([[w, 0, -l], [w, 0, l], ridgeB, ridgeA], C.canvasDark, inside)
  s.face([[-w, 0, l], [w, 0, l], ridgeB], C.canvas, inside)
  s.face([[-w, 0, -l], [w, 0, -l], ridgeA], C.canvasDark, inside)
  s.face([[-0.55, 0, l + 0.02], [0.55, 0, l + 0.02], [0, 1.7, l + 0.02]], C.door, inside)
  for (const [x, z] of [[-w - 0.9, l + 0.6], [w + 0.9, l + 0.6], [-w - 0.9, -l - 0.6], [w + 0.9, -l - 0.6]]) {
    s.limb([Math.sign(x) * w * 0.5, h * 0.52, Math.sign(z) * l], [x, 0, z], 0.018, 0.018, C.pole, 3) // guy ropes
  }
  s.limb([0, 0, l + 1.3], [0, 4.6, l + 1.3], 0.07, 0.05, C.pole)
  s.swaying(-0.006, () => s.face([[0, 4.5, l + 1.3], [0, 3.6, l + 1.3], [1.5, 4.05, l + 1.3]], C.flag))
  s.box([-2.9, 0.4, 1.2], [0.9, 0.8, 0.9], C.crate)
  s.box([-2.7, 0.3, 2.3], [0.7, 0.6, 0.7], C.crateDark)
  s.box([-2.9, 1.0, 1.2], [0.28, 0.4, 0.28], C.lamp, 1)
  // A solar panel, a dish for the link with the HQ, and the campfire.
  s.limb([3.2, 0, -1.6], [3.2, 0.9, -1.6], 0.06, 0.06, C.metal, 4)
  s.face([[2.3, 0.6, -2.3], [4.1, 0.6, -2.3], [4.1, 1.5, -1.1], [2.3, 1.5, -1.1]], C.panel)
  s.limb([3.6, 0, 1.4], [3.6, 1.5, 1.4], 0.06, 0.05, C.metal, 4)
  s.lathe([3.6, 1.5, 1.4], [[0, 0], [0.5, 0.18], [0.8, 0.5]], [C.plate, C.canvasDark], 8)
  for (const turn of [0, 2.1, 4.2]) s.limb([-1 + Math.cos(turn) * 0.5, 0.08, 4.6 + Math.sin(turn) * 0.5], [-1 - Math.cos(turn) * 0.5, 0.2, 4.6 - Math.sin(turn) * 0.5], 0.1, 0.09, C.log, 4)
  s.swaying(-0.003, () => {
    s.lathe([-1, 0.15, 4.6], [[0.34, 0], [0.24, 0.45], [0, 1.15]], [C.ember, C.flame], 5, 1)
    s.lathe([-0.85, 0.15, 4.7], [[0.2, 0], [0.14, 0.3], [0, 0.75]], [C.flame, C.lamp], 4, 1)
  })
}

function explorer(s: Shape) {
  s.swinging(1, 0.9, () => s.limb([-0.17, 0, 0], [-0.15, 0.9, 0], 0.11, 0.13, C.boots, 4))
  s.swinging(-1, 0.9, () => s.limb([0.17, 0, 0], [0.15, 0.9, 0], 0.11, 0.13, C.boots, 4))
  s.box([0, 1.25, 0], [0.62, 0.74, 0.38], C.jacket)
  s.box([0, 1.3, -0.3], [0.5, 0.62, 0.26], C.pack)
  s.swinging(-1, 1.55, () => s.limb([-0.4, 1.55, 0], [-0.46, 0.95, 0.08], 0.09, 0.08, C.jacket, 4))
  s.swinging(1, 1.55, () => s.limb([0.4, 1.55, 0], [0.46, 0.95, 0.08], 0.09, 0.08, C.jacket, 4))
  s.limb([0.52, 0, 0.18], [0.5, 1.5, 0.12], 0.035, 0.03, C.pole, 4) // a walking staff
  s.ball([0, 1.82, 0], [0.19, 0.2, 0.19], C.skin)
  s.limb([0, 1.93, 0], [0, 1.97, 0], 0.42, 0.42, C.hat, 7)
  s.limb([0, 1.97, 0], [0, 2.14, 0], 0.2, 0.17, C.hat, 6)
}

function rover(s: Shape) {
  s.box([0, 0.75, 0], [2.5, 0.5, 1.4], C.hull)
  s.box([-0.25, 1.25, 0], [1.3, 0.5, 1.1], C.cargo)
  for (const [x, z] of [[-0.85, 0.78], [0.85, 0.78], [-0.85, -0.78], [0.85, -0.78]]) {
    s.limb([x, 0.42, z - 0.14], [x, 0.42, z + 0.14], 0.42, 0.42, C.wheel, 8)
  }
  s.limb([0.95, 1.0, 0], [0.95, 2.5, 0], 0.045, 0.03, C.metal, 4)
  s.ball([0.95, 2.58, 0], [0.13, 0.13, 0.13], C.beacon, 1)
}

function scout(s: Shape) {
  s.box([0, 0.55, 0], [1.0, 0.36, 0.8], C.hull)
  for (const z of [-0.5, 0.5]) s.limb([0, 0.34, z - 0.1], [0, 0.34, z + 0.1], 0.34, 0.34, C.wheel, 8)
  s.limb([0, 0.7, 0], [0, 1.85, 0], 0.07, 0.06, C.metal, 4)
  s.box([0, 2.0, 0], [0.56, 0.36, 0.4], C.wheel)
  s.box([0.29, 2.0, 0], [0.04, 0.2, 0.24], C.lens, 1)
}

function acacia(s: Shape) {
  s.limb([0, 0, 0], [0.3, 2.7, 0.1], 0.42, 0.28, C.bark, 6)
  s.limb([0.3, 2.6, 0.1], [-1.7, 4.9, 0.3], 0.26, 0.12, C.bark)
  s.limb([0.3, 2.6, 0.1], [2.0, 5.2, -0.4], 0.26, 0.12, C.bark)
  s.limb([0.3, 2.6, 0.1], [0.3, 5.6, 1.3], 0.2, 0.1, C.bark)
  s.swaying(0.004, () => {
    s.ball([-1.9, 5.3, 0.2], [2.7, 0.75, 2.3], C.leaf)
    s.ball([2.1, 5.7, -0.4], [3.1, 0.85, 2.6], C.leaf)
    s.ball([0.3, 6.1, 1.1], [2.5, 0.7, 2.1], C.leafLight)
    s.ball([-0.6, 6.4, -0.9], [1.9, 0.55, 1.6], C.leafLight)
    s.ball([3.4, 5.2, 1.0], [1.6, 0.5, 1.4], C.leaf)
  })
}

function quiver(s: Shape) {
  s.limb([0, 0, 0], [0, 2.3, 0], 0.55, 0.36, C.quiverBark, 7)
  const forks: Vec[] = [[-1.2, 3.7, 0.2], [1.1, 3.9, -0.3], [0.1, 4.1, 1.0], [-0.2, 3.9, -1.0]]
  for (const tip of forks) {
    s.limb([0, 2.2, 0], tip, 0.26, 0.16, C.quiverBark)
    s.ball([tip[0], tip[1] + 0.3, tip[2]], [0.62, 0.42, 0.62], C.quiverLeaf)
  }
}

function deadTree(s: Shape, lean: number) {
  s.limb([0, 0, 0], [0.3 * lean, 2.0, 0], 0.2, 0.13, C.dead)
  s.limb([0.3 * lean, 1.9, 0], [-1.3, 3.6, 0.3], 0.12, 0.03, C.dead, 4)
  s.limb([0.3 * lean, 1.9, 0], [1.2, 3.9, -0.2], 0.12, 0.03, C.dead, 4)
  s.limb([-0.5, 2.7, 0.1], [-1.5, 2.9, -0.4], 0.07, 0.02, C.dead, 4)
  s.limb([0.7, 3.0, -0.1], [1.7, 3.0, 0.5], 0.07, 0.02, C.dead, 4)
}

// Long strap leaves that arch out of a low stump and lie on the sand.
function welwitschia(s: Shape) {
  s.ball([0, 0.1, 0], [0.35, 0.16, 0.35], C.bark)
  for (const turn of [0, 0.5, 2.9, 3.6, 1.7, 4.8]) {
    const out = (reach: number, up: number, half: number, side: number): Vec => [
      Math.cos(turn) * reach - Math.sin(turn) * half * side,
      up,
      Math.sin(turn) * reach + Math.cos(turn) * half * side,
    ]
    s.face([out(0.2, 0.14, 0.17, -1), out(1.3, 0.34, 0.2, -1), out(1.3, 0.34, 0.2, 1), out(0.2, 0.14, 0.17, 1)], C.strap)
    s.face([out(1.3, 0.34, 0.2, -1), out(2.7, 0.03, 0.05, -1), out(2.7, 0.03, 0.05, 1), out(1.3, 0.34, 0.2, 1)], C.strapDry)
  }
}

function oryx(s: Shape) {
  s.box([0, 1.15, 0], [1.6, 0.62, 0.5], C.oryx)
  for (const [x, z] of [[-0.62, 0.16], [-0.5, -0.16], [0.62, 0.16], [0.5, -0.16]]) s.limb([x, 0, z], [x, 0.9, z], 0.07, 0.1, C.oryx, 4)
  s.limb([0.7, 1.3, 0], [1.15, 1.95, 0], 0.2, 0.14, C.oryx, 4)
  s.box([1.3, 2.0, 0], [0.5, 0.26, 0.24], C.oryx)
  s.limb([1.15, 2.1, 0.07], [0.55, 3.3, 0.14], 0.035, 0.012, C.horn, 4)
  s.limb([1.15, 2.1, -0.07], [0.55, 3.3, -0.14], 0.035, 0.012, C.horn, 4)
  s.limb([-0.8, 1.35, 0], [-0.95, 0.6, 0], 0.04, 0.02, C.horn, 4)
}

function pennant(s: Shape, colour: string) {
  s.limb([0, 0, 0], [0, 5.2, 0], 0.09, 0.06, C.pole)
  s.swaying(-0.006, () => s.face([[0, 5.1, 0], [0, 3.9, 0], [2.0, 4.5, 0]], colour))
}

// The dashes of a route of the map, laid on the relief.
function dashes(s: Shape, points: Spot[]) {
  const [long, wide, gap] = [0.034, 0.011, 0.07]
  let carry = 0.08
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]
    const [bx, bz] = points[i]
    const length = Math.hypot(bx - ax, bz - az)
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length]
    for (let at = carry; at < length; at += gap) {
      const corner = (along: number, side: number): Vec => {
        const x = ax + dx * (at + along) - dz * side
        const z = az + dz * (at + along) + dx * side
        return [x, heightAt(x, z) + 0.004, z]
      }
      s.face([corner(0, -wide), corner(long, -wide), corner(long, wide), corner(0, wide)], C.track)
    }
    carry = gap - ((length - carry) % gap)
  }
}

// A gate of the line of defense: two posts on stone feet, a beam, a lantern on each post, and
// the plate where its sign is pinned.
function gate(s: Shape) {
  for (const x of [-1.15, 1.15]) {
    s.lathe([x, 0, 0], [[0.34, 0], [0.3, 0.3], [0.2, 0.36]], [C.rock, C.stone], 6)
    s.limb([x, 0.3, 0], [x, 2.7, 0], 0.15, 0.12, C.post, 5)
    s.box([x * 1.22, 2.2, 0], [0.2, 0.3, 0.2], C.lamp, 1)
  }
  s.box([0, 2.8, 0], [3.1, 0.28, 0.36], C.beam)
  s.box([0, 3.0, 0], [2.5, 0.12, 0.5], C.post)
  s.limb([0, 3.06, 0], [0, 3.16, 0], 0.62, 0.62, C.pine, 10)
}

// A hot-air balloon, as they rise over Sossusvlei at dawn.
function balloon(s: Shape, stripes: string[]) {
  s.lathe([0, 3.4, 0], [[0, 9.6], [2.9, 8.9], [4.3, 7], [4.5, 5], [3.3, 2.6], [1.1, 0.5], [0.9, 0]], stripes, 10)
  s.box([0, 2.1, 0], [1.1, 0.9, 1.1], C.basket)
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) s.limb([x, 2.5, z], [x * 1.7, 3.5, z * 1.7], 0.025, 0.025, C.pole, 3)
}

// A bird in the distance: two wings that beat.
function bird(s: Shape, x: number, y: number, z: number) {
  s.swinging(2, x, () => {
    s.face([[x, y, z], [x - 1.5, y, z - 0.5], [x - 0.3, y, z + 0.5]], C.bird)
    s.face([[x, y, z], [x + 1.5, y, z - 0.5], [x + 0.3, y, z + 0.5]], C.bird)
  })
}

// The relay where the requests of the assistants arrive: a mast, a dish, a red light.
function relay(s: Shape) {
  s.limb([0, 0, 0], [0, 4.6, 0], 0.2, 0.08, C.metal, 5)
  s.limb([-0.9, 0, 0.5], [0, 2.4, 0], 0.06, 0.05, C.metal, 4)
  s.limb([0.9, 0, 0.5], [0, 2.4, 0], 0.06, 0.05, C.metal, 4)
  s.limb([0, 0, -1], [0, 2.4, 0], 0.06, 0.05, C.metal, 4)
  s.ball([0.25, 3.7, 0.5], [0.75, 0.75, 0.22], C.plate)
  s.ball([0, 4.75, 0], [0.16, 0.16, 0.16], C.alarm, 1)
}

// The stones of the track, from the relay to the camp, and the post of the barrier.
function track(s: Shape) {
  for (let part = 0.12; part < GATES.length - 1.25; part += 0.2) {
    const [x, z] = onTrack(part)
    s.place([x, heightAt(x, z), z], part * 5, PAWN, () => s.limb([0, 0, 0], [0, 0.1, 0], 0.26, 0.22, C.stone, 6), false)
  }
  s.place(onGround(BARRIER_POST), heading(0), PAWN, () => s.limb([0, 0, 0], [0, 1.5, 0], 0.2, 0.16, C.pine, 5))
}

// The barrier stands on the left of the track; its arm reaches across.
const [bx, bz] = onTrack(BARRIER)
const side = heading(0) + Math.PI / 2
export const BARRIER_POST: Spot = [bx - Math.sin(side) * 0.045, bz - Math.cos(side) * 0.045]
export const BARRIER_YAW = heading(0)

// Everything that does not move, in one mesh.
export function scenery(): Shape {
  const s = new Shape()
  s.place(onGround(SPOTS.tent), 2.6, PAWN, () => tent(s))
  s.place(onGround(SPOTS.acacia), 0.4, PAWN * 1.05, () => acacia(s))
  s.place(onGround(SPOTS.quiver), 1.1, PAWN, () => quiver(s))
  s.place(onGround(stage(0.4, 0.12)), 0.6, PAWN * 1.2, () => welwitschia(s))
  s.place(onGround(stage(-0.52, 0.3)), 0, PAWN, () => s.ball([0, 0.3, 0], [1.5, 0.7, 1.1], C.rock))
  s.place(onGround(stage(0.95, -0.2)), 1, PAWN, () => s.ball([0, 0.2, 0], [1.0, 0.5, 0.8], C.rock))
  const pan: Spot = [PAN.x, PAN.z]
  for (const [right, away, lean, turn] of [[-0.24, 0.02, -1, 0.3], [0.03, -0.05, 1, 1.4], [0.27, 0.05, -0.5, 2.5]]) {
    const [ox, oz] = stage(right, away)
    s.place(onGround([pan[0] + ox, pan[1] + oz]), turn, PAWN * 1.15, () => deadTree(s, lean))
  }
  // Tufts of grass and pebbles all over the plain, thrown by a fixed dice so they never move.
  let dice = 7
  const roll = () => (dice = (dice * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 150; i++) {
    const [right, away] = [-1.1 + 2.6 * roll(), -0.55 + 1.6 * roll()]
    const spot = stage(right, away)
    const busy = Math.hypot(spot[0], spot[1]) < 0.16 || GATES.some((g) => Math.hypot(g[0] - spot[0], g[1] - spot[1]) < 0.06) || land(spot[0], spot[1])[1] > 0.3
    if (busy) continue
    if (i % 4 === 0) {
      s.place(onGround(spot), roll() * 6, PAWN * (0.5 + roll()), () => s.ball([0, 0.12, 0], [0.5, 0.26, 0.4], roll() > 0.5 ? C.rock : C.stone), false)
    } else {
      s.place(onGround(spot), roll() * 6, PAWN * (0.7 + 0.6 * roll()), () =>
        s.swaying(0.0035, () => {
          for (const [x, z] of [[-0.25, 0], [0, 0.2], [0.25, -0.05], [0.1, -0.2], [-0.1, -0.15]]) s.limb([x * 0.6, 0, z * 0.6], [x * 1.7, 0.95, z * 1.7], 0.05, 0.01, C.grass, 3)
        }),
      )
    }
  }
  // On the dune, shadows would have to follow the slope: the oryx and the pennants cast none.
  s.place(onGround(ELIM), 0.5, PAWN, () => pennant(s, C.pennant), false)
  s.place(onGround(SITES.canyon), 0.5, PAWN, () => pennant(s, C.pennant), false)
  for (const [right, away, turn] of [[-0.13, 0.02, 3.4], [-0.25, 0.03, 3.1]]) {
    const [ox, oz] = stage(right, away)
    s.place(onGround([ELIM[0] + ox, ELIM[1] + oz]), turn, PAWN * 1.5, () => oryx(s), false)
  }
  s.place([0, 0, 0], 0, 1, () => Object.values(ROUTES).forEach((points) => dashes(s, points)), false)
  s.place(onGround(GATES[0]), 0.4, PAWN, () => relay(s))
  for (let i = 1; i < GATES.length - 1; i++) s.place(onGround(GATES[i]), heading(i), PAWN, () => gate(s))
  track(s)
  return s
}

// The three that move, each in its own mesh, built around its own feet.
export type Actor = 'explorer' | 'rover' | 'scout' | 'barrier' | 'balloon' | 'balloon2' | 'flock'

export function actor(kind: Actor): Shape {
  const s = new Shape()
  // The arm of the barrier, red and white, built from its hinge.
  const arm = () => {
    for (let i = 0; i < 6; i++) s.box([0.3 + i * 0.5, 0, 0], [0.5, 0.2, 0.16], i % 2 ? C.white : C.red)
  }
  const flock = () => {
    for (const [x, y, z] of [[0, 0, 0], [-2.6, 0.5, -1.8], [2.4, -0.3, -2], [-5, 0.9, -3.9], [4.9, 0.2, -4.2], [-7.6, 1.2, -6], [7.4, 0.6, -6.5]]) bird(s, x, y, z)
  }
  const make = {
    explorer: () => explorer(s),
    rover: () => rover(s),
    scout: () => scout(s),
    barrier: arm,
    balloon: () => balloon(s, [C.balloonA, C.balloonB]),
    balloon2: () => balloon(s, [C.balloonC, C.balloonB, C.pennant, C.balloonB]),
    flock,
  }[kind]
  const grounded = kind === 'explorer' || kind === 'rover' || kind === 'scout'
  s.place([0, 0, 0], 0, kind === 'explorer' ? PAWN * 1.15 : PAWN, make, grounded)
  return s
}
