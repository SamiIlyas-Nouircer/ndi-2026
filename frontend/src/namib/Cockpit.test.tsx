import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { Map as LeafletMap, Marker, latLng } from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { IncidentView, MissionView } from '../api'
import { mockFetch } from '../test/fetch'
import { bodyHealth, hydrationWarning } from '../test/fixtures'
import { Cockpit } from './Cockpit'
import { FieldGuide } from './FieldGuide'
import { MissionCriticalAlert } from './MissionCriticalAlert'
import { actorPositions, canyon, routes, timing } from './mission'
import { scoutHazards } from './scoutHazards'

vi.mock('../bodyhealth/Anatomy3D', () => ({ Anatomy3D: () => <div>Vue anatomique</div> }))

vi.hoisted(() => {
  // Leaflet checks for SVG support when its module loads. jsdom implements the
  // SVG DOM but omits this browser capability method.
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', {
    configurable: true,
    value: () => ({}),
  })
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') } },
  })
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(820)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }))
}

function prepare() {
  for (const name of ['Water supply', 'Radio check', 'Route saved']) {
    fireEvent.click(screen.getByRole('checkbox', { name }))
  }
}

it('keeps the simulated reading and its event in a contextual guide draft', () => {
  const hydrationAlert = { id: 'sesriem-run:3', measurement_pct: 55, observed_at: '2026-12-03T14:26:14+02:00' }
  render(<FieldGuide initialArticle="hydratation" hydrationAlert={hydrationAlert} position={canyon} onClose={() => {}} />)
  expect(screen.getByText('55 %', { exact: true })).toBeTruthy()
  expect(screen.getByText('14:26:14').getAttribute('datetime')).toBe(hydrationAlert.observed_at)
  expect(screen.getByRole('img', { name: /consulte son bracelet/ }).getAttribute('src')).toMatch(/bracelet-sesriem\.webp$/)
  click('Préparer un message pour le QG')
  const draft = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Brouillon local' })
  expect(draft.value).toContain(`Événement ${hydrationAlert.id}`)
  click('Toutes les fiches')
  click('Petite coupure')
  expect(screen.queryByText('55 %', { exact: true })).toBeNull()
  expect(screen.queryByRole('textbox', { name: 'Brouillon local' })).toBeNull()
})

it('requires confirmation for a simulated SOS and keeps the alert available after a failure', async () => {
  vi.useRealTimers()
  let firstAttempt = true
  const event = { ...hydrationWarning, measurement_pct: 35, severity: 'critical' } as const
  const request = mockFetch((url) => {
    expect(url).toBe('/api/mission/events/sesriem-run%3A3/sos')
    if (firstAttempt) {
      firstAttempt = false
      return { status: 503 }
    }
    return { body: event }
  })
  const refresh = vi.fn(async () => {})
  const acknowledge = vi.fn()
  const props = { event, refresh, acknowledge }
  const alert = render(<MissionCriticalAlert {...props} sent={false} />)
  click('Préparer un SOS simulé')
  expect(request).not.toHaveBeenCalled()
  click('Revenir à l’alerte')
  click('Préparer un SOS simulé')
  click('Confirmer le SOS simulé')
  expect((await screen.findByRole('alert')).textContent).toMatch(/SOS indisponible/)
  click('Confirmer le SOS simulé')
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  alert.rerender(<MissionCriticalAlert {...props} sent />)
  expect(screen.getByRole('status').textContent).toMatch(/enregistré par Star Command/)
  click('Acquitter et revenir à la carte')
  expect(acknowledge).toHaveBeenCalledOnce()
})

