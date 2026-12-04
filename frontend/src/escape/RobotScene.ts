/* The hacked mule robot QrX16 in 3D, on a diagnostic platform in the night desert.
   Its 5 modules lie scattered and glitching; each solved puzzle flies one home.
   Viruses orbit and shoot at it; restored modules block the shots. Loaded only
   when the console opens (three.js is a separate chunk); without WebGL the game
   shows Robot2D instead. */
import * as THREE from 'three'
import { seeded } from './random'

export type SceneMode = 'intro' | 'play' | 'won' | 'failed' | 'abandoned'
type Vec = [number, number, number]
type Mats = { metal: THREE.MeshStandardMaterial; dark: THREE.MeshStandardMaterial; acc: THREE.MeshStandardMaterial }
type Part = {
  g: THREE.Group
  ghost: THREE.Group
  gm: THREE.LineBasicMaterial
  mats: THREE.MeshStandardMaterial[]
  t: number
  target: number
  snapped: boolean
  flash: number
  hit: number
  home: { p: THREE.Vector3; q: THREE.Quaternion }
  broken: { p: THREE.Vector3; q: THREE.Quaternion }
}
type Virus = { m: THREE.Mesh; a: number; r: number; h: number; s: number; cool: number }
type Fx = { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number }

const RED: Vec = [2.4, 0.35, 0.15]
const ORANGE: Vec = [2.4, 1.1, 0.2]
const CYAN: Vec = [0.4, 1.8, 2.4]
const GREEN: Vec = [0.5, 2.4, 1.1]
const STOPS: Vec[] = [
  [1, 0.3, 0.23],
  [1, 0.42, 0.18],
  [1, 0.6, 0.18],
  [0.95, 0.76, 0.23],
  [0.72, 0.9, 0.29],
  [0.36, 1, 0.63],
]
const MAX_PARTICLES = 1200
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const overshoot = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const cyl = (a: number, b: number, h: number, s = 16) => new THREE.CylinderGeometry(a, b, h, s)
const sph = (r: number) => new THREE.SphereGeometry(r, 16, 16)
const glow = (color: THREE.ColorRepresentation, extra: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ color, toneMapped: false, ...extra })
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } as const

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

/** Dune height: flat around the platform, rolling further out. */
export function duneHeight(x: number, z: number) {
  const k = Math.min(1, Math.max(0, (Math.hypot(x, z) - 8) / 20))
  return k * k * (3.2 * Math.sin(x * 0.055 + z * 0.03) + 1.7 * Math.sin(x * 0.13 - z * 0.1) + 0.8 * Math.sin(z * 0.22 + x * 0.04)) - 0.25
}

/** Ambient colour from red (under attack) to green (secure), `level` = modules restored (0..5). */
export function accent(level: number) {
  const i = Math.min(4, Math.floor(level))
  const f = level - i
  const [a, b] = [STOPS[i], STOPS[Math.min(5, i + 1)]]
  return new THREE.Color(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f)
}

