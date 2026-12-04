import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { McpEvent } from '../../api'
import { with3d } from '../../test/fakeGl'
import { serveApi, snapshot } from '../../test/fixtures'
import { Assistant } from '../Assistant'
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
  return { hour, colours: p.vars, night: p.night, events: [] as McpEvent[], cut: false, selected: null, onSelect: () => {} }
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
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Dessin' }).getAttribute('aria-pressed')).toBe('true'))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(container.querySelector('.world.is-live')).toBeNull()
  })

  it('stays the drawn desert on a computer without a graphics card, unless the person asks for the model', async () => {
    with3d('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)')
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Dessin' }).getAttribute('aria-pressed')).toBe('true'))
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
    expect(screen.getByRole('button', { name: 'Dessin' }).getAttribute('aria-pressed')).toBe('true')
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

    fireEvent.click(screen.getByRole('button', { name: 'Vu du ciel' }))
    expect(pressed()).toEqual(['Vu du ciel'])
    expect(screen.getByRole('link', { name: 'Ouvrir la carte de mission' }).getAttribute('href')).toBe('#/map')
    expect(container.querySelector('.world.is-sky')).toBeTruthy()
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    expect(camp.style.transform).not.toBe(home) // the eye went up
    expect(localStorage.getItem('namib.ia.vue')).toBe('ciel')

    fireEvent.click(screen.getByRole('button', { name: 'Dessin' }))
    await vi.waitFor(() => expect(container.querySelector('svg.desert')).toBeTruthy())
    expect(container.querySelector('.pins')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ouvrir la carte de mission' })).toBeNull()
    expect(localStorage.getItem('namib.ia.vue')).toBe('dessin')
  })

  it('does not even fetch the model for a person who prefers the drawing', async () => {
    localStorage.setItem('namib.ia.vue', 'dessin')
    const gpu = with3d()
    const { container } = render(<World {...look(13)} snap={snapshot} />)
    await new Promise((r) => setTimeout(r, 30))
    expect(container.querySelector('svg.desert')).toBeTruthy()
    expect(gpu.context).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Dessin' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('becomes a 3D model: sky, relief, pieces, and labels pinned on them', async () => {
    const gpu = with3d()
    const painted = () => gpu.draws.filter((d) => d === 'elements').length // the ground is drawn once per picture
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelector('svg.desert')).toBeNull() // the drawing leaves the stage
    await gpu.settle()
    gpu.frame()
    expect(painted()).toBe(1)
    expect(gpu.draws[0]).toBe('arrays') // the sky first
    expect(gpu.draws.length).toBeGreaterThan(12) // then the ground, the pieces, their shadows, the lamps, the sand, the lens

    for (const id of ['camp', 'summit', 'canyon', 'explorer', 'rover', 'scout']) {
      expect((container.querySelector(`.pin-${id}`) as HTMLElement).style.transform).toMatch(/^translate\(/)
    }
    expect(container.querySelector('.pin-camp')?.textContent).toBe('Camp de base')
    expect(container.querySelector('.pin-explorer')?.textContent).toMatch(/^Explorateur\d+ bpm$/) // a live reading from the cockpit
    expect(container.querySelector('.pin-scout')?.textContent).toMatch(/^CH2019\d+ %$/)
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
    box.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    const camp = container.querySelector('.pin-camp') as HTMLElement
    const glide = () => {
      for (let i = 0; i < 220; i++) gpu.frame(40) // long enough for the eye to come to rest
      return camp.style.transform
    }
    await gpu.settle()
    const home = glide()

    fireEvent.pointerMove(box, { clientX: 800 }) // the model sways a little with the pointer
    const swayed = glide()
    expect(swayed).not.toBe(home)

    // Grabbing the sun does not turn the model.
    fireEvent.pointerDown(container.querySelector('.sun-handle') as Element, { clientX: 800, clientY: 100 })
    fireEvent.pointerUp(box)
    expect(glide()).toBe(swayed)

    // Dragging the ground does.
    fireEvent.pointerDown(container.querySelector('canvas') as Element, { clientX: 800, clientY: 300 })
    fireEvent.pointerMove(box, { clientX: 920, clientY: 260 })
    fireEvent.pointerLeave(box)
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

  it('flies to a checkpoint when its sign is clicked, and sends requests down the track', async () => {
    const gpu = with3d()
    sized()
    const chosen = vi.fn()
    const event = (id: number, outcome: McpEvent['outcome']): McpEvent => ({ id, at: '', name: 'x', caller: 'ia', outcome, duration_ms: 1, detail: null })
    const { container, rerender } = render(<World {...look(13)} snap={snapshot} onSelect={chosen} />)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    const sign = container.querySelector('[data-pin="stop-cle"]') as HTMLElement
    expect(sign.getAttribute('tabindex')).toBe('-1') // the keyboard path is the trail below the scene
    const home = sign.style.transform
    expect(container.querySelector('.scene-caption')).toBeNull()

    fireEvent.click(sign)
    expect(chosen).toHaveBeenLastCalledWith('cle')
    rerender(<World {...look(13)} snap={snapshot} onSelect={chosen} selected="cle" cut events={[event(2, 'refuse'), event(1, 'ok')]} />)
    await gpu.settle()
    for (let i = 0; i < 60; i++) gpu.frame(40)
    expect(sign.className).toContain('is-open')
    expect(container.querySelector('.scene-caption')?.textContent).toBe('Cléclé valide, et clé opérateur pour proposer')
    expect(sign.style.transform).not.toBe(home) // the eye has moved: the sign is elsewhere on screen
    fireEvent.click(sign)
    expect(chosen).toHaveBeenLastCalledWith(null)

    // New requests keep coming; the model keeps drawing.
    rerender(<World {...look(13)} snap={snapshot} onSelect={chosen} events={Array.from({ length: 14 }, (_, i) => event(20 - i, i % 2 ? 'ok' : 'injection_neutralisee'))} />)
    await gpu.settle()
    for (let i = 0; i < 220; i++) gpu.frame(40)
    expect(sign.style.transform).toBe(home) // and the eye is back home
  })

  it('filters the logbook when a sign of the 3D model is clicked', async () => {
    with3d()
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText(/il faut la clé opérateur\./)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    expect(container.querySelectorAll('.ia-log li')).toHaveLength(3)
    fireEvent.click(container.querySelector('[data-pin="stop-cle"]') as Element)
    await vi.waitFor(() => expect(container.querySelectorAll('.ia-log li')).toHaveLength(1))
  })

  it('takes a person on a guided tour of the seven checkpoints', async () => {
    with3d()
    serveApi()
    const { container } = render(<Assistant tourMs={130} />)
    await screen.findByText(/il faut la clé opérateur\./)
    await vi.waitFor(() => expect(container.querySelector('.world.is-live')).toBeTruthy())
    const open = () => container.querySelector('.ridge-stop.is-open')?.textContent ?? ''
    fireEvent.click(screen.getByRole('button', { name: 'Visite guidée des 7 contrôles' }))
    await vi.waitFor(() => expect(open()).toContain('IA'))
    expect(screen.getByRole('button', { name: 'Arrêter la visite' }).getAttribute('aria-pressed')).toBe('true')
    await vi.waitFor(() => expect(open()).toContain('Bouclier'))
    await vi.waitFor(() => expect(open()).toContain('Cockpit'))
    // At the end the eye goes home and the button is ready again.
    await vi.waitFor(() => expect(container.querySelector('.ridge-stop.is-open')).toBeNull())
    expect(screen.getByRole('button', { name: 'Visite guidée des 7 contrôles' })).toBeTruthy()

    // A person who picks a checkpoint takes over from the tour.
    fireEvent.click(screen.getByRole('button', { name: 'Visite guidée des 7 contrôles' }))
    await vi.waitFor(() => expect(open()).toContain('IA'))
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle Format/ }))
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Visite guidée des 7 contrôles' })).toBeTruthy())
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
    expect(await screen.findByText('Aperçu à 17:12')).toBeTruthy()
  })
})