it('joins a shared run, reads stale rover telemetry and acknowledges the wearable episode', async () => {
  vi.useRealTimers()
  const run: MissionView = {
    run_id: 'sesriem-run', mode: 'simulation', scenario: 'standard', status: 'running',
    elapsed_seconds: 20, duration_seconds: 34, track: routes['access-road'].points,
    devices: { QrX16: {
      reading: { position: canyon, observed_at: hydrationWarning.observed_at, reading: { battery_pct: 82, signal_dbm: -68, water_l: 4 } },
      received_at: hydrationWarning.received_at, age_seconds: 5, stale: true,
    } },
    events: [hydrationWarning], health: bodyHealth,
  }
  let active: MissionView | null = null
  mockFetch((url, request) => {
    if (url.startsWith('/api/mission/start')) active = run
    if (url.endsWith('/ack') && active) {
      active = { ...active, events: [{ ...hydrationWarning, acknowledged_at: hydrationWarning.received_at }] }
    }
    if (url.includes('/api/mission/pause') && active) {
      active = { ...active, status: url.endsWith('true') ? 'paused' : 'running' }
    }
    if (request?.method === 'DELETE') active = null
    return { body: active }
  })
  try {
    render(<Cockpit />)
    click('Démarrer la démo partagée')
    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^QrX16, Support rover, 82 percent battery/ }))
    expect(screen.getByText(/Dernière télémétrie il y a 5 s · Liaison perdue/)).toBeTruthy()
    expect(screen.getByText('4 L')).toBeTruthy()
    click('Voir Santé')
    expect(screen.getByText('Vue anatomique')).toBeTruthy()
    click('Acquitter')
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    click('Back to mission')
    click('Mettre en pause')
    fireEvent.click(await screen.findByRole('button', { name: 'Reprendre' }))
    expect(await screen.findByRole('button', { name: 'Mettre en pause' })).toBeTruthy()
    click('Terminer la démo')
    expect(await screen.findByRole('button', { name: 'Démarrer la démo partagée' })).toBeTruthy()
  } finally {
    sessionStorage.removeItem('namib-mission-run')
  }
})

const sharedIncident: IncidentView = {
  simulation: true,
  incident_id: 'inc-001',
  incident: {
    id: 'inc-001', kind: 'wildlife', robot_id: 'CH2019', summary: 'Possible snake sighting',
    observed_at: '2026-12-03T14:26:14+02:00', evidence_revision: 1, uncertainty: 'unconfirmed',
    displayed_count: 2, review_status: 'none', deep_link: '/#/incidents/inc-001',
  },
  evidence: {
    simulation: true, incident_id: 'inc-001', evidence_revision: 1, displayed_count: 2, received_count: 2,
    distinct_count: 1, duplicate_ids: ['rx-002'], calculation_rule: 'Both receipts use obs-001.',
    uncertainty: 'unconfirmed', review_status: 'none', deep_link: '/#/incidents/inc-001',
    receipts: [
      { id: 'rx-001', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:16+02:00', evidence_link: '/#/incidents/inc-001' },
      { id: 'rx-002', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:21+02:00', evidence_link: '/#/incidents/inc-001' },
    ],
  },
  draft: null,
  decision_status: 'none',
}

it('plays the field mission, records the scout alert and continues on the chosen alternate', async () => {
  mockFetch((url) => String(url).startsWith('/api/incidents/inc-001') ? { body: sharedIncident } : { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } })
  render(<Cockpit />)
  expect((screen.getByRole('button', { name: 'Start mission' }) as HTMLButtonElement).disabled).toBe(true)

  click('Zoom in')
  click('Zoom out')
  click('Recenter on route')
  click('Follow explorer')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('true')
  click('Zoom in')
  expect(screen.getByRole('button', { name: 'Follow explorer' }).getAttribute('aria-pressed')).toBe('false')
  click('Recenter on route')
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })

    expect(await screen.findByRole('link', { name: 'Open incident review · inc-001' })).toBeTruthy()
  click('Preview alternate route')
  expect(screen.getByRole('heading', { name: 'Preview alternate route' })).toBeTruthy()
  expect(screen.getByText('Alternate', { exact: true })).toBeTruthy()
  click('Keep current route')
  click('Preview alternate route')
  click('Use alternate route')
  expect(screen.getByText('Gravel track', { exact: true })).toBeTruthy()

  click('Resume mission')
  act(() => { vi.advanceTimersByTime(timing.arrival - timing.observation) })
  expect(screen.getByText('The explorer has reached the destination.')).toBeTruthy()
  click('Reset mission')
  expect((screen.getByRole('checkbox', { name: 'Water supply' }) as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByTitle('Open scout observation')).toBeNull()
})

