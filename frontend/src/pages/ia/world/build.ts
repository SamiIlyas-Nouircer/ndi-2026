// A small kit to build faceted pieces (tent, rover, trees) out of flat faces, in code: no model
// file is downloaded. Every face carries its own normal, so the pieces catch the light like
// folded paper.

export type Vec = [number, number, number]

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => mul(a, 1 / (Math.hypot(...a) || 1))

export const rgb = (hex: string): Vec => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as Vec

// The twelve corners and twenty faces of an icosahedron: the roundest shape that stays faceted.
const G = (1 + Math.sqrt(5)) / 2
const ICO: Vec[] = ([[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]] as Vec[]).map(unit)
const ICO_FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]

export class Shape {
  position: number[] = []
  normal: number[] = []
  colour: number[] = []
  glow: number[] = []
  ground: number[] = [] // height of the ground under the piece, where its shadow falls
  shade: number[] = [] // 1 when the piece casts a shadow on flat ground
  wave: number[] = [] // how far the wind moves it (kilometres); negative for cloth and flames, which flutter
  joint: number[] = [] // what moves by itself: [1 or -1, hinge height] for a leg or an arm, [2, 0] for a wing

  private origin: Vec = [0, 0, 0]
  private yaw = 0
  private size = 1
  private casts = 1
  private sway = 0
  private hinge: [number, number] = [0, 0]

  // Everything added inside `make` moves with the wind.
  swaying(amount: number, make: () => void) {
    this.sway = amount
    make()
    this.sway = 0
  }

  // Everything added inside `make` swings from a hinge (a leg, an arm) or flaps (a wing).
  swinging(side: number, height: number, make: () => void) {
    this.hinge = [side, height * this.size]
    make()
    this.hinge = [0, 0]
  }

  // Everything added inside `make` is placed at `origin` (kilometres), turned and scaled.
  place(origin: Vec, yaw: number, size: number, make: () => void, casts = true) {
    const before = [this.origin, this.yaw, this.size, this.casts] as const
    this.origin = origin
    this.yaw = yaw
    this.size = size
    this.casts = casts ? 1 : 0
    make()
    ;[this.origin, this.yaw, this.size, this.casts] = before
  }

  private put([x, y, z]: Vec): Vec {
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    return [this.origin[0] + (x * c + z * s) * this.size, this.origin[1] + y * this.size, this.origin[2] + (z * c - x * s) * this.size]
  }

  // A flat face. When `inside` is given, the face is turned to look away from that point.
  face(points: Vec[], colour: string, inside?: Vec, glow = 0, normals?: Vec[]) {
    if (points.length < 3) return
    let n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])))
    let ring = points
    let own = normals
    if (inside) {
      const centre = mul(points.reduce<Vec>((sum, point) => add(sum, point), [0, 0, 0]), 1 / points.length)
      if (dot(n, sub(centre, inside)) < 0) {
        ring = [...points].reverse()
        own = normals && [...normals].reverse()
        n = mul(n, -1)
      }
    }
    const c = Math.cos(this.yaw)
    const s = Math.sin(this.yaw)
    const turn = (v: Vec): Vec => [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s]
    const tint = rgb(colour)
    for (let i = 1; i < ring.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = ring[k]
        this.position.push(...this.put(p))
        this.normal.push(...turn(own ? own[k] : n)) // its own normal makes a round thing look round
        this.colour.push(...tint)
        this.glow.push(glow)
        this.ground.push(this.origin[1])
        this.shade.push(this.casts)
        this.wave.push(this.sway)
        this.joint.push(...this.hinge)
      }
    }
  }

  box(centre: Vec, [sx, sy, sz]: Vec, colour: string, glow = 0) {
    const [x, y, z] = centre
    const corner = (i: number, j: number, k: number): Vec => [x + (i - 0.5) * sx, y + (j - 0.5) * sy, z + (k - 0.5) * sz]
    for (const axis of [0, 1, 2]) {
      for (const side of [0, 1]) {
        const ring: Vec[] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
          const ijk = [0, 0, 0]
          ijk[axis] = side
          ijk[(axis + 1) % 3] = a
          ijk[(axis + 2) % 3] = b
          return corner(ijk[0], ijk[1], ijk[2])
        })
        this.face(ring, colour, centre, glow)
      }
    }
  }

  // A faceted ball, stretched along its three axes: heads, canopies, rocks.
  ball(centre: Vec, [rx, ry, rz]: Vec, colour: string, glow = 0) {
    for (const face of ICO_FACES) {
      this.face(face.map((i) => [centre[0] + ICO[i][0] * rx, centre[1] + ICO[i][1] * ry, centre[2] + ICO[i][2] * rz] as Vec), colour, centre, glow)
    }
  }

  // A limb from a to b, with a radius at each end: trunks, legs, poles, horns, wheels.
  limb(a: Vec, b: Vec, ra: number, rb: number, colour: string, sides = 5, glow = 0) {
    const axis = unit(sub(b, a))
    const u = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]))
    const v = cross(axis, u)
    const ring = (at: Vec, r: number) =>
      Array.from({ length: sides }, (_, i) => {
        const t = (i / sides) * Math.PI * 2
        return add(at, add(mul(u, Math.cos(t) * r), mul(v, Math.sin(t) * r)))
      })
    const low = ring(a, ra)
    const high = ring(b, rb)
    const middle = mul(add(a, b), 0.5)
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      this.face([low[i], low[j], high[j], high[i]], colour, middle, glow)
    }
    if (ra > 0) this.face(low, colour, middle, glow)
    if (rb > 0) this.face(high, colour, middle, glow)
  }

  // A round thing turned on a lathe: rings of a given radius at a given height, one colour per
  // side. A radius of zero closes the shape in a point.
  lathe(centre: Vec, rings: [radius: number, height: number][], colours: string[], sides = 8, glow = 0, smooth = false) {
    const at = (ring: number, side: number): Vec => {
      const t = (side / sides) * Math.PI * 2
      return [centre[0] + Math.cos(t) * rings[ring][0], centre[1] + rings[ring][1], centre[2] + Math.sin(t) * rings[ring][0]]
    }
    const inside: Vec = [centre[0], centre[1] + (rings[0][1] + rings[rings.length - 1][1]) / 2, centre[2]]
    // The way the surface faces at a ring: square to the outline of the shape, all the way round.
    const out = (ring: number, side: number): Vec => {
      const t = (side / sides) * Math.PI * 2
      const [r0, h0] = rings[Math.max(0, ring - 1)]
      const [r1, h1] = rings[Math.min(rings.length - 1, ring + 1)]
      const [across, up] = [h1 - h0, r0 - r1]
      const flip = across < 0 ? -1 : 1
      return unit([Math.cos(t) * across * flip, up * flip, Math.sin(t) * across * flip])
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const quad = [at(r, i), at(r, i + 1), at(r + 1, i + 1), at(r + 1, i)]
        const round = [out(r, i), out(r, i + 1), out(r + 1, i + 1), out(r + 1, i)]
        const cut = (list: Vec[]) => (rings[r][0] === 0 ? list.slice(1) : rings[r + 1][0] === 0 ? list.slice(0, 3) : list)
        this.face(cut(quad), colours[i % colours.length], inside, glow, smooth ? cut(round) : undefined)
      }
    }
  }

  get count() {
    return this.position.length / 3
  }
}