export class RobotScene {
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500)
  private readonly rand = seeded(2026)
  private readonly parts: Part[] = []
  private readonly viruses: Virus[] = []
  private readonly beams: Fx[] = []
  private readonly rings: Fx[] = []
  private readonly lamps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []
  private readonly armPivots: THREE.Group[] = []
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private readonly particles = {
    pos: new Float32Array(MAX_PARTICLES * 3),
    col: new Float32Array(MAX_PARTICLES * 3),
    vel: new Float32Array(MAX_PARTICLES * 3),
    base: new Float32Array(MAX_PARTICLES * 3),
    life: new Float32Array(MAX_PARTICLES),
    next: 0,
    geo: new THREE.BufferGeometry(),
  }
  private edgeM = glow(0xff4d3a)
  private scanM = glow(0xff4d3a, { ...additive, opacity: 0.7 })
  private visorM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff2a1a, emissiveIntensity: 3 })
  private coreM = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x5dffa0, emissiveIntensity: 0 })
  private bulbM = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xff2a1a, emissiveIntensity: 3 })
  private alarm = new THREE.PointLight(0xff2a1a, 0, 20, 1.4)
  private heal = new THREE.PointLight(0x5fffb0, 0, 14, 1.6)
  private scan!: THREE.Mesh
  private shield!: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly resizeObserver: ResizeObserver | null
  private mode: SceneMode = 'intro'
  private solved = 0
  private level = 0
  private time = 0
  private last = 0
  private winT = 0
  private shake = 0
  private alarmBoost = 0
  private yaw = 0.6
  private yawOff = 0
  private camR = 11
  private camRT = 11
  private focusY = 1.9
  private focusYT = 1.9
  private focusTimer = 0
  private dragX: number | null = null
  private readonly reduceMotion: boolean

  private readonly host: HTMLElement

  constructor(host: HTMLElement) {
    this.host = host
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
    host.appendChild(this.renderer.domElement)
    this.reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    this.buildWorld()
    this.buildPlatform()
    this.buildRobot()
    this.buildEffects()
    this.bindDrag()
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize())
    this.resizeObserver?.observe(host)
    this.resize()
    this.camR = this.baseRadius()
    this.reset()
    this.renderer.setAnimationLoop((now: number) => this.frame(now))
  }

  // ------------------------------------------------------------ game API

  /** Follow the game: restore new modules, celebrate a win, collapse on a loss. */
  sync(solved: number, mode: SceneMode) {
    if (mode === 'intro' && this.mode !== 'intro') this.reset()
    for (let i = this.solved; i < solved; i++) this.restore(i)
    this.solved = Math.max(this.solved, solved)
    if (mode === 'won' && this.mode !== 'won') this.win()
    if (mode === 'failed' && this.mode !== 'failed') this.fail()
    this.mode = mode
  }

  /** A wrong answer: every virus fires at once. */
  attack() {
    for (const v of this.viruses) v.cool = this.rnd(0, 0.25)
    this.shake = 0.4
    this.alarmBoost = 1.5
  }

  reset() {
    this.mode = 'intro'
    this.solved = 0
    this.winT = 0
    this.shield.visible = false
    for (const p of this.parts) Object.assign(p, { t: 0, target: 0, snapped: true, flash: 0 })
    for (const v of this.viruses.splice(0)) this.scene.remove(v.m)
    for (let i = 0; i < 10; i++) this.spawnVirus()
    for (const a of this.armPivots) a.rotation.z = 0
    this.camRT = this.baseRadius()
    this.focusYT = 1.9
    this.focusTimer = 0
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.resizeObserver?.disconnect()
    for (const t of this.timers) clearTimeout(t)
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments) o.geometry.dispose()
    })
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private restore(i: number) {
    const p = this.parts[i]
    p.target = 1
    p.snapped = false
    this.focusYT = p.home.p.y
    this.camRT = this.baseRadius() * 0.7
    this.focusTimer = 2.4
    this.killViruses(2, 900)
  }

  private win() {
    this.winT = 0
    this.shield.visible = true
    this.shield.scale.setScalar(0.01)
    this.killViruses(this.viruses.length, 1300)
    this.camRT = this.baseRadius() * 0.85
    this.focusYT = 2
  }

  private fail() {
    for (const p of this.parts) p.target = 0
    for (let i = 0; i < 6; i++) this.spawnVirus()
    this.shake = 0.6
  }

  // ------------------------------------------------------------ building

  private rnd(a: number, b: number) {
    return a + this.rand() * (b - a)
  }

  private buildWorld() {
    const sky = document.createElement('canvas')
    sky.width = 2
    sky.height = 256
    const c = sky.getContext('2d')
    if (c) {
      const gr = c.createLinearGradient(0, 0, 0, 256)
      ;[
        [0, '#05060f'],
        [0.5, '#1d1230'],
        [0.8, '#4a2030'],
        [1, '#8a3f2a'],
      ].forEach(([at, color]) => gr.addColorStop(at as number, color as string))
      c.fillStyle = gr
      c.fillRect(0, 0, 2, 256)
      const tex = new THREE.CanvasTexture(sky)
      tex.colorSpace = THREE.SRGBColorSpace
      this.scene.background = tex
    }
    this.scene.fog = new THREE.Fog(0x2a1530, 28, 140)

    this.scene.add(new THREE.HemisphereLight(0x8890c8, 0x3a2418, 0.6))
    const moon = new THREE.DirectionalLight(0xb8c4ff, 1.4)
    moon.position.set(-8, 14, -6)
    moon.castShadow = true
    moon.shadow.mapSize.set(1024, 1024)
    Object.assign(moon.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 40 })
    this.scene.add(moon)
    const key = new THREE.DirectionalLight(0xffe2c0, 1.5)
    key.position.set(6, 7, 10)
    const rim = new THREE.DirectionalLight(0x66e0ff, 1.3)
    rim.position.set(-2, 6, -10)
    this.alarm.position.set(0, 6, 0)
    this.heal.position.set(0, 3, 2)
    this.scene.add(key, rim, this.alarm, this.heal)

    const ground = new THREE.PlaneGeometry(320, 320, 150, 150)
    ground.rotateX(-Math.PI / 2)
    const gp = ground.attributes.position
    for (let i = 0; i < gp.count; i++) gp.setY(i, duneHeight(gp.getX(i), gp.getZ(i)))
    ground.computeVertexNormals()
    const dunes = new THREE.Mesh(ground, new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 1, flatShading: true }))
    dunes.receiveShadow = true
    this.scene.add(dunes)

    const rock = new THREE.MeshStandardMaterial({ color: 0x5a3a2a, roughness: 1, flatShading: true })
    for (let i = 0; i < 40; i++) {
      const a = this.rnd(0, Math.PI * 2)
      const r = this.rnd(9, 45)
      const s = this.rnd(0.3, 1.6)
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r]
      const m = mesh(this.scene, new THREE.DodecahedronGeometry(s, 0), rock, x, duneHeight(x, z) + s * 0.3, z)
      m.rotation.set(this.rnd(0, 3), this.rnd(0, 3), 0)
      m.scale.y = 0.6
    }
    const stars: number[] = []
    for (let i = 0; i < 900; i++) {
      const th = this.rnd(0, Math.PI * 2)
      const ph = this.rnd(0.05, 1.4)
      stars.push(200 * Math.cos(th) * Math.cos(ph), 200 * Math.sin(ph), 200 * Math.sin(th) * Math.cos(ph))
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3))
    this.scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.3, sizeAttenuation: false, fog: false })))
    const moonBall = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.8), fog: false }))
    moonBall.position.set(-70, 60, -110)
    this.scene.add(moonBall)
  }

  private buildPlatform() {
    const plat = new THREE.Mesh(cyl(4.3, 4.7, 0.4, 64), new THREE.MeshStandardMaterial({ color: 0x1c1a22, metalness: 0.75, roughness: 0.35 }))
    plat.position.y = -0.2
    plat.receiveShadow = true
    this.scene.add(plat)
    const grid = new THREE.PolarGridHelper(4.1, 16, 6, 64, 0x4a3a50, 0x2e2636)
    grid.position.y = 0.005
    this.scene.add(grid)
    const edge = new THREE.Mesh(new THREE.TorusGeometry(4.32, 0.055, 8, 128), this.edgeM)
    edge.rotation.x = -Math.PI / 2
    edge.position.y = 0.01
    this.scan = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.02, 8, 96), this.scanM)
    this.scan.rotation.x = -Math.PI / 2
    this.scene.add(edge, this.scan)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const lamp = new THREE.Mesh(box(0.18, 0.06, 0.18), glow(0xff4d3a))
      lamp.position.set(Math.cos(a) * 3.95, 0.03, Math.sin(a) * 3.95)
      this.scene.add(lamp)
      this.lamps.push(lamp)
    }
  }

  private buildRobot() {
    const builds: { home: Vec; broken: Vec; rot: Vec; build: (g: THREE.Group, m: Mats) => void }[] = [
      {
        home: [0, 1, 0], // LOCOMOTION
        broken: [-2.4, 0.42, 1],
        rot: [0, 0.5, Math.PI / 2],
        build: (g, m) => {
          mesh(g, box(1.1, 0.35, 0.6), m.dark, 0, 0.85, 0)
          for (const x of [-0.32, 0.32]) {
            mesh(g, box(0.38, 0.8, 0.45), m.metal, x, 0.35, 0)
            mesh(g, sph(0.2), m.dark, x, -0.1, 0)
            mesh(g, box(0.36, 0.7, 0.42), m.metal, x, -0.5, 0)
            mesh(g, box(0.08, 0.5, 0.44), m.acc, x + (x > 0 ? 0.19 : -0.19), -0.5, 0)
            mesh(g, box(0.5, 0.18, 0.78), m.dark, x, -0.91, 0.08)
          }
        },
      },
      {
        home: [0, 2.55, 0], // BLINDAGE
        broken: [2.3, 0.45, 0.7],
        rot: [-Math.PI / 2, 0, 0.4],
        build: (g, m) => {
          mesh(g, box(1.5, 1.1, 0.85), m.metal, 0, 0, 0)
          mesh(g, box(1.52, 0.16, 0.87), m.acc, 0, 0.25, 0)
          mesh(g, box(0.9, 0.8, 0.3), m.dark, 0, 0, -0.55)
          mesh(g, box(0.9, 0.35, 0.6), m.dark, 0, -0.7, 0)
          for (const x of [-0.76, 0.76]) mesh(g, box(0.08, 0.5, 0.6), m.dark, x, -0.05, 0)
          mesh(g, new THREE.TorusGeometry(0.3, 0.06, 10, 32), m.dark, 0, 0.02, 0.43)
        },
      },
      {
        home: [0, 2.5, 0], // BRAS
        broken: [-0.9, 0.22, -2.5],
        rot: [Math.PI / 2, 0, 0.3],
        build: (g, m) => {
          for (const side of [-1, 1]) {
            const pivot = new THREE.Group()
            pivot.position.set(side * 0.98, 0.5, 0)
            pivot.userData.side = side
            g.add(pivot)
            this.armPivots.push(pivot)
            mesh(pivot, sph(0.27), m.acc, 0, 0, 0)
            mesh(pivot, box(0.3, 0.75, 0.32), m.metal, 0, -0.45, 0)
            mesh(pivot, sph(0.18), m.dark, 0, -0.88, 0)
            mesh(pivot, box(0.32, 0.65, 0.34), m.metal, 0, -1.22, 0)
            mesh(pivot, box(0.36, 0.25, 0.3), m.dark, 0, -1.65, 0.02)
          }
        },
      },
      {
        home: [0, 3.55, 0], // CAPTEURS
        broken: [1.6, 0.4, -2],
        rot: [0.3, 2, 1.2],
        build: (g, m) => {
          mesh(g, cyl(0.15, 0.18, 0.3), m.dark, 0, -0.38, 0)
          mesh(g, box(0.85, 0.6, 0.72), m.metal, 0, 0, 0)
          mesh(g, box(0.7, 0.2, 0.05), this.visorM, 0, 0.03, 0.37)
          mesh(g, cyl(0.03, 0.03, 0.5), m.dark, 0.28, 0.5, 0)
          mesh(g, sph(0.08), this.bulbM, 0.28, 0.77, 0)
          for (const x of [-0.46, 0.46]) mesh(g, cyl(0.16, 0.16, 0.08), m.acc, x, 0, 0).rotation.z = Math.PI / 2
        },
      },
      {
        home: [0, 2.57, 0.46], // NOYAU
        broken: [0.4, 0.18, 2.6],
        rot: [-Math.PI / 2, 0, 0],
        build: (g, m) => {
          mesh(g, cyl(0.24, 0.24, 0.12, 24), this.coreM, 0, 0, 0).rotation.x = Math.PI / 2
          mesh(g, new THREE.TorusGeometry(0.3, 0.045, 10, 32), m.acc, 0, 0, 0.02)
        },
      },
    ]
    for (const b of builds) {
      const m: Mats = {
        metal: new THREE.MeshStandardMaterial({ color: 0xdcd6c8, metalness: 0.55, roughness: 0.35 }),
        dark: new THREE.MeshStandardMaterial({ color: 0x2a2622, metalness: 0.45, roughness: 0.55 }),
        acc: new THREE.MeshStandardMaterial({ color: 0xe0702f, metalness: 0.25, roughness: 0.5 }),
      }
      const g = new THREE.Group()
      b.build(g, m)
      this.scene.add(g)
      // hologram showing where the part must go back
      const gm = new THREE.LineBasicMaterial({ color: new THREE.Color(0.5, 1.6, 2), transparent: true, opacity: 0.2, toneMapped: false })
      const ghost = g.clone(true)
      ghost.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry), gm))
          o.material = new THREE.MeshBasicMaterial({ visible: false })
          o.castShadow = false
        }
      })
      ghost.position.set(...b.home)
      this.scene.add(ghost)
      const broken = { p: new THREE.Vector3(...b.broken), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...b.rot)) }
      g.position.copy(broken.p)
      g.quaternion.copy(broken.q)
      this.parts.push({
        g,
        ghost,
        gm,
        mats: [m.metal, m.dark, m.acc],
        t: 0,
        target: 0,
        snapped: true,
        flash: 0,
        hit: 0,
        home: { p: new THREE.Vector3(...b.home), q: new THREE.Quaternion() },
        broken,
      })
    }
  }

  private buildEffects() {
    const P = this.particles
    for (let i = 0; i < MAX_PARTICLES; i++) P.pos[i * 3 + 1] = -999
    P.geo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3))
    P.geo.setAttribute('color', new THREE.BufferAttribute(P.col, 3))
    this.scene.add(new THREE.Points(P.geo, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, toneMapped: false, ...additive })))
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.04, 8, 64), glow(0x5fe0ff, { ...additive, opacity: 0 }))
      m.rotation.x = -Math.PI / 2
      this.scene.add(m)
      this.rings.push({ m, t: 1 })
    }
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(cyl(0.035, 0.035, 1, 6), glow(new THREE.Color(3, 0.4, 0.2), additive))
      m.visible = false
      this.scene.add(m)
      this.beams.push({ m, t: 1 })
    }
    this.shield = new THREE.Mesh(new THREE.IcosahedronGeometry(3.7, 2), glow(new THREE.Color(0.4, 2, 1.4), { ...additive, wireframe: true, opacity: 0.35 }))
    this.shield.position.y = 1.9
    this.shield.visible = false
    this.scene.add(this.shield)
  }

  private bindDrag() {
    const c = this.renderer.domElement
    c.style.cursor = 'grab'
    c.style.touchAction = 'none'
    c.addEventListener('pointerdown', (e) => {
      this.dragX = e.clientX
      c.style.cursor = 'grabbing'
    })
    c.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return
      this.yawOff -= (e.clientX - this.dragX) * 0.008
      this.dragX = e.clientX
    })
    const up = () => {
      this.dragX = null
      c.style.cursor = 'grab'
    }
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
  }

  // ------------------------------------------------------------ effects

  private emit(at: THREE.Vector3, color: Vec, n: number, speed = 3) {
    const P = this.particles
    for (let k = 0; k < n; k++) {
      const i = (P.next = (P.next + 1) % MAX_PARTICLES)
      P.pos.set([at.x, at.y, at.z], i * 3)
      const a = this.rnd(0, Math.PI * 2)
      const b = this.rnd(-1, 1)
      const s = this.rnd(0.3, 1) * speed
      const r = Math.sqrt(1 - b * b)
      P.vel.set([Math.cos(a) * r * s, Math.abs(b) * s + this.rnd(0, 1.5), Math.sin(a) * r * s], i * 3)
      P.life[i] = this.rnd(0.5, 1.1)
      P.base.set(color, i * 3)
    }
  }

  private ring(at: THREE.Vector3, color: Vec) {
    const r = this.rings.find((x) => x.t >= 1) ?? this.rings[0]
    r.t = 0
    r.m.position.copy(at)
    r.m.material.color.setRGB(...color)
  }

  private spawnVirus() {
    const m = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 2.6 }),
    )
    m.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), glow(new THREE.Color(2, 0.4, 0.2), { wireframe: true, transparent: true, opacity: 0.6 })))
    this.scene.add(m)
    const dir = this.rand() < 0.5 ? -1 : 1
    this.viruses.push({ m, a: this.rnd(0, Math.PI * 2), r: this.rnd(3.2, 5.4), h: this.rnd(1.2, 4.8), s: this.rnd(0.25, 0.6) * dir, cool: this.rnd(0.5, 3) })
  }

  private killViruses(n: number, delay: number) {
    for (let k = 0; k < n; k++) {
      const t = setTimeout(
        () => {
          this.timers.delete(t)
          const [v] = this.viruses.splice(Math.floor(this.rand() * this.viruses.length), 1)
          if (!v) return
          this.emit(v.m.position, RED, 40, 5)
          this.emit(v.m.position, ORANGE, 25, 3)
          this.ring(v.m.position, [2, 0.4, 0.2])
          this.scene.remove(v.m)
        },
        delay + k * 260,
      )
      this.timers.add(t)
    }
  }

  private fire(v: Virus) {
    const p = this.parts[Math.floor(this.rand() * this.parts.length)]
    const beam = this.beams.find((b) => b.t >= 1)
    if (!beam) return
    const target = p.g.position.clone().add(new THREE.Vector3(this.rnd(-0.3, 0.3), this.rnd(-0.3, 0.3), this.rnd(-0.3, 0.3)))
    const dir = target.clone().sub(v.m.position)
    const len = dir.length()
    beam.m.position.copy(v.m.position).addScaledVector(dir, 0.5)
    beam.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
    beam.m.scale.set(1, len, 1)
    beam.m.visible = true
    beam.t = 0
    if (p.t >= 1) {
      this.emit(target, CYAN, 10, 2) // restored module: the shot is blocked
      this.ring(target, [0.4, 1.6, 2.2])
    } else {
      this.emit(target, RED, 14, 2.5)
      p.hit = 0.3
      this.shake = Math.max(this.shake, 0.05)
    }
  }

  private snap(p: Part) {
    p.flash = 1
    this.emit(p.home.p, CYAN, 70, 4.5)
    this.emit(p.home.p, GREEN, 30, 2)
    this.ring(p.home.p, [0.4, 1.8, 2.4])
    this.shake = Math.max(this.shake, 0.12)
    this.heal.intensity = 30
  }

  // ------------------------------------------------------------ loop

  private baseRadius() {
    return 15.5 * Math.max(1, 1 / this.camera.aspect) ** 0.8
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (this.focusTimer <= 0) this.camRT = this.baseRadius()
  }

  frame(now: number) {
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0.016)
    this.last = now
    if (document.hidden) return
    this.time += dt
    const time = this.time
    const won = this.mode === 'won'
    const failed = this.mode === 'failed'
    const attacking = !won && this.mode !== 'abandoned'
    this.level += ((failed ? 0 : this.solved) - this.level) * Math.min(1, dt * 1.5)
    const A = accent(this.level)
    const danger = failed ? 1 : won ? 0 : 1 - this.level / 5

    this.edgeM.color.copy(A).multiplyScalar(2.2)
    this.scanM.color.copy(A).multiplyScalar(1.8)
    this.lamps.forEach((l, i) => l.material.color.copy(A).multiplyScalar(Math.sin(time * 4 - i * 0.6) > 0 ? 2.4 : 0.4))
    this.alarm.intensity = danger * (14 + Math.sin(time * 7) * 12) * (1 + this.alarmBoost)
    this.alarmBoost *= 0.2 ** dt
    this.heal.intensity *= 0.15 ** dt
    if (won) this.heal.intensity = Math.max(this.heal.intensity, 12 + Math.sin(time * 3) * 4)
    this.scan.position.y = 1.95 + Math.sin(time * 1.3) * 1.95
    this.scan.scale.setScalar(1 + 0.12 * Math.sin(time * 3.1))

    this.animateParts(dt, danger)
    this.animateViruses(dt, attacking)
    for (const b of this.beams) {
      if (b.t >= 1) continue
      b.t += dt / 0.14
      b.m.material.opacity = 1 - b.t
      if (b.t >= 1) b.m.visible = false
    }
    for (const r of this.rings) {
      if (r.t >= 1) continue
      r.t = Math.min(1, r.t + dt / 0.6)
      r.m.scale.setScalar(0.3 + r.t * 2.6)
      r.m.material.opacity = (1 - r.t) * 0.9
    }
    if (won) {
      this.winT += dt
      this.shield.scale.setScalar(Math.max(0.01, overshoot(Math.min(1, this.winT / 1.3))))
      this.shield.rotation.y += dt * 0.35
      this.shield.material.opacity = 0.25 + 0.12 * Math.sin(time * 3)
      if (this.rand() < dt * 6) this.emit(new THREE.Vector3(this.rnd(-1, 1), this.rnd(0.2, 4), this.rnd(-1, 1)), GREEN, 3, 1.2)
    }
    this.animateParticles(dt)
    this.moveCamera(dt, won)
    this.renderer.render(this.scene, this.camera)
  }

  private animateParts(dt: number, danger: number) {
    const red = new THREE.Color(1, 0.12, 0.06)
    const cyan = new THREE.Color(0.3, 0.9, 1)
    const won = this.mode === 'won'
    this.parts.forEach((p, i) => {
      if (p.t < p.target) {
        p.t = Math.min(1, p.t + dt / 1.5)
        if (p.t >= 1 && !p.snapped) {
          p.snapped = true
          this.snap(p)
        }
      } else if (p.t > p.target) {
        p.t = Math.max(0, p.t - dt / (this.mode === 'failed' ? 0.9 : 1.2))
      }
      const e = ease(p.t)
      p.g.position.lerpVectors(p.broken.p, p.home.p, e)
      p.g.position.y += Math.sin(Math.PI * e) * (p.target ? 1.8 : 0.9)
      p.g.quaternion.slerpQuaternions(p.broken.q, p.home.q, e)
      if (p.t > 0 && p.t < 1) p.g.rotateY(Math.sin(Math.PI * e) * 1.2)
      if (i === 3 && won) p.g.rotateY(Math.sin(this.time * 3) * 0.35)
      p.hit = Math.max(0, p.hit - dt)
      if (p.t < 1) {
        if (p.t === 0) {
          p.g.position.x += this.rnd(-0.012, 0.012) * (1 + danger * 2)
          p.g.position.z += this.rnd(-0.012, 0.012)
        }
        const flicker = (this.rand() < 0.08 ? 0.9 : 0.12 + 0.12 * Math.sin(this.time * 18 + i)) + p.hit * 3
        for (const m of p.mats) {
          m.emissive.copy(red)
          m.emissiveIntensity = flicker
        }
        if (this.rand() < dt * 2.5) this.emit(p.g.position, this.rand() < 0.5 ? RED : ORANGE, 5, 1.6)
      } else {
        p.flash = Math.max(0, p.flash - dt * 1.2)
        for (const m of p.mats) {
          m.emissive.copy(cyan)
          m.emissiveIntensity = p.flash * 1.4
        }
      }
      p.ghost.visible = p.t < 1 && this.mode !== 'failed'
      p.gm.opacity = i === this.solved && !won ? 0.45 + 0.35 * Math.sin(this.time * 5) : 0.12
    })
    const blink = Math.sin(this.time * (won ? 3 : 10)) > 0
    const headOk = this.parts[3].t >= 1
    this.visorM.emissive.set(won ? 0x5dffa0 : headOk ? 0x5fe0ff : 0xff2a1a)
    this.visorM.emissiveIntensity = headOk ? 2.6 : blink ? 3.2 : 0.5
    this.coreM.emissiveIntensity = this.parts[4].t >= 1 ? 3 + Math.sin(this.time * 4) : 0
    this.bulbM.emissive.set(won ? 0x5dffa0 : 0xff2a1a)
    this.bulbM.emissiveIntensity = blink ? 3.5 : 0.4
    for (const a of this.armPivots) {
      const up = won ? (a.userData.side as number) * (2.5 + Math.sin(this.time * 6) * 0.25) : 0
      a.rotation.z += (up - a.rotation.z) * Math.min(1, dt * 4)
    }
  }

  private animateViruses(dt: number, attacking: boolean) {
    const failed = this.mode === 'failed'
    for (const v of this.viruses) {
      v.a += v.s * dt * (failed ? 2 : 1)
      v.m.position.set(Math.cos(v.a) * v.r, v.h + Math.sin(this.time * 2 + v.a * 3) * 0.3, Math.sin(v.a) * v.r)
      v.m.rotation.x += dt * 2
      v.m.rotation.y += dt * 3
      if (!attacking) continue
      v.cool -= dt
      if (v.cool <= 0) {
        this.fire(v)
        v.cool = (this.rnd(1.4, 3.6) * (1 + this.solved * 0.35)) / (failed ? 3 : 1)
      }
    }
  }

  private animateParticles(dt: number) {
    const { pos, vel, col, base, life, geo } = this.particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (life[i] <= 0) continue
      life[i] -= dt
      if (life[i] <= 0) {
        pos[i * 3 + 1] = -999
        continue
      }
      vel[i * 3 + 1] -= 5 * dt
      for (let k = 0; k < 3; k++) pos[i * 3 + k] += vel[i * 3 + k] * dt
      if (pos[i * 3 + 1] < 0) {
        pos[i * 3 + 1] = 0
        vel[i * 3 + 1] *= -0.3
      }
      const f = Math.min(1, life[i] * 1.5)
      for (let k = 0; k < 3; k++) col[i * 3 + k] = base[i * 3 + k] * f
    }
    geo.attributes.position.needsUpdate = true
    geo.attributes.color.needsUpdate = true
  }

  private moveCamera(dt: number, won: boolean) {
    if (this.focusTimer > 0) {
      this.focusTimer -= dt
      if (this.focusTimer <= 0) {
        this.camRT = this.baseRadius()
        this.focusYT = 1.9
      }
    }
    this.camR += (this.camRT - this.camR) * Math.min(1, dt * 1.8)
    this.focusY += (this.focusYT - this.focusY) * Math.min(1, dt * 1.8)
    if (!this.reduceMotion) this.yaw += dt * (won ? 0.35 : 0.1)
    const yaw = this.yaw + this.yawOff
    this.shake *= 0.02 ** dt
    const s = this.reduceMotion ? 0 : this.shake
    this.camera.position.set(
      Math.sin(yaw) * this.camR + this.rnd(-s, s),
      this.focusY + 2.1 + this.camR * 0.12 + this.rnd(-s, s),
      Math.cos(yaw) * this.camR,
    )
    this.camera.lookAt(0, this.focusY, 0)
  }
}