it('shares the selected route and exposes both robots in base camp', () => {
  render(<Cockpit backToCockpit />)
  fireEvent.click(screen.getByRole('radio', { name: 'Gravel track, 12 minutes' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Destination' }), { target: { value: 'dune' } })
  expect(screen.getByRole('heading', { name: 'Elim Dune' })).toBeTruthy()
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })
  click('Pause mission')
  click('Base camp')
  expect(screen.getByText('None reported')).toBeTruthy()
  expect(screen.getByText('Dune trail')).toBeTruthy()
  fireEvent.click(screen.getByTitle('QrX16'))
  expect(screen.getByRole('heading', { name: 'QrX16' })).toBeTruthy()
  click('Back to mission')
  fireEvent.click(screen.getByTitle('Explorer'))
  expect(screen.getByRole('heading', { name: 'Explorer' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Back to cockpit' }).getAttribute('href')).toBe('#/')
})

it('switches basemaps and expands the phone map without changing the mission', () => {
  const { container } = render(<Cockpit />)
  expect(screen.getByRole('button', { name: 'Satellite' }).getAttribute('aria-pressed')).toBe('true')
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeTruthy()
  click('Streets')
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeTruthy()
  expect(container.querySelector('img[src="/namib/sesriem-satellite.jpg"]')).toBeNull()
  click('Satellite')
  expect(screen.getByRole('link', { name: 'EOxCloudless' })).toBeTruthy()
  expect(screen.getByRole('link', { name: /Google Earth/ }).getAttribute('href')).toMatch(/^https:\/\/earth\.google\.com\//)
  click('Expand map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeTruthy()
  click('Shrink map')
  expect(container.querySelector('.namib-map-shell.is-expanded')).toBeNull()
  expect(screen.getByRole('heading', { name: 'Sesriem Canyon' })).toBeTruthy()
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

it('lets base camp and the field revisit the same observation', async () => {
  mockFetch((url) => String(url).startsWith('/api/incidents/inc-001') ? { body: sharedIncident } : { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } })
  render(<Cockpit />)
  fireEvent.click(screen.getByRole('link', { name: 'Skip to mission controls' }))
  expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Mission controls' }))
  fireEvent.click(screen.getByTitle('CH2019'))
  expect(screen.getByText('−71 dBm')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Open latest observation' })).toBeNull()
  click('Back to mission')

  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })
  expect((await screen.findByRole('link', { name: 'Open incident review · inc-001' })).getAttribute('href')).toBe('/#/incidents/inc-001')
  fireEvent.click(screen.getByTitle('Open scout observation'))
  expect(await screen.findByRole('heading', { name: 'Possible snake sighting' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Open incident review · inc-001' }).getAttribute('href')).toBe('/#/incidents/inc-001')
  expect(screen.getByText(/rx-001 · obs-001 · 2026-12-03T14:26:16\+02:00/)).toBeTruthy()
  expect(screen.getByText(/rx-002 · obs-001 · 2026-12-03T14:26:21\+02:00/)).toBeTruthy()

  click('Field')
  fireEvent.click(screen.getByTitle('CH2019'))
  click('Open latest observation')
    expect(screen.getByText('2 receipts · 1 observation')).toBeTruthy()
  click('Back to mission')
  fireEvent.click(screen.getByTitle('Open scout observation'))
  expect(screen.getByRole('heading', { name: 'Possible snake sighting' })).toBeTruthy()
})

it('does not fall back to hard-coded receipts when the shared incident API is unavailable', async () => {
  mockFetch((url) => String(url).startsWith('/api/incidents/inc-001')
    ? { status: 503, body: { detail: 'unavailable' } }
    : { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } })
  render(<Cockpit />)
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })
  fireEvent.click(screen.getByTitle('Open scout observation'))
  expect(await screen.findByText('Shared incident evidence could not be loaded.')).toBeTruthy()
  expect(screen.queryByText(/rx-001 · obs-001/)).toBeNull()
})

it('starts a planned trip after a valid map pick and a new route check', () => {
  const view = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  const interactiveMap = view.mock.contexts[0] as LeafletMap
  prepare()
  click('Choisir sur la carte')

  act(() => { interactiveMap.fire('click', { latlng: latLng(-24.54, 15.85) }) })
  expect(screen.getByRole('alert').textContent).toContain('Aucun trajet')
  act(() => { interactiveMap.fire('click', { latlng: latLng(canyon) }) })
  expect(screen.getByRole('heading', { name: 'Point sur la carte' })).toBeTruthy()
  expect(interactiveMap.getContainer().classList.contains('leaflet-container')).toBe(true)
  fireEvent.click(screen.getByRole('radio', { name: /Moins exposé/ }))
  const routeSaved = screen.getByRole('checkbox', { name: 'Route saved' }) as HTMLInputElement
  expect(routeSaved.checked).toBe(false)
  fireEvent.click(routeSaved)
  click('Start mission')
  expect(screen.getByRole('progressbar', { name: 'Mission progress' })).toBeTruthy()
  act(() => { vi.advanceTimersByTime(timing.arrival) })
  expect(screen.getByText('The explorer has reached the destination.')).toBeTruthy()
})

it('previews, dispatches and stops rover commands independently of the expedition', () => {
  const view = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  fireEvent.click(screen.getByTitle('CH2019'))
  click('Explorer un point')
  expect((screen.getByRole('button', { name: 'Confirmer l’envoi' }) as HTMLButtonElement).disabled).toBe(true)
  act(() => { (view.mock.contexts[0] as LeafletMap).fire('click', { latlng: latLng(canyon) }) })
  expect(screen.getByText('Objectif')).toBeTruthy()
  click('Confirmer l’envoi')
  expect(screen.getByText('En route')).toBeTruthy()
  act(() => { vi.advanceTimersByTime(18080) })
  expect(screen.getByText('Point atteint')).toBeTruthy()
  click('Ronde autour de moi')
  click('Annuler')
  expect(screen.queryByRole('combobox', { name: 'Rayon de ronde' })).toBeNull()
  expect(screen.getByText('Point atteint')).toBeTruthy()
  click('Ronde autour de moi')
  fireEvent.change(screen.getByRole('combobox', { name: 'Rayon de ronde' }), { target: { value: '200' } })
  click('Confirmer l’envoi')
  expect(screen.getByText('En ronde')).toBeTruthy()
  click('Arrêter le robot')
  expect(screen.getByText('À l’arrêt')).toBeTruthy()
})

it('opens the incident guide, copies a simulation draft and returns to the observation', async () => {
  mockFetch((url) => String(url).startsWith('/api/incidents/inc-001') ? { body: sharedIncident } : { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } })
  const writeText = vi.fn().mockRejectedValueOnce(new Error('Clipboard permission denied')).mockResolvedValueOnce(undefined)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }))
  render(<Cockpit />)
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.observation) })

  click('Guide · Serpent aperçu')
  expect(screen.getByRole('dialog', { name: 'Serpent aperçu' })).toBeTruthy()
  click('Suivant')
  expect(screen.getByRole('heading', { name: 'Éviter le passage' })).toBeTruthy()
  click('Préparer un message pour le QG')
  expect((screen.getByRole('textbox', { name: 'Brouillon local' }) as HTMLTextAreaElement).value)
    .toMatch(/Simulation[\s\S]*Position de l’explorateur : -24\./)
  await act(async () => { click('Copier le message') })
  expect(screen.getByText(/copier manuellement/)).toBeTruthy()
  await act(async () => { click('Copier le message') })
  expect(screen.getByText('Brouillon copié.')).toBeTruthy()
  expect(writeText).toHaveBeenCalledTimes(2)
  click('Précédent')
  expect(screen.getByRole('heading', { name: 'Vérifier le signalement à distance' })).toBeTruthy()
  click('Toutes les fiches')
  expect(screen.queryByRole('textbox', { name: 'Brouillon local' })).toBeNull()
  click('Fermer le guide')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(await screen.findByRole('heading', { name: 'Possible snake sighting' })).toBeTruthy()

  click('Ouvrir le guide de terrain')
  click('Petite coupure')
  expect(screen.getByRole('heading', { name: 'Préparer le matériel' })).toBeTruthy()
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('lets a phone user choose an off-track point and send a rover to the same destination', () => {
  const scrollIntoView = vi.fn()
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 700px)' }))
  const setView = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  const map = setView.mock.contexts[0] as LeafletMap
  const shell = document.getElementById('namib-expedition-map')!
  shell.scrollIntoView = scrollIntoView
  fireEvent.click(screen.getByRole('checkbox', { name: 'Exploration libre hors piste' }))
  click('Choisir une destination sur la carte')
  expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  act(() => { map.fire('click', { latlng: latLng(-24.54, 15.85) }) })
  expect(screen.getByText('Hors piste simulé')).toBeTruthy()
  expect(screen.getByText('Trajet direct simulé. Terrain et dangers non évalués.')).toBeTruthy()
  fireEvent.click(screen.getByTitle('QrX16'))
  click('Même destination')
  expect(screen.getByText('-24.5400, 15.8500')).toBeTruthy()
  click('Confirmer l’envoi')
  expect(screen.getByText('En route')).toBeTruthy()
})

