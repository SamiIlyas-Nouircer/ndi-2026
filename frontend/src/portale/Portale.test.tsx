import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const load = vi.hoisted(() => ({ urls: ['blob:desert', 'blob:card'] as (string | null)[], progress: 0.5 }))
vi.mock('./loadImages', () => ({
  loadImages: async (_: string[], onProgress: (f: number) => void) => {
    onProgress(load.progress)
    return load.urls
  },
}))

// jsdom has no matchMedia, and ScrollTrigger reads it as soon as it registers.
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never
const { Portale } = await import('./Portale')
const { Cursor } = await import('./Cursor')

const html = document.documentElement
const media = (matches: Record<string, boolean>) =>
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: Object.entries(matches).some(([k, v]) => v && q.includes(k)),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }))
const trigger = () => ScrollTrigger.getAll()[0]
const scrub = (p: number) => act(() => void trigger().animation!.progress(p))
const ready = () => document.querySelector<HTMLElement>('[data-ready="screen"]')!
const nav = () => document.querySelector<HTMLElement>('[data-intro="nav"]')!
// jsdom lays nothing out: give elements a desktop size so the portal maths runs.
const SIZES = { offsetWidth: 1440, offsetHeight: 900, offsetLeft: -86, offsetTop: -500 }
function layout(on: boolean) {
  for (const [k, v] of Object.entries(SIZES)) {
    Object.defineProperty(HTMLElement.prototype, k, { get: () => (on ? v : 0), configurable: true })
  }
}
const introDone = () => waitFor(() => expect(html.hasAttribute('data-locked')).toBe(false), { timeout: 3000 })
const fontStylesheet = () => document.querySelector<HTMLLinkElement>('link[href^="https://fonts.googleapis.com/css2?family=Geist"]')
const stubFonts = (loadFont: () => Promise<unknown[]>) => {
  Object.defineProperty(document, 'fonts', { value: { load: loadFont }, configurable: true })
}

beforeEach(() => {
  load.urls = ['blob:desert', 'blob:card']
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  media({})
  layout(true)
  gsap.globalTimeline.timeScale(40) // the 2.3 s intro in a few frames
})
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(document, 'fonts')
  gsap.globalTimeline.timeScale(1)
  layout(false)
  vi.unstubAllGlobals()
})

