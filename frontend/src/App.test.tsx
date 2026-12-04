import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { hydrationWarning, incidentView, serveApi } from './test/fixtures'
import { mockFetch } from './test/fetch'

// The optional intro needs what jsdom lacks; its photos are not fetched here.
vi.mock('./portale/loadImages', () => ({ loadImages: async () => [null, null] }))
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never
window.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
} as never
window.scrollTo = () => {}

vi.mock('./namib/MissionMap', () => ({ MissionMap: () => <div aria-label="Interactive expedition map" /> }))

beforeEach(() => {
  serveApi()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  location.hash = ''
})

describe('<App />', () => {
  it('opens the optional Portale intro with a direct link to the cockpit', async () => {
    location.hash = '#/accueil'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Seul dans le Namib Jamais seul' })).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /Entrer dans le cockpit/ })[0].getAttribute('href')).toBe('#/')
    expect(screen.getByRole('link', { name: 'Accès direct au cockpit' }).getAttribute('href')).toBe('#/')
    await act(async () => {
      location.hash = '#/'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Namib' }).getAttribute('href')).toBe('#/accueil')
  })

  it('fades the portal white away on the first page after the landing only', async () => {
    const { markHandoff } = await import('./portale/handoff')
    markHandoff()
    location.hash = '#/'
    const { container, unmount } = render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(container.querySelector('.portal-out')).toBeTruthy()
    expect(container.querySelector('main.enter')).toBeTruthy()
    unmount()
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(document.querySelector('.portal-out')).toBeNull()
  })

  it('opens a fresh visit directly on the cockpit', async () => {
    location.hash = ''
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Cockpit' }).getAttribute('aria-current')).toBe('page')
  })

  it('opens the NAMIB map from the original cockpit and links back', async () => {
    location.hash = '#/'
    render(<App />)
    expect(screen.getByRole('link', { name: 'Carte' }).getAttribute('href')).toBe('#/map')
    await act(async () => {
      location.hash = '#/map'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Sesriem Canyon' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to cockpit' }).getAttribute('href')).toBe('#/')
  })

  it('opens Cyber Escape from the QrX16 card and returns to the cockpit', async () => {
    location.hash = '#/'
    render(<App />)
    const challenge = await screen.findByRole('link', { name: 'Cyber Escape · Entraînement QrX16' })
    expect(challenge.closest('li')?.textContent).toContain('QrX16')
    await act(async () => {
      location.hash = challenge.getAttribute('href')!
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Cyber Escape' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir la console/ }))
    expect(screen.getByRole('dialog', { name: /Cyber Escape/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Fermer la console/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    const cockpit = screen.getByRole('link', { name: /Retour au cockpit/ })
    await act(async () => {
      location.hash = cockpit.getAttribute('href')!
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
  })

  it('opens Data Detective from the expedition map menu', async () => {
    location.hash = '#/map'
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Sesriem Canyon' })).toBeTruthy()
    const detective = screen.getByText('Data Detective', { selector: 'a' })
    expect(detective.getAttribute('href')).toBe('#/detective')
    await act(async () => {
      location.hash = detective.getAttribute('href')!
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { name: 'Data Detective' })).toBeTruthy()
  })

  it('keeps the Sesriem audit focused on the shared run', async () => {
    const requests = serveApi({ 'GET /api/alerts': () => ({ body: [] }) })
    location.hash = '#/detective/sesriem'
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Data Detective' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Scanner : Radio satellite' })).toBeTruthy()
    expect(requests.mock.calls.some(([path]) => String(path).startsWith('/api/alerts'))).toBe(false)
  })

  it.each([
    ['#/checklist', 'Check-list'],
    ['#/vigilance', 'Vigilance'],
    ['#/bodyhealth', 'bodyHealth'],
    ['#/hq', 'QG Star Command'],
    ['#/escape', 'Cyber Escape'],
    ['#/ia', 'AI Link'],
    ['#/admin/logs', "Journal d'erreurs"],
    ['#/accueil', 'Seul dans le Namib Jamais seul'],
  ])('routes %s', async (hash, heading) => {
    location.hash = hash
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy()
  })

  it('falls back to the cockpit for unknown routes and follows hash changes', async () => {
    location.hash = '#/nope'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Cockpit' })).toBeTruthy()
    await act(async () => {
      location.hash = '#/checklist'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByRole('heading', { level: 1, name: 'Check-list' })).toBeTruthy()
  })

  it('keeps the shared QG journal usable while an unrelated cockpit alert exists', async () => {
    let hqAcknowledged = false
    let firstAck = true
    const request = mockFetch((url) => {
      if (url.endsWith('/ack-hq')) {
        if (firstAck) {
          firstAck = false
          return { status: 503 }
        }
        hqAcknowledged = true
        return { body: hydrationWarning }
      }
      if (url === '/api/mission') return { body: {
        run_id: 'sesriem-run', status: 'running', devices: {},
        events: [{ ...hydrationWarning, hq_acknowledged_at: hqAcknowledged ? hydrationWarning.received_at : null }],
      } }
      if (url.startsWith('/api/alerts')) return { body: [{ id: 1, severity: 'critical', message: 'Alerte de l’ancien cockpit' }] }
      return { status: 404 }
    })
    location.hash = '#/hq'
    render(<App />)
    expect(await screen.findByText('Position de la source -24.50105, 15.78797 · 55 %')).toBeTruthy()
    expect(screen.getByText(hydrationWarning.id)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accuser réception' }))
    expect(await screen.findByText(/Accusé de réception indisponible/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accuser réception' }))
    expect(await screen.findByText(/Accusé par le QG/)).toBeTruthy()
    expect(request.mock.calls.some(([url]) => String(url).startsWith('/api/alerts'))).toBe(false)
  })

  it('passes incident IDs, shows malformed links, and handles unknown incidents', async () => {
    mockFetch((url) => {
      if (String(url) === '/api/incidents/inc-404') return { status: 404, body: { detail: 'not found' } }
      if (String(url).startsWith('/api/mcp/activity')) return { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } }
      if (String(url) === '/api/incidents/inc-001') return { body: incidentView }
      return { status: 404, body: { detail: 'not found' } }
    })
    location.hash = '#/incidents/inc-001'
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'Incident inc-001' })).toBeTruthy()

    await act(async () => {
      location.hash = '#/incidents/%E0%A4%A'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect((await screen.findByRole('alert')).textContent).toContain('malformed')

    await act(async () => {
      location.hash = '#/incidents/inc-404'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect((await screen.findByRole('alert')).textContent).toContain('not found')
  })
})
