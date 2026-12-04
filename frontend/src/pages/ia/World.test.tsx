import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { with3d } from '../../test/fakeGl'
import { proposals, serveApi, snapshot } from '../../test/fixtures'
import { Assistant } from '../Assistant'
import { setPin } from '../../pin'
import { palette } from './palette'
import { World } from './World'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

// jsdom lays nothing out: give the scene a size, so that things have a place on screen.
const sized = () => {
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(500)
}

const look = (hour: number) => {
  const p = palette(hour)
  return { hour, colours: p.vars, night: p.night, cut: false }
}

describe('the scene at the top of the IA page', () => {
  it('stays the drawn desert where the browser cannot draw in 3D', async () => {
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await Promise.resolve()
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
    expect(container.querySelector('.sun-handle')).toBeNull()
    expect(container.querySelector('.view-switch')).toBeNull() // nothing to choose from
  })

  it('stays the drawn desert for people who asked for less motion', async () => {
    with3d()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
  })

  it('stays the drawn desert when the graphics card refuses', async () => {
    const gpu = with3d()
    gpu.context.mockImplementation(() => null)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Drawing' }).getAttribute('aria-pressed')).toBe('true'))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
  })

  it('stays the drawn desert on a computer without a graphics card, unless the person asks for the model', async () => {
    with3d('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Drawing' }).getAttribute('aria-pressed')).toBe('true'))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Relief' }))
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(localStorage.getItem('namib.ia.vue')).toBe('relief')
  })

  it('lightens the model on a slow device, then goes back to the drawing if that is not enough', async () => {
    const gpu = with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    for (let i = 0; i < 7; i++) gpu.frame(200) // five slow pictures in a row: the lighter model
    expect(container.querySelector('.world.is-live')).toBeTruthy()
    for (let i = 0; i < 4; i++) gpu.frame(20) // it keeps up now
    expect(container.querySelector('.world.is-live')).toBeTruthy()
    for (let i = 0; i < 12; i++) gpu.frame(200) // still too slow: the drawing
    await vi.waitFor(() => expect(container.querySelector('svg.desert')).toBeTruthy())
    expect(screen.getByRole('button', { name: 'Drawing' }).getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem('namib.ia.vue')).toBeNull() // the page decided, not the person: nothing is remembered
  })

  it('keeps the model, however slow, for a person who asked for it', async () => {
    localStorage.setItem('namib.ia.vue', 'relief')
    const gpu = with3d('SwiftShader')
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    for (let i = 0; i < 30; i++) gpu.frame(200)
    await new Promise((r) => setTimeout(r, 10))
    expect(container.querySelector('.world.is-live')).toBeTruthy()
  })

  it('offers three views: the relief, the place seen from the sky, the drawing', async () => {
    const gpu = with3d()
    sized()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const camp = container.querySelector('.pin-camp') as HTMLElement
    const pressed = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)
    expect(pressed()).toEqual(['Relief'])
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    const home = camp.style.transform

    fireEvent.click(screen.getByRole('button', { name: 'From the sky' }))
    expect(pressed()).toEqual(['From the sky'])
    expect(screen.getByRole('link', { name: 'Open the mission map' }).getAttribute('href')).toBe('#/map')
    expect(container.querySelector('.world.is-sky')).toBeTruthy()
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    expect(camp.style.transform).not.toBe(home) // the eye went up
    expect(localStorage.getItem('namib.ia.vue')).toBe('ciel')

    fireEvent.click(screen.getByRole('button', { name: 'Drawing' }))
    await vi.waitFor(() => expect(container.querySelector('svg.desert')).toBeTruthy())
    expect(container.querySelector('.pins')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Open the mission map' })).toBeNull()
    expect(localStorage.getItem('namib.ia.vue')).toBe('dessin')
  })

  it('opens the model again on a fresh canvas after the drawing', async () => {
    with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const first = container.querySelector('canvas')
    fireEvent.click(screen.getByRole('button', { name: 'Drawing' }))
    expect(container.querySelector('canvas')).toBeNull() // the model is gone, and so is its canvas
    expect(container.querySelector('svg.desert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Relief' }))
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const second = container.querySelector('canvas')
    expect(second).toBeTruthy()
    expect(second).not.toBe(first) // the old one gave its graphics context back: never reuse it
  })

  it('does not even fetch the model for a person who prefers the drawing', async () => {
    localStorage.setItem('namib.ia.vue', 'dessin')
    const gpu = with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await new Promise((r) => setTimeout(r, 30))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(gpu.context).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Drawing' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('becomes a 3D model: sky, relief, pieces, and labels pinned on them', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length // the ground is drawn once per picture
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelector('svg.desert')).toBeNull() // the drawing leaves the stage
    await gpu.settle()
    const start = gpu.draws.length
    gpu.frame()
    expect(painted()).toBeGreaterThanOrEqual(1) // whether the model was already loaded or not
    expect(gpu.draws[start]).toBe('arrays') // the sky first
    expect(gpu.draws.length - start).toBeGreaterThan(12) // then the ground, the pieces, their shadows, the lamps, the sand, the lens

    for (const id of ['camp', 'summit', 'canyon', 'explorer', 'rover', 'scout']) {
      expect((container.querySelector(`.pin-${id}`) as HTMLElement).style.transform).toMatch(/^translate\(/)
    }
    expect(container.querySelector('.pin-camp')?.textContent).toBe('Base camp')
    expect(container.querySelector('.pin-explorer')?.textContent).toMatch(/^Explorer\d+ bpm/) // a live reading from the cockpit
    expect(container.querySelector('.pin-scout')?.textContent).toMatch(/^CH2019\d+%/)
    expect((container.querySelector('.sun-handle') as HTMLElement).style.transform).toMatch(/^translate\(/)

    // Once the eye has come down from the sky, the pieces move: a new picture about thirty
    // times a second, not more.
    for (let i = 0; i < 220; i++) gpu.frame(40)
    const before = painted()
    gpu.frame(10)
    expect(painted()).toBe(before)
    gpu.frame(40)
    expect(painted()).toBe(before + 1)

    // A new hour repaints at once.
    rerender(<World {...look(23)} snap={{ ...snapshot, vitals: { ...snapshot.vitals, activity: 'marche' } }} />)
    await gpu.settle()
    gpu.frame(1)
    expect(painted()).toBe(before + 2)
  })

  it('turns when a person drags the ground, and sways with the pointer', async () => {
    const gpu = with3d()
    sized()
    const { container } = render(<World {...look(13)} snap={null} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const box = container.querySelector('.world') as HTMLElement
    box.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 500 }) as DOMRect
    const camp = container.querySelector('.pin-camp') as HTMLElement
    const glide = () => {
      for (let i = 0; i < 220; i++) gpu.frame(40) // long enough for the eye to come to rest
      return camp.style.transform
    }
    await gpu.settle()
    const home = glide()

    expect(container.querySelector('.scene-hint')?.textContent).toBe('Drag to look around')
    fireEvent.pointerMove(box, { clientX: 800, clientY: 100 }) // the eye leans toward the pointer, and stops swinging by itself
    const swayed = glide()
    expect(swayed).not.toBe(home)

    // Grabbing the sun does not turn the model.
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 800, clientY: 100 })
    fireEvent.pointerUp(box)
    expect(glide()).toBe(swayed)
    expect(container.querySelector('.scene-hint')).toBeTruthy()

    // Dragging the ground does.
    fireEvent.pointerDown(container.querySelector('canvas') as Element, { clientX: 800, clientY: 300 })
    fireEvent.pointerMove(box, { clientX: 920, clientY: 260 })
    fireEvent.pointerLeave(box)
    expect(container.querySelector('.scene-hint')).toBeNull() // the person knows how, now
    const turned = glide()
    expect(turned).not.toBe(swayed)
    const x = (transform: string) => Number(/translate\(([-\d.]+)px/.exec(transform)?.[1])
    expect(Math.abs(x(turned) - x(swayed))).toBeGreaterThan(Math.abs(x(swayed) - x(home)))
  })

  it('rests when scrolled out of sight and follows the size of its box', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length
    const { container, unmount } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    gpu.frame()
    gpu.scrollAway(true)
    gpu.frame(60)
    expect(painted()).toBe(1)
    gpu.scrollAway(false)
    gpu.frame(1)
    expect(painted()).toBe(2)
    gpu.resize()
    gpu.frame(1)
    expect(painted()).toBe(3)
    unmount()
    gpu.frame(60)
    expect(painted()).toBe(3)
  })

  it('keeps the checkpoints off the model, and keeps drawing when the link is cut', async () => {
    const gpu = with3d()
    sized()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    expect(container.querySelector('[data-pin^="stop-"]')).toBeNull() // they are on the track under the scene
    const at = () => /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec((container.querySelector('.pin-camp') as HTMLElement).style.transform)!.slice(1).map(Number)
    const camp = at()
    const before = painted()
    rerender(<World {...look(13)} snap={snapshot} cut />)
    await gpu.settle()
    for (let i = 0; i < 30; i++) gpu.frame(40)
    expect(painted()).toBeGreaterThan(before)
    // The eye stays home. Left alone, it only swings a little, slowly: enough for the depth to show.
    const later = at()
    expect(later).not.toEqual(camp)
    expect(Math.hypot(later[0] - camp[0], later[1] - camp[1])).toBeLessThan(15)
  })

  it('answers every request of an assistant with a flash on the mast of the camp', async () => {
    const gpu = with3d()
    sized()
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    const drawn = () => {
      const before = gpu.draws.length
      gpu.frame(40)
      return gpu.draws.length - before
    }
    const quiet = drawn()
    rerender(<World {...look(13)} snap={snapshot} beat={{ id: 7, tone: 'blocked' }} />)
    await gpu.settle()
    expect(drawn()).toBe(quiet + 1) // one more light in the picture
    for (let i = 0; i < 80; i++) gpu.frame(40)
    expect(drawn()).toBe(quiet) // and it dies out
    // The same request read again does not flash again; the next one does.
    rerender(<World {...look(13)} snap={snapshot} beat={{ id: 7, tone: 'blocked' }} />)
    await gpu.settle()
    expect(drawn()).toBe(quiet)
    rerender(<World {...look(13)} snap={snapshot} beat={{ id: 8, tone: 'ok' }} />)
    await gpu.settle()
    expect(drawn()).toBe(quiet + 1)
  })

  it('tells more about the explorer and the robots on their labels', async () => {
    with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelector('.pin-explorer u')?.textContent).toMatch(/^hydration \d+% · SpO₂ \d+%$/)
    expect(container.querySelector('.pin-rover u')?.textContent).toContain(' · ')
    expect(container.querySelector('.pin-camp u')).toBeNull()
  })

  it('fills the screen for a projector, and comes back', async () => {
    with3d()
    serveApi({ 'GET /api/mcp/actions': () => ({ body: proposals }) })
    const enter = vi.fn(() => Promise.resolve())
    const leave = vi.fn(() => Promise.resolve())
    HTMLElement.prototype.requestFullscreen = enter
    document.exitFullscreen = leave
    const { container } = render(<Assistant />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(enter).toHaveBeenCalledTimes(1)
    expect(enter.mock.instances[0]).toBe(container.querySelector('.ia-top')) // the scene and the line of defense under it
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: container.querySelector('.ia-top') })
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }))
    expect(leave).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null })

    // The page also says in words what the model shows: a proposal waits, and the pulse of the link.
    expect(await screen.findByText(/proposals? waiting/)).toBeTruthy()
    expect(screen.getByRole('img', { name: /^AI activity: \d+ requests, \d+ refused$/ })).toBeTruthy()
    await vi.waitFor(() => expect(container.querySelector('.ridge-stop.is-asked')).toBeTruthy())
  })

  it('shows the audit of the defences on the line of defense, then lets go', async () => {
    with3d()
    setPin('sable-et-cactus-2026')
    serveApi({
      'POST /api/mcp/control/selftest': () => ({ body: { held: 13, total: 13, checks: [{ name: 'made-up key', held: true, detail: '401' }] } }),
    })
    const seen = vi.fn()
    Element.prototype.scrollIntoView = seen
    const { container } = render(<Assistant auditMs={150} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    fireEvent.click(await screen.findByRole('button', { name: 'Test the defences' }))
    const caption = () => container.querySelector('.ridge figcaption')?.textContent ?? ''
    await vi.waitFor(() => expect(caption()).toContain('13 attacks launched, 13 repelled'))
    expect(seen).toHaveBeenCalled() // the page came back up to the scene and its track, where the audit is played
    await vi.waitFor(() => expect(caption()).not.toContain('Audit'))
  })

  it('takes a person on a guided tour of the seven checkpoints', async () => {
    with3d()
    serveApi()
    const { container } = render(<Assistant tourMs={130} />)
    await screen.findByText(/the operator key is needed\./)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const open = () => container.querySelector('.ridge-stop.is-open')?.textContent ?? ''
    fireEvent.click(screen.getByRole('button', { name: 'Guided tour of the 7 checks' }))
    await vi.waitFor(() => expect(open()).toContain('AI'))
    expect(screen.getByRole('button', { name: 'Stop the tour' }).getAttribute('aria-pressed')).toBe('true')
    await vi.waitFor(() => expect(open()).toContain('Shield'))
    await vi.waitFor(() => expect(open()).toContain('Cockpit'))
    // At the end the eye goes home and the button is ready again.
    await vi.waitFor(() => expect(container.querySelector('.ridge-stop.is-open')).toBeNull())
    expect(screen.getByRole('button', { name: 'Guided tour of the 7 checks' })).toBeTruthy()

    // A person who picks a checkpoint takes over from the tour.
    fireEvent.click(screen.getByRole('button', { name: 'Guided tour of the 7 checks' }))
    await vi.waitFor(() => expect(open()).toContain('AI'))
    fireEvent.click(screen.getByRole('button', { name: /^Format check/ }))
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Guided tour of the 7 checks' })).toBeTruthy())
    await new Promise((r) => setTimeout(r, 300))
    expect(open()).toContain('Format')
  })

  it('lets a person drag the 3D sun to change the hour', async () => {
    with3d()
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText('Sesriem, 14:00')
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const hero = container.querySelector('.ia-hero') as HTMLElement
    hero.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 500 })
    fireEvent.pointerMove(hero, { clientX: 600 })
    expect(await screen.findByText('Preview at 17:12')).toBeTruthy()
  })
})
