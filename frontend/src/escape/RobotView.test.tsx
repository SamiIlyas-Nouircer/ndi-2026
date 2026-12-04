import { act, cleanup, render } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({ webgl: true, crash: false, scenes: [] as { sync: ReturnType<typeof vi.fn>; attack: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] }))
vi.mock('../bodyhealth/anatomy', () => ({ hasWebGL: () => env.webgl }))
vi.mock('./RobotScene', () => ({
  RobotScene: class {
    sync = vi.fn()
    attack = vi.fn()
    dispose = vi.fn()
    constructor() {
      if (env.crash) throw new Error('no context')
      env.scenes.push(this)
    }
  },
}))
const { RobotView } = await import('./RobotView')

const flush = () => act(() => new Promise((r) => setTimeout(r, 0)))

describe('<RobotView />', () => {
  beforeEach(() => {
    Object.assign(env, { webgl: true, crash: false, scenes: [] })
  })
  afterEach(cleanup)

  it('drives the 3D scene with the game', async () => {
    const view = render(<RobotView solved={0} mode="intro" attacks={0} />)
    await flush()
    const [scene] = env.scenes
    expect(document.querySelector('.esc-3d')?.getAttribute('data-ready')).toBe('true')
    view.rerender(<RobotView solved={2} mode="play" attacks={1} />)
    expect(scene.sync).toHaveBeenLastCalledWith(2, 'play')
    expect(scene.attack).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(scene.dispose).toHaveBeenCalled()
  })

  it('falls back to the 2D robot without WebGL', () => {
    env.webgl = false
    render(<RobotView solved={3} mode="won" attacks={0} />)
    expect(document.querySelectorAll('.esc-2d .pt.broken')).toHaveLength(2)
    expect(document.querySelector('.esc-2d.won')).toBeTruthy()
  })

  it('falls back to 2D when the scene cannot start', async () => {
    env.crash = true
    render(<RobotView solved={0} mode="play" attacks={0} />)
    await flush()
    expect(document.querySelector('.esc-2d')).toBeTruthy()
  })
})
