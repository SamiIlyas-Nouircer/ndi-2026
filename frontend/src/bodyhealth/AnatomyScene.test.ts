import { BoxGeometry, Group, Mesh } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => ({
  loop: null as null | (() => void),
  load: null as null | { url: string; done: (g: { scene: unknown }) => void; progress: (e: object) => void; fail: (e: unknown) => void },
  rendered: 0,
  resize: null as null | (() => void),
  start: null as null | (() => void),
}))

vi.mock('open-anatomy-3d/models/anatomy-male.glb?url', () => ({ default: '/male.glb' }))
vi.mock('open-anatomy-3d/models/anatomy-female.glb?url', () => ({ default: '/female.glb' }))
vi.mock('three/examples/jsm/libs/meshopt_decoder.module.js', () => ({ MeshoptDecoder: {} }))
vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { Vector3 } = await import('three')
  return {
    OrbitControls: class {
      target = new Vector3()
      update = vi.fn()
      dispose = vi.fn()
      removeEventListener = vi.fn()
      addEventListener(type: string, fn: () => void) {
        if (type === 'start') fake.start = fn
      }
    },
  }
})
vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    setMeshoptDecoder() {
      return this
    }
    load(url: string, done: never, progress: never, fail: never) {
      fake.load = { url, done, progress, fail }
    }
  },
}))
vi.mock('three', async (real) => ({
  ...(await real<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = document.createElement('canvas')
    setPixelRatio = vi.fn()
    setSize = vi.fn()
    dispose = vi.fn()
    setAnimationLoop(fn: null | (() => void)) {
      fake.loop = fn
    }
    render(scene: { updateMatrixWorld(): void }, camera: { updateMatrixWorld(): void; matrixWorld: import('three').Matrix4; matrixWorldInverse: import('three').Matrix4 }) {
      scene.updateMatrixWorld()
      camera.updateMatrixWorld()
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
      fake.rendered++
    }
  },
}))

const { AnatomyScene } = await import('./AnatomyScene')
const { DEFAULT_LAYERS, highlightsFor } = await import('./anatomy')

function model() {
  const root = new Group()
  const organs = new Group()
  organs.name = 'organs'
  const heart = new Group()
  heart.name = 'heart'
  const mesh = new Mesh(new BoxGeometry(2, 3, 2))
  mesh.position.set(0, 0.89, 0)
  heart.add(mesh)
  organs.add(heart)
  root.add(organs)
  return root
}

function setup() {
  const host = document.createElement('div')
  Object.defineProperties(host, { clientWidth: { value: 400, configurable: true }, clientHeight: { value: 800, configurable: true } })
  document.body.append(host)
  const events = { onProgress: vi.fn(), onReady: vi.fn(), onError: vi.fn(), onHover: vi.fn(), onSelect: vi.fn(), onCallouts: vi.fn() }
  const scene = new AnatomyScene(host, events)
  const canvas = host.querySelector('canvas')!
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800 }) as DOMRect
  return { host, events, scene, canvas }
}

const move = (canvas: HTMLCanvasElement, init: PointerEventInit = {}) =>
  canvas.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 200, clientY: 400, buttons: 0, ...init }))

describe('AnatomyScene', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          fake.resize = cb
        }
        observe() {}
        disconnect() {}
      },
    )
    fake.rendered = 0
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('renders into the host, loads male/female models, projects callouts and applies layers', () => {
    const { host, events, scene } = setup()
    expect(host.firstChild).toBeInstanceOf(HTMLCanvasElement)
    expect(fake.load!.url).toBe('/male.glb')
    scene.update(DEFAULT_LAYERS, highlightsFor({ coeur: 'critical' }))

    fake.load!.progress({ loaded: 50, total: 200 })
    fake.load!.progress({ loaded: 50, total: 0 })
    expect(events.onProgress).toHaveBeenCalledTimes(1)
    expect(events.onProgress).toHaveBeenCalledWith(25)

    const root = model()
    fake.load!.done({ scene: root })
    expect(events.onReady).toHaveBeenCalled()
    expect(root.getObjectByName('heart')!.children[0].userData.anatomyKey).toBe('heart')

    fake.loop!()
    expect(fake.rendered).toBe(1)
    expect(events.onCallouts).toHaveBeenCalled()
    scene.update({ ...DEFAULT_LAYERS, organs: false }, highlightsFor({}))
    expect(root.getObjectByName('organs')!.visible).toBe(false)

    scene.setSex('female')
    expect(fake.load!.url).toBe('/female.glb')
    fake.load!.done({ scene: model() })

    scene.dispose()
    expect(fake.loop).toBeNull()
    expect(host.querySelector('canvas')).toBeNull()
  })

  it('frames the whole body for the canvas shape until the user moves the view', () => {
    const { host, scene } = setup()
    const camera = () => (scene as unknown as { camera: import('three').PerspectiveCamera }).camera
    expect(camera().aspect).toBe(0.5)
    expect(camera().position.z).toBeCloseTo(3.88)
    Object.defineProperties(host, { clientWidth: { value: 1600, configurable: true } })
    fake.resize!()
    expect(camera().position.z).toBeCloseTo(3.66)

    fake.start!()
    Object.defineProperties(host, { clientWidth: { value: 400, configurable: true } })
    fake.resize!()
    expect(camera().position.z).toBeCloseTo(3.66)
    scene.resetView()
    expect(camera().position.z).toBeCloseTo(3.88)

    Object.defineProperties(host, { clientWidth: { value: 0, configurable: true } })
    fake.resize!()
    expect(camera().aspect).toBe(0.5)
  })

  it('reports loading errors', () => {
    const { events } = setup()
    fake.load!.fail(new Error('404'))
    fake.load!.fail('offline')
    expect(events.onError.mock.calls).toEqual([['404'], ['offline']])
  })

  it('supports hover throttling and click-to-inspect while ignoring drags', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
    const { events, canvas } = setup()
    move(canvas)
    fake.load!.done({ scene: model() })
    fake.loop!()
    move(canvas, { buttons: 1 })
    expect(events.onHover).not.toHaveBeenCalled()

    move(canvas)
    expect(events.onHover.mock.calls).toEqual([['Cœur']])
    now.mockReturnValue(1020)
    move(canvas, { clientX: 0, clientY: 0 })
    expect(events.onHover).toHaveBeenCalledTimes(1)
    now.mockReturnValue(1200)
    move(canvas)
    expect(events.onHover).toHaveBeenCalledTimes(1)

    // Short click selects heart
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: 200, clientY: 400 }))
    canvas.dispatchEvent(Object.assign(new Event('pointerup'), { clientX: 202, clientY: 401 }))
    expect(events.onSelect).toHaveBeenCalledWith('heart')

    // Drag does not trigger click selection
    events.onSelect.mockClear()
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), { clientX: 200, clientY: 400 }))
    canvas.dispatchEvent(Object.assign(new Event('pointerup'), { clientX: 240, clientY: 400 }))
    expect(events.onSelect).not.toHaveBeenCalled()

    canvas.dispatchEvent(new Event('pointerleave'))
    canvas.dispatchEvent(new Event('pointerleave'))
    expect(events.onHover.mock.lastCall).toEqual([null])
    now.mockRestore()
  })
})