it.each([scoutHazards[0], scoutHazards[4]])('reports $id once and opens the simulated observation details', (hazard) => {
  const setView = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  const map = setView.mock.contexts[0] as LeafletMap
  click('CH2019, Camera scout, 74 percent battery')
  click('Explorer un point')
  act(() => { map.fire('click', { latlng: latLng(hazard.position) }) })
  click('Confirmer l’envoi')
  act(() => { vi.advanceTimersByTime(20_000) })
  fireEvent.click(screen.getByRole('button', { name: /signalement/ }))
  expect(screen.getByRole('heading', { name: 'Signalements du robot' })).toBeTruthy()
  expect(screen.getAllByText(hazard.detail)).toHaveLength(1)
})

it('moves the explorer directly to the replay position when reduced motion is enabled', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
  const view = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  const map = view.mock.contexts[0] as LeafletMap
  const actors: Marker[] = []
  map.eachLayer((layer) => {
    if (layer instanceof Marker && layer.options.title === 'Explorer') actors.push(layer)
  })
  expect(actors).toHaveLength(1)
  expect(actors[0].getLatLng().equals(latLng(actorPositions('access-road', 0, false).explorer))).toBe(true)

  act(() => { map.fire('click', { latlng: latLng(canyon) }) })
  expect(screen.getByRole('heading', { name: 'Sesriem Canyon' })).toBeTruthy()
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.tick * 3) })
  const expected = actorPositions('access-road', timing.tick * 3, false).explorer
  expect(actors[0].getLatLng().equals(latLng(expected))).toBe(true)
})

