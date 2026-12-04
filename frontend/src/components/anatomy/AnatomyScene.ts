/* WebGL scene manager for the borderless 3D hero viewer (plain three.js for Preact compatibility). */

import femaleModelUrl from 'open-anatomy-3d/models/anatomy-female.glb?url'
import maleModelUrl from 'open-anatomy-3d/models/anatomy-male.glb?url'
import type { AnatomySex } from 'open-anatomy-3d'
import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Timer,
  Vector2,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Highlight, Layers } from './anatomyCatalog'
import {
  type CalloutPin,
  type Model,
  applyFrame,
  applyLayers,
  pick,
  prepareModel,
  projectCallouts,
  structureLabel,
} from './AnatomyModel'

export type SceneEvents = {
  onProgress: (pct: number) => void
  onReady: () => void
  onError: (message: string) => void
  onHover: (label: string | null) => void
  onSelect?: (key: string | null) => void
  onCallouts?: (pins: CalloutPin[]) => void
}

const TARGET_Y = 0.89 // middle of the 1.78 m standing figure
const HALF_HEIGHT = 0.98
const HALF_WIDTH = 0.52
const HOVER_EVERY_MS = 80
const CLICK_THRESHOLD_PX = 6

export class AnatomyScene {
  private renderer: WebGLRenderer
  private camera = new PerspectiveCamera(30, 1, 0.05, 50)
  private scene = new Scene()
  private controls: OrbitControls
  private timer = new Timer()
  private resize: ResizeObserver
  private model: Model | null = null
  private sex: AnatomySex = 'male'
  private loadSeq = 0
  private layers: Layers | null = null
  private highlight: Highlight = { keys: new Map(), wholeBody: null, selectedKey: null }
  private hovered: string | null = null
  private lastPick = 0
  private moved = false
  private pointerStart: { x: number; y: number } | null = null
  private lastCalloutSig = ''
  private host: HTMLElement
  private events: SceneEvents

  constructor(host: HTMLElement, events: SceneEvents, sex: AnatomySex = 'male') {
    this.host = host
    this.events = events
    this.sex = sex
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    host.prepend(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.addEventListener('start', this.onStart)
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.08,
      minDistance: 0.6,
      maxDistance: 5.5,
      minPolarAngle: Math.PI * 0.12,
      maxPolarAngle: Math.PI * 0.88,
      rotateSpeed: 0.7,
      zoomSpeed: 0.8,
    })

    this.scene.add(new HemisphereLight('#ffffff', '#8fa5b9', 1.25))
    for (const [x, y, z, power] of [
      [2, 4, 3, 1.95],
      [-3, 2, -2, 0.85],
      [0, 1, -4, 0.65],
    ]) {
      const light = new DirectionalLight('#ffffff', power)
      light.position.set(x, y, z)
      this.scene.add(light)
    }

    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
    this.renderer.domElement.addEventListener('pointermove', this.onPointer)
    this.renderer.domElement.addEventListener('pointerdown', this.onDown)
    this.renderer.domElement.addEventListener('pointerup', this.onUp)
    this.renderer.domElement.addEventListener('pointerleave', this.onLeave)
    this.renderer.setAnimationLoop(this.frame)
    this.load(sex)
  }

  update(layers: Layers, highlight: Highlight) {
    this.layers = layers
    this.highlight = highlight
    this.lastCalloutSig = ''
    if (this.model) applyLayers(this.model, layers, highlight)
  }

  setSex(sex: AnatomySex) {
    if (sex === this.sex) return
    this.sex = sex
    if (this.model) {
      this.scene.remove(this.model.root)
      this.model = null
    }
    this.events.onProgress(0)
    this.load(sex)
  }

  resetView() {
    this.moved = false
    const tan = Math.tan(((this.camera.fov / 2) * Math.PI) / 180)
    const distance = Math.max(HALF_HEIGHT / tan, HALF_WIDTH / (tan * this.camera.aspect))
    this.camera.position.set(0, TARGET_Y + 0.04, distance)
    this.controls.target.set(0, TARGET_Y, 0)
  }

  dispose() {
    this.loadSeq++
    this.renderer.setAnimationLoop(null)
    this.resize.disconnect()
    this.controls.removeEventListener('start', this.onStart)
    this.controls.dispose()
    this.renderer.domElement.removeEventListener('pointermove', this.onPointer)
    this.renderer.domElement.removeEventListener('pointerdown', this.onDown)
    this.renderer.domElement.removeEventListener('pointerup', this.onUp)
    this.renderer.domElement.removeEventListener('pointerleave', this.onLeave)
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  private load(sex: AnatomySex) {
    const seq = ++this.loadSeq
    const url = sex === 'female' ? femaleModelUrl : maleModelUrl
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      url,
      (gltf) => {
        if (seq !== this.loadSeq) return
        this.model = prepareModel(gltf.scene, sex)
        this.scene.add(gltf.scene)
        if (this.layers) applyLayers(this.model, this.layers, this.highlight)
        this.lastCalloutSig = ''
        this.events.onReady()
      },
      (e) => e.total && seq === this.loadSeq && this.events.onProgress(Math.round((e.loaded / e.total) * 100)),
      (err) => seq === this.loadSeq && this.events.onError(err instanceof Error ? err.message : String(err)),
    )
  }

  private fit() {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!w || !h) return
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    if (!this.moved) this.resetView()
    this.lastCalloutSig = ''
  }

  private frame = (time?: number) => {
    this.timer.update(time)
    this.controls.update()
    if (this.model) {
      applyFrame(this.model, this.highlight, this.timer.getElapsed(), this.hovered)
    }
    this.renderer.render(this.scene, this.camera)
    if (this.model && this.events.onCallouts) {
      const pins = projectCallouts(
        this.model,
        this.camera,
        this.host.clientWidth,
        this.host.clientHeight,
        this.highlight,
      )
      const sig = pins.map((p) => `${p.key}:${p.tone}:${Math.round(p.x)},${Math.round(p.y)}`).join('|')
      if (sig !== this.lastCalloutSig) {
        this.lastCalloutSig = sig
        this.events.onCallouts(pins)
      }
    }
  }

  private raycastAt(clientX: number, clientY: number): string | null {
    if (!this.model) return null
    const rect = this.renderer.domElement.getBoundingClientRect()
    if (!rect.width || !rect.height) return null
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    const ray = new Raycaster()
    ray.setFromCamera(ndc, this.camera)
    return pick(ray.intersectObject(this.model.root, true))
  }

  private onPointer = (e: PointerEvent) => {
    const now = performance.now()
    if (!this.model || e.buttons || now - this.lastPick < HOVER_EVERY_MS) return
    this.lastPick = now
    this.setHovered(this.raycastAt(e.clientX, e.clientY))
  }

  private onDown = (e: PointerEvent) => {
    this.pointerStart = { x: e.clientX, y: e.clientY }
  }

  private onUp = (e: PointerEvent) => {
    if (!this.pointerStart || !this.events.onSelect) return
    const dist = Math.hypot(e.clientX - this.pointerStart.x, e.clientY - this.pointerStart.y)
    this.pointerStart = null
    if (dist <= CLICK_THRESHOLD_PX) {
      this.events.onSelect(this.raycastAt(e.clientX, e.clientY))
    }
  }

  private onLeave = () => this.setHovered(null)

  private onStart = () => {
    this.moved = true
  }

  private setHovered(key: string | null) {
    if (key === this.hovered) return
    this.hovered = key
    this.events.onHover(key && structureLabel(key))
  }
}
