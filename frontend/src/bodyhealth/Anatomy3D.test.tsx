import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneEvents } from '../components/anatomy/AnatomyScene'

const webgl = vi.hoisted(() => ({ on: true }))
type FakeScene = {
  host: HTMLElement
  events: SceneEvents
  update: ReturnType<typeof vi.fn>
  setSex: ReturnType<typeof vi.fn>
  resetView: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
}
const scenes = vi.hoisted(() => [] as FakeScene[])

vi.mock('../components/anatomy/anatomyCatalog', async (real) => ({
  ...(await real<typeof import('../components/anatomy/anatomyCatalog')>()),
  hasWebGL: () => webgl.on,
}))
vi.mock('../components/anatomy/AnatomyScene', () => ({
  AnatomyScene: class {
    update = vi.fn()
    setSex = vi.fn()
    resetView = vi.fn()
    dispose = vi.fn()
    host: HTMLElement
    events: SceneEvents
    constructor(host: HTMLElement, events: SceneEvents) {
      this.host = host
      this.events = events
      scenes.push(this)
    }
  },
}))

const { Anatomy3D } = await import('./Anatomy3D')

const flush = () => act(() => new Promise((r) => setTimeout(r, 0)))

describe('Anatomy3D', () => {
  beforeEach(() => {
    webgl.on = true
    scenes.length = 0
  })
  afterEach(cleanup)

  it('renders borderless 3D hero, 7 toggles, progress, callout pins and sex switcher', async () => {
    const onSelect = vi.fn()
    const onChangeSex = vi.fn()
    const { container } = render(
      <Anatomy3D zones={{ coeur: 'critical' }} risk="critical" selectedKey="knee_r" sex="male" onSelect={onSelect} onChangeSex={onChangeSex} />,
    )
    await flush()
    const [scene] = scenes
    expect(scene.host.className).toBe('bh-canvas')
    expect(container.querySelector('.oa3d-canvas > div:first-child')).toBe(scene.host)
    expect(screen.getByRole('status').textContent).toContain('0 %')
    expect(screen.getAllByRole('button', { pressed: true }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Articulations' })).toBeTruthy()

    act(() => scene.events.onProgress(42))
    expect(screen.getByRole('status').textContent).toContain('42 %')
    act(() => scene.events.onReady())
    expect(screen.queryByRole('status')).toBeNull()

    const [layers, highlight] = scene.update.mock.lastCall!
    expect(layers.muscles).toBe(false)
    expect(layers.joints).toBe(false)
    expect(Object.fromEntries(highlight.keys)).toEqual({ heart: 'critical' })
    expect(highlight.selectedKey).toBe('knee_r')
    expect(screen.getByText(/BodyParts3D/)).toBeTruthy()
    expect(screen.getByText('Cœur · Critique')).toBeTruthy()

    act(() => scene.events.onCallouts?.([{ key: 'heart', label: 'Cœur', tone: 'critical', x: 180, y: 200 }]))
    fireEvent.click(screen.getByRole('button', { name: 'Cœur' }))
    expect(onSelect).toHaveBeenCalledWith('heart')

    fireEvent.click(screen.getByRole('button', { name: 'Muscles' }))
    expect(screen.getByRole('button', { name: 'Muscles' }).getAttribute('aria-pressed')).toBe('true')
    expect(scene.update.mock.lastCall![0].muscles).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Modèle anatomique' }))
    expect(onChangeSex).toHaveBeenCalledWith('female')

    fireEvent.click(screen.getByRole('button', { name: 'Recentrer' }))
    expect(scene.resetView).toHaveBeenCalled()
  })

  it('names the structure under the pointer and handles click-to-inspect', async () => {
    const onSelect = vi.fn()
    render(<Anatomy3D zones={{}} risk="normal" onSelect={onSelect} />)
    await flush()
    act(() => scenes[0].events.onHover('Cœur'))
    expect(screen.getByText('Cœur')).toBeTruthy()
    act(() => scenes[0].events.onSelect?.('heart'))
    expect(onSelect).toHaveBeenCalledWith('heart')
    act(() => scenes[0].events.onHover(null))
    expect(screen.queryByText('Cœur')).toBeNull()
  })

  it('warns about whole-body alerts', async () => {
    const { rerender } = render(<Anatomy3D zones={{ corps: 'warning' }} risk="warning" />)
    await flush()
    expect(screen.getByText('Alerte corps entier')).toBeTruthy()
    rerender(<Anatomy3D zones={{ corps: 'critical' }} risk="critical" />)
    expect(screen.getByText('Alerte corps entier critique')).toBeTruthy()
  })

  it('falls back to the 2D body when the model cannot load, and frees the scene', async () => {
    const { container, unmount } = render(<Anatomy3D zones={{}} risk="normal" />)
    await flush()
    act(() => scenes[0].events.onError('404'))
    expect(container.querySelector('svg.bh-body')).toBeTruthy()
    unmount()
    expect(scenes[0].dispose).toHaveBeenCalled()
  })

  it('shows the 2D body without WebGL', () => {
    webgl.on = false
    const { container } = render(<Anatomy3D zones={{}} risk="normal" />)
    expect(container.querySelector('svg.bh-body')).toBeTruthy()
    expect(scenes).toHaveLength(0)
  })

  it('does not build a scene once unmounted', async () => {
    const { unmount } = render(<Anatomy3D zones={{}} risk="normal" />)
    unmount()
    await flush()
    expect(scenes).toHaveLength(0)
  })
})
