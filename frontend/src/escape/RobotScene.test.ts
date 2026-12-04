import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// No WebGL in jsdom: the renderer is a fake, the scene, robot and effects are real three.js.
const fake = vi.hoisted(() => ({ loop: null as null | ((now: number) => void), rendered: 0, disposed: 0 }))

vi.mock('three', async (real) => ({
  ...(await real<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = document.createElement('canvas')
    shadowMap = { enabled: false }
    toneMapping = 0
    toneMappingExposure = 1
    setPixelRatio = vi.fn()
    setSize = vi.fn()
    dispose() {
      fake.disposed++
    }
    setAnimationLoop(fn: null | ((now: number) => void)) {
      fake.loop = fn
    }
    render(scene: { updateMatrixWorld(): void }) {
      scene.updateMatrixWorld()
      fake.rendered++
    }
  },
}))

const { RobotScene, accent, duneHeight } = await import('./RobotScene')

let now = 0
function play(seconds: number) {
  for (let t = 0; t < seconds; t += 0.05) fake.loop?.((now += 50))
}

function host() {
  const el = document.createElement('div')
  Object.defineProperty(el, 'clientWidth', { value: 800 })
  Object.defineProperty(el, 'clientHeight', { value: 600 })
  document.body.appendChild(el)
  return el
}

describe('RobotScene', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fake.rendered = 0
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
      fillStyle: '',
    } as unknown as CanvasRenderingContext2D)
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  it('renders the attacked robot, rebuilds it module by module and celebrates', () => {
    const el = host()
    const scene = new RobotScene(el)
    expect(el.querySelector('canvas')).toBeTruthy()
    scene.sync(0, 'play')
    play(4) // viruses fire at the broken modules
    scene.attack()
    play(1)
    scene.sync(2, 'play') // two modules fly home and snap
    play(3)
    vi.advanceTimersByTime(2000) // their viruses explode
    scene.sync(5, 'won')
    play(3)
    vi.advanceTimersByTime(5000)
    play(1)
    expect(fake.rendered).toBeGreaterThan(200)
    scene.dispose()
    expect(fake.loop).toBeNull()
    expect(el.querySelector('canvas')).toBeNull()
  })

  it('collapses when the game is lost, then resets for a new game', () => {
    const scene = new RobotScene(host())
    scene.sync(3, 'play')
    play(3)
    scene.sync(3, 'failed')
    play(3)
    const before = fake.rendered
    scene.sync(0, 'intro')
    expect(() => play(1)).not.toThrow()
    expect(fake.rendered).toBeGreaterThan(before)
    scene.dispose()
    expect(fake.loop).toBeNull()
  })

  it('turns with a drag and skips frames while the tab is hidden', () => {
    const scene = new RobotScene(host())
    const canvas = scene.renderer.domElement
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 10 }))
    canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 100 }))
    canvas.dispatchEvent(new MouseEvent('pointermove', { clientX: 140 }))
    expect(canvas.style.cursor).toBe('grabbing')
    canvas.dispatchEvent(new MouseEvent('pointerup'))
    expect(canvas.style.cursor).toBe('grab')
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    const before = fake.rendered
    play(1)
    expect(fake.rendered).toBe(before)
    hidden.mockRestore()
    scene.resize()
    scene.dispose()
  })

  it('ignores a host that has no size yet', () => {
    const scene = new RobotScene(document.createElement('div'))
    play(0.2)
    expect(scene.renderer.setSize).not.toHaveBeenCalled()
    scene.dispose()
  })

  it('shapes the desert and the alarm colours', () => {
    expect(duneHeight(0, 0)).toBeCloseTo(-0.25)
    expect(Math.abs(duneHeight(60, 40))).toBeGreaterThan(0)
    expect(accent(0).r).toBeCloseTo(1)
    expect(accent(5).g).toBeCloseTo(1)
    expect(accent(2.5).g).toBeGreaterThan(accent(2).g)
  })
})