describe('<Portale />', () => {
  it('waits for both the stylesheet and its fonts before starting the intro', async () => {
    let releaseFonts!: () => void
    const pending = new Promise<unknown[]>((resolve) => { releaseFonts = () => resolve([{}]) })
    const loadFont = vi.fn(() => pending)
    stubFonts(loadFont)
    const { unmount } = render(<Portale />)
    expect(loadFont).not.toHaveBeenCalled()
    const stylesheet = fontStylesheet()!
    fireEvent.load(stylesheet)
    expect(loadFont.mock.calls).toHaveLength(3)
    expect(html.hasAttribute('data-locked')).toBe(true)
    releaseFonts()
    await introDone()
    expect(fontStylesheet()).toBe(stylesheet)
    unmount()
    expect(fontStylesheet()).toBeNull()
  })

  it('can proceed when the stylesheet fails to load', async () => {
    const loadFont = vi.fn(async () => [])
    stubFonts(loadFont)
    render(<Portale />)
    fireEvent.error(fontStylesheet()!)
    await introDone()
    expect(loadFont).not.toHaveBeenCalled()
    expect(fontStylesheet()).toBeNull()
  })

  it('discards the stylesheet if the font downloads stall', async () => {
    stubFonts(() => new Promise(() => {}))
    render(<Portale />)
    fireEvent.load(fontStylesheet()!)
    expect(screen.getByRole('link', { name: 'Accès direct au cockpit' }).getAttribute('href')).toBe('#/')
    await introDone()
    expect(fontStylesheet()).toBeNull()
  })

  it.each([
    ['missing', () => Promise.resolve([])],
    ['unavailable', () => Promise.reject(new Error('Font download failed'))],
  ])('discards the stylesheet when the font faces are %s', async (_, loadFont) => {
    stubFonts(loadFont)
    render(<Portale />)
    fireEvent.load(fontStylesheet()!)
    await introDone()
    expect(fontStylesheet()).toBeNull()
  })

  it('loads, counts, then plays the intro and unlocks the scroll', async () => {
    render(<Portale />)
    expect(html.hasAttribute('data-locked')).toBe(true)
    expect(screen.getByRole('progressbar').textContent).toMatch(/^\d\d%$/)
    expect(nav().style.opacity).toBe('')
    await introDone()
    expect(screen.getByRole('progressbar').textContent).toBe('100%')
    expect(nav().style.opacity).toBe('1')
    expect(document.querySelector('[data-layer="media"] > div:first-child img')!.getAttribute('src')).toBe('blob:desert')
    expect(screen.getByRole('heading', { level: 1, name: 'Seul dans le Namib Jamais seul' })).toBeTruthy()
    expect(document.querySelectorAll('[data-intro="headline"] [data-word]')).toHaveLength(6)
    await waitFor(() => expect(document.querySelector<HTMLElement>('[data-layer="media"] > div:last-child')!.style.transform).toMatch(/^matrix3d/))
  })

  it('opens the portal on scroll: copy rises, second screen and dark nav, then back', async () => {
    render(<Portale />)
    await introDone()
    const hero = document.querySelector<HTMLElement>('[data-hero]')!

    await scrub(0.5)
    expect(hero.style.transform).toContain('translateY(calc(-60 * var(--u)))')
    expect(ready().style.visibility).toBe('hidden')
    expect(nav().dataset.theme).toBe('light')
    expect(screen.getByRole('link', { name: 'Mission' }).getAttribute('aria-current')).toBe('true')

    await scrub(0.9)
    expect(ready().style.opacity).toBe('1')
    expect(ready().style.visibility).toBe('visible')
    expect(nav().dataset.theme).toBe('dark')
    expect(screen.getByRole('link', { name: 'Copilote' }).getAttribute('aria-current')).toBe('true')
    expect(screen.getByRole('heading', { level: 2, name: 'Tout est prêt avant de partir' })).toBeTruthy()

    fireEvent.pointerMove(window, { clientX: 10, clientY: 10 }) // the card tilts towards the pointer
    await scrub(0.6)
    expect(nav().dataset.theme).toBe('light')
    expect(ready().style.visibility).toBe('hidden')
  })

  it('keeps placeholder links from rewinding the page, but lets real routes through', async () => {
    render(<Portale />)
    const logo = screen.getByRole('link', { name: 'Portale, accueil' })
    expect(fireEvent.click(logo)).toBe(false) // default prevented
    const cockpit = screen.getAllByRole('link', { name: 'Entrer dans le cockpit' })
    expect(cockpit.map((a) => a.getAttribute('href'))).toEqual(['#/', '#/'])
    expect(fireEvent.click(screen.getByRole('link', { name: 'Santé' }))).toBe(true)
    await introDone()
  })

  it('leaves for the app through the portal: copy blurs out, white veil, then the route', async () => {
    const { takeHandoff } = await import('./handoff')
    location.hash = ''
    render(<Portale />)
    await introDone()
    const [cockpit] = screen.getAllByRole('link', { name: 'Entrer dans le cockpit' })
    expect(fireEvent.click(cockpit)).toBe(false) // the timeline navigates, not the browser
    expect(fireEvent.click(cockpit)).toBe(false) // a second click does not restart it
    await waitFor(() => expect(location.hash).toBe('#/'))
    expect(document.querySelector<HTMLElement>('[data-veil]')!.style.opacity).toBe('1')
    expect(takeHandoff()).toBe(true)
    expect(takeHandoff()).toBe(false) // only the first page after the landing fades the white
  })

  it('leaves with a plain fade under reduced motion, and ignores modified clicks', async () => {
    media({ reduce: true })
    location.hash = ''
    render(<Portale />)
    await introDone()
    const sante = screen.getByRole('link', { name: 'Santé' })
    expect(fireEvent.click(sante, { ctrlKey: true })).toBe(true) // new tab: the browser handles it
    expect(fireEvent.click(sante)).toBe(false)
    await waitFor(() => expect(location.hash).toBe('#/bodyhealth'))
  })

  it('opens the Pingu game from the nav', async () => {
    media({ reduce: true })
    location.hash = ''
    render(<Portale />)
    await introDone()
    const pingu = screen.getByRole('link', { name: 'Pingu' })
    expect(pingu.getAttribute('href')).toBe('#/game')
    expect(fireEvent.click(pingu)).toBe(false)
    await waitFor(() => expect(location.hash).toBe('#/game'))
  })

  it('still plays the intro when the photos fail', async () => {
    load.urls = [null, null]
    render(<Portale />)
    await introDone()
    expect(document.querySelector('[data-layer="media"] > div:first-child img')).toBeNull()
    expect(document.querySelector('[data-ready="img"]')).toBeNull()
  })

  it('cleans up when leaving: no lock, no pin, no listener', async () => {
    const { unmount } = render(<Portale />)
    await introDone()
    expect(ScrollTrigger.getAll()).toHaveLength(1)
    unmount()
    expect(ScrollTrigger.getAll()).toHaveLength(0)
    expect(html.hasAttribute('data-locked')).toBe(false)
    expect(history.scrollRestoration).toBe('auto')
  })

  it('cleans up during loading too', () => {
    stubFonts(async () => [])
    const { unmount } = render(<Portale />)
    expect(fontStylesheet()).toBeTruthy()
    unmount()
    expect(html.hasAttribute('data-locked')).toBe(false)
    expect(fontStylesheet()).toBeNull()
  })

  it('with reduced motion: no counter, no zoom, a cross-fade between the screens', async () => {
    media({ reduce: true })
    render(<Portale />)
    expect(document.querySelector('[data-intro="counter"]')!.closest('[hidden]')).toBeTruthy()
    await introDone()
    expect(document.querySelector<HTMLElement>('[data-layer="media"]')!.style.opacity).toBe('1')

    await scrub(0.45)
    expect(Number(ready().style.opacity)).toBeCloseTo(0.5)
    expect(nav().dataset.theme).toBe('light')
    await scrub(0.7)
    expect(nav().dataset.theme).toBe('dark')
    await scrub(0.1)
    expect(ready().style.visibility).toBe('hidden')
    expect(document.querySelector<HTMLElement>('[data-hero]')!.style.transform).toBe('')
  })
})

describe('<Cursor />', () => {
  it('follows a mouse, hides when the pointer leaves the window, and restores the system cursor', async () => {
    media({ 'pointer: fine': true })
    const { container, unmount } = render(<Cursor />)
    const disc = container.firstChild as HTMLElement
    expect(html.hasAttribute('data-portale-cursor')).toBe(true)
    fireEvent.pointerMove(window, { clientX: 100, clientY: 50 })
    expect(disc.style.opacity).toBe('1')
    await waitFor(() => expect(disc.style.transform).toContain('translate(100px, 50px)'))
    fireEvent.pointerMove(window, { clientX: 300, clientY: 50 })
    fireEvent.mouseOut(document, { relatedTarget: document.body })
    expect(disc.style.opacity).toBe('1')
    fireEvent.mouseOut(document, { relatedTarget: null })
    expect(disc.style.opacity).toBe('0')
    unmount()
    expect(html.hasAttribute('data-portale-cursor')).toBe(false)
  })

  it('stays out of the way on touch screens', () => {
    const { container } = render(<Cursor />)
    expect(container.innerHTML).toBe('')
    expect(html.hasAttribute('data-portale-cursor')).toBe(false)
  })
})