it('keeps the explorer position when changing destination during a paused walk', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
  const views = vi.spyOn(LeafletMap.prototype, 'setView')
  render(<Cockpit />)
  const map = views.mock.contexts[0] as LeafletMap
  const markers: Marker[] = []
  map.eachLayer((layer) => {
    if (layer instanceof Marker && layer.options.title === 'Explorer') markers.push(layer)
  })
  const [explorer] = markers
  prepare()
  click('Start mission')
  act(() => { vi.advanceTimersByTime(timing.tick * 10) })
  click('Pause mission')
  const position = explorer.getLatLng()
  click('Changer de destination')
  act(() => { map.fire('click', { latlng: latLng(canyon) }) })
  expect(explorer.getLatLng().equals(position)).toBe(true)
  expect(screen.getByText('Nouvel itinéraire depuis votre position.')).toBeTruthy()
  click('Resume mission')
  act(() => { vi.advanceTimersByTime(timing.tick * 2) })
  expect(explorer.getLatLng().equals(position)).toBe(false)
})

it('scans the remaining route and shows mapped coverage without moving the explorer', () => {
  render(<Cockpit />)
  click('CH2019, Camera scout, 74 percent battery')
  click('Scanner le trajet restant')
  const coverage = screen.getByRole<HTMLProgressElement>('progressbar', { name: 'Couverture du scan' })
  expect(coverage.value).toBe(0)
  act(() => { vi.advanceTimersByTime(15_000) })
  expect(screen.getByText('Scanné par CH2019')).toBeTruthy()
  expect(coverage.value).toBeGreaterThan(0)
  click('Back to mission')
  expect(screen.getByRole('button', { name: 'Start mission' })).toBeTruthy()
})
