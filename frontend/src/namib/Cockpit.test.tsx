import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mockFetch } from '../test/fetch'
import { incidentView } from '../test/fixtures'
import { Cockpit } from './Cockpit'

vi.hoisted(() => {
  // Leaflet checks for SVG support when its module loads. jsdom implements the
  // SVG DOM but omits this browser capability method.
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', {
    configurable: true,
    value: () => ({}),
  })
})

beforeEach(() => {
  window.localStorage.clear()
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(820)
  // The snake sighting's evidence comes from the shared incident review.
  mockFetch((url) => url.startsWith('/api/incidents/inc-001') ? { body: incidentView } : { body: {} })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function click(name: string | RegExp) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function prepare() {
  for (const name of ['Water supply', 'Radio check', 'Route saved']) {
    fireEvent.click(screen.getByRole('checkbox', { name }))
  }
}

function wait(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
}

/** Let pending API answers reach the page. */
async function settle() {
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
}

function key(name: string, target: Element | Window = window) {
  fireEvent.keyDown(target, { key: name })
}

const dock = () => screen.getByRole('region', { name: 'Camera scout controls' })
const map = () => screen.getByRole('region', { name: 'Interactive expedition map' })
const clickMap = (x = 700, y = 400) => fireEvent.click(map(), { clientX: x, clientY: y })

it('spots the snake, suggests the safest way round, checks it and reaches the canyon', async () => {
  render(<Cockpit />)
  expect((screen.getByRole('button', { name: /Start mission/ }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.getByText('Tick the 3 remaining checks to unlock the start.')).toBeTruthy()
  expect(screen.getByRole('radio', { name: /^Main access road,/ })).toBeTruthy()

  click('Zoom in')
  click('Zoom out')
  click('Recenter on route')
  click('Follow explorer')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('true')
  click('Zoom in')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('false')
  prepare()
  click(/Start mission/)
  wait(4000)
  await settle()

  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
  expect(screen.getByText('2 receipts · 1 observation')).toBeTruthy()
  expect(screen.getByText(/rx-001 · obs-001/)).toBeTruthy()
  expect(screen.getByRole('link', { name: /Open incident review · inc-001/ }).getAttribute('href')).toBe('/#/incidents/inc-001')
  expect(screen.getByText('CH2019 spotted: Possible snake.')).toBeTruthy()
  expect(screen.getByText('Safest way to Sesriem Canyon')).toBeTruthy()
  expect(screen.getByText('Safer route', { exact: true })).toBeTruthy()
  expect(screen.getByTitle('Open Possible snake')).toBeTruthy()

  // The scout goes to check the suggested way on its own.
  wait(10_000)
  expect(screen.getByText('Checked · clear')).toBeTruthy()
  expect(screen.getByText('CH2019 checked the safest way to Sesriem Canyon: clear.')).toBeTruthy()
  click('Keep current route')
  click(/Possible snake · on your route/)
  click(/Use safest route/)
  expect(screen.getByText(/^Rerouted: /)).toBeTruthy()
  expect(screen.queryByText(/on your route/)).toBeNull()
  click(/Resume mission/)
  click('Speed 4x')
  wait(20_000)
  expect(screen.getByText('The explorer has reached the destination.')).toBeTruthy()
  expect(screen.getByText('The explorer reached Sesriem Canyon.')).toBeTruthy()
  click('Reset mission')
  expect((screen.getByRole('checkbox', { name: 'Water supply' }) as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByTitle('Open Possible snake')).toBeNull()
  expect(window.localStorage.getItem('namib.speed')).toBe('4')
})

it('heads for any destination and shows the plan in base camp', () => {
  render(<Cockpit backToCockpit />)
  fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), { target: { value: 'dune' } })
  expect(screen.getByRole('heading', { name: 'Elim Dune' })).toBeTruthy()
  fireEvent.click(screen.getAllByRole('radio')[0])
  prepare()
  click(/Start mission/)
  wait(2000)
  click(/Pause mission/)
  click('Base camp')
  expect(screen.getByText('None reported')).toBeTruthy()
  expect(screen.getByText('Dune trail')).toBeTruthy()
  fireEvent.click(screen.getByTitle('QrX16'))
  expect(screen.getByRole('heading', { name: 'QrX16' })).toBeTruthy()
  click('Back to mission')
  fireEvent.click(screen.getByTitle('Explorer'))
  expect(screen.getByRole('heading', { name: 'Explorer' })).toBeTruthy()
  expect(screen.getByText('Walking to Elim Dune')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Back to cockpit' }).getAttribute('href')).toBe('#/')
})

it('lets the scout be driven by hand and scan the way to any destination before leaving', () => {
  render(<Cockpit />)
  click('Manual')
  expect(window.localStorage.getItem('namib.scoutMode')).toBe('manual')
  expect(screen.getByRole('group', { name: 'Map clicks move' })).toBeTruthy()
  const scanTo = screen.getByRole('group', { name: 'Scan the way to' })
  fireEvent.click(within(scanTo).getByRole('button', { name: 'Sesriem Canyon' }))
  expect(dock().textContent).toContain('Scanning the way to Sesriem Canyon')
  wait(4000)

  // Found before departure: the route list now puts the safe way first and flags the road.
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
  key('Escape')
  expect(screen.getByRole('radio', { name: /^Gravel track,/ })).toBeTruthy()
  expect(screen.getAllByText('Possible snake').length).toBeGreaterThan(0)
  wait(20_000)

  clickMap()
  expect(dock().textContent).toContain('Scanning to the chosen point')
  click('Stop')
  expect(dock().textContent).toContain('Standing by')
  const clicks = screen.getByRole('group', { name: 'Map clicks move' })
  fireEvent.click(within(clicks).getByRole('button', { name: 'Explorer' }))
  clickMap()
  expect(screen.getByText('Routing through your point')).toBeTruthy()
  fireEvent.click(within(clicks).getByRole('button', { name: 'CH2019' }))
  fireEvent.click(screen.getByTitle('CH2019'))
  expect(screen.getByText('Manual', { selector: 'strong' })).toBeTruthy()
  click(/Open latest observation/)
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
  expect(screen.getByText(/Not on the explorer's route|Safest way/)).toBeTruthy()
  fireEvent.click(within(dock()).getByRole('button', { name: /Auto/ }))
  expect(screen.queryByRole('group', { name: 'Map clicks move' })).toBeNull()
})

it('routes the explorer through any track and lets them walk anywhere', () => {
  render(<Cockpit />)
  // Before departure, a click on the map makes the route go through that point.
  clickMap()
  expect(screen.getAllByText('Routing through your point').length).toBe(1)
  expect(screen.getByRole('radio', { name: /^Via your point|,/ })).toBeTruthy()
  click('Clear')
  expect(screen.queryByText('Routing through your point')).toBeNull()

  prepare()
  click(/Start mission/)
  wait(800)
  key('w')
  expect(screen.getByRole('button', { name: 'Free walk' }).getAttribute('aria-pressed')).toBe('true')
  clickMap(900, 300)
  expect(screen.getByRole('heading', { name: 'Chosen point' })).toBeTruthy()
  expect(screen.getByText(/Walking to the chosen point/)).toBeTruthy()
  click('Speed 4x')
  wait(40_000)
  expect(screen.getByText(/Waiting here/)).toBeTruthy()

  fireEvent.click(within(screen.getByRole('group', { name: 'Head for' })).getByRole('button', { name: 'Ridge viewpoint' }))
  expect(screen.getByText(/Walking to Ridge viewpoint/)).toBeTruthy()
  key('W')
  expect(screen.getByRole('button', { name: 'Follow route' }).getAttribute('aria-pressed')).toBe('true')
  clickMap(500, 500)
  expect(screen.getByText('Routing through your point')).toBeTruthy()
  click('Clear')
  fireEvent.click(screen.getByTitle('Explorer'))
  expect(screen.getByText('Follow route', { selector: 'strong' })).toBeTruthy()
})

it('answers keyboard shortcuts without stealing keys from form fields', () => {
  render(<Cockpit />)
  key('?')
  expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts list' })).toBeTruthy()
  key('Escape')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('Keyboard shortcuts')
  click('Keyboard shortcuts')

  key('m')
  expect(screen.getByRole('button', { name: /Manual/ }).getAttribute('aria-pressed')).toBe('true')
  key('M')
  expect(screen.getByRole('button', { name: /Auto/ }).getAttribute('aria-pressed')).toBe('true')
  key('m', screen.getByRole('combobox', { name: 'Destination' }))
  expect(screen.getByRole('button', { name: /Auto/ }).getAttribute('aria-pressed')).toBe('true')

  key(' ')
  expect(screen.queryByRole('progressbar')).toBeNull()
  prepare()
  key(' ', screen.getByRole('button', { name: 'Satellite' }))
  expect(screen.queryByRole('progressbar')).toBeNull()
  key(' ')
  expect(screen.getByRole('progressbar', { name: 'Mission progress' })).toBeTruthy()
  key('x')
  expect(screen.getByRole('button', { name: 'Speed 2x' }).getAttribute('aria-pressed')).toBe('true')
  key('r')
  key('f')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('true')
  key('S')
  wait(3000)
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
  click('View')
  click('Dismiss notification')
})

it('lets base camp and the field revisit the same observation', async () => {
  render(<Cockpit />)
  fireEvent.click(screen.getByRole('link', { name: 'Skip to mission controls' }))
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Mission controls' }))
  fireEvent.click(screen.getByTitle('CH2019'))
  expect(screen.getByText('−71 dBm')).toBeTruthy()
  expect(screen.getByText('Automatic')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Open latest observation/ })).toBeNull()
  click('Back to mission')

  prepare()
  click(/Start mission/)
  wait(4000)
  click('Base camp')
  expect(screen.getByText('1 unconfirmed')).toBeTruthy()
  click(/Possible snake · on your route/)
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()

  click('Field')
  fireEvent.click(screen.getByTitle('CH2019'))
  click(/Open latest observation/)
  await settle()
  expect(screen.getByText('2 receipts · 1 observation')).toBeTruthy()
  click('Back to mission')
  fireEvent.click(screen.getByTitle('Open Possible snake'))
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
})

it('switches basemaps and expands the phone map without changing the mission', () => {
  const { container } = render(<Cockpit />)
  expect(screen.getByRole('button', { name: 'Satellite' }).getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeTruthy()
  click('Streets')
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeTruthy()
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeNull()
  expect(window.localStorage.getItem('namib.basemap')).toBe('streets')
  click('Satellite')
  expect(screen.getByRole('link', { name: 'EOxCloudless' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: /Google Earth/ })).toBeNull()
  click('Expand map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeTruthy()
  click('Shrink map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Sesriem Canyon' })).toBeTruthy()
})

it('shows Google Earth imagery inside the map once a key is given', async () => {
  const fetch = mockFetch((url) => url.includes('createSession')
    ? { body: { session: 'session-1', expiry: '4102444800' } }
    : { body: { copyright: 'Imagery ©2026 Airbus' } })
  const { container } = render(<Cockpit />)

  click(/Google Earth/)
  const form = screen.getByRole('form', { name: 'Google Earth imagery' })
  expect(form).toBeTruthy()
  expect((screen.getByRole('button', { name: 'Use key' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.input(screen.getByLabelText('Google Maps API key'), { target: { value: ' AIza-test-key ' } })
  click('Use key')
  await act(async () => { await vi.advanceTimersByTimeAsync(400) })
  await act(async () => { await vi.advanceTimersByTimeAsync(400) })

  expect(fetch.mock.calls[0][0]).toBe('https://tile.googleapis.com/v1/createSession?key=AIza-test-key')
  expect(screen.getByRole('button', { name: /Google Earth/ }).getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('img[src*="tile.googleapis.com/v1/2dtiles/"]')).toBeTruthy()
  expect(container.querySelector('.namib-map-credit')?.textContent).toContain('Imagery ©2026 Airbus')
  expect(window.localStorage.getItem('namib.googleMapsKey')).toBe('AIza-test-key')

  click('Google Maps key settings')
  expect(screen.getByText('-key')).toBeTruthy()
  key('Escape')
  expect(screen.queryByRole('form', { name: 'Google Earth imagery' })).toBeNull()
  click('Google Maps key settings')
  click('Forget key')
  expect(window.localStorage.getItem('namib.googleMapsKey')).toBeNull()
  expect(screen.getByRole('button', { name: 'Satellite' }).getAttribute('aria-pressed')).toBe('true')
})

it('explains a refused Google key and falls back to the bundled imagery', async () => {
  window.localStorage.setItem('namib.googleMapsKey', 'bad-key')
  window.localStorage.setItem('namib.basemap', 'google')
  mockFetch(() => ({ status: 400, body: { error: { message: 'API key not valid.' } } }))
  render(<Cockpit />)
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  expect(screen.getByRole('alert').textContent).toContain('API key not valid.')
  expect(screen.getByRole('button', { name: 'Satellite' }).getAttribute('aria-pressed')).toBe('true')
  click('Close')
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps manual map navigation available while following on a narrow screen', () => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
  render(<Cockpit />)
  const map = screen.getByRole('region', { name: 'Interactive expedition map' })
  const follow = screen.getByRole('button', { name: 'Follow explorer' })

  click('Follow explorer')
  fireEvent.keyDown(map, { key: 'Tab' })
  expect(follow.getAttribute('aria-pressed')).toBe('true')
  fireEvent.keyDown(map, { key: 'ArrowRight' })
  expect(follow.getAttribute('aria-pressed')).toBe('false')

  click('Follow explorer')
  const left = { clientX: 130, clientY: 200 }
  const right = { clientX: 220, clientY: 200 }
  fireEvent.touchStart(map, { touches: [left] })
  expect(follow.getAttribute('aria-pressed')).toBe('true')
  fireEvent.touchStart(map, { touches: [left, right] })
  expect(follow.getAttribute('aria-pressed')).toBe('false')

  click('Follow explorer')
  click('Follow explorer')
  expect(follow.getAttribute('aria-pressed')).toBe('false')
})

it('does not invent receipts when the shared incident review is unavailable', async () => {
  mockFetch(() => ({ status: 503, body: { detail: 'unavailable' } }))
  render(<Cockpit />)
  prepare()
  click(/Start mission/)
  wait(4000)
  await settle()
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()
  expect(screen.getByText('Shared incident evidence could not be loaded.')).toBeTruthy()
  expect(screen.queryByText(/rx-001 · obs-001/)).toBeNull()
  expect(screen.getByRole('link', { name: /Open incident review · inc-001/ }).getAttribute('href')).toBe('/#/incidents/inc-001')
})

it('opens the field guide from the snake sighting and from the map', async () => {
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') } },
  })
  render(<Cockpit />)
  prepare()
  click(/Start mission/)
  wait(4000)
  await settle()

  click(/Field guide · Possible snake/)
  expect(screen.getByRole('dialog', { name: 'Serpent aperçu' })).toBeTruthy()
  click('Fermer le guide')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Possible snake' })).toBeTruthy()

  click('Open the field guide')
  click('Petite coupure')
  expect(screen.getByRole('heading', { name: 'Préparer le matériel' })).toBeTruthy()
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('brings the mission panel into view on a phone when a robot is chosen', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 700px)' }))
  render(<Cockpit />)
  const scrollIntoView = vi.fn()
  screen.getByRole('region', { name: 'Mission controls' }).scrollIntoView = scrollIntoView
  click(/^CH2019, Camera scout/)
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  expect(screen.getByText('−71 dBm')).toBeTruthy()
})
