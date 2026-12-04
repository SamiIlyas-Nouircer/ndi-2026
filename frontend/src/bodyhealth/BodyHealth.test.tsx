import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BodyHealth as State, Sos } from '../api'
import { bodyHealth, bodyHistory, bodyWeather, incident, serveApi, sos } from '../test/fixtures'
import { BodyHealth } from './BodyHealth'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const snakebite: State = {
  ...bodyHealth,
  risk: 'critical',
  scenario_id: 'snakebite',
  activity: 'repos',
  activity_score: 10,
  resp_rate_bpm: 23,
  zones: { ...bodyHealth.zones, jambe_g: 'critical' },
  structures: { shin_muscles_l: 'critical', lower_leg_l: 'critical' },
  incidents: [incident({ structures: ['shin_muscles_l', 'lower_leg_l'] })],
  escalation: { status: 'awaiting_confirmation', incident_id: 'INC-0001', remaining_s: 12, sos_id: null },
}

const unplugged: State = {
  ...bodyHealth,
  connected: false,
  resp_rate_bpm: null,
  resp_rate_status: 'unavailable',
  missing: ['heart_rate', 'body_temp', 'spo2', 'hydration'],
  metrics: bodyHealth.metrics.map((m) => ({ ...m, value: null, status: 'unavailable' })),
}

const json = (init?: RequestInit) => (init?.body ? JSON.parse(String(init.body)) : null)

function serveBody(start: State = bodyHealth, log: Sos[] = []) {
  let state = start
  const spy = serveApi({
    'GET /api/bodyhealth': () => ({ body: state }),
    'GET /api/bodyhealth/sos': () => ({ body: log }),
    'POST /api/bodyhealth/sensor': (init) => {
      state = json(init).connected ? bodyHealth : unplugged
      return { body: state }
    },
    'POST /api/v1/telemetry/custom': (init) => {
      const payload = json(init)
      state = payload.clear
        ? bodyHealth
        : {
            ...bodyHealth,
            custom_active: true,
            resp_rate_bpm: payload.resp_rate_bpm,
            resp_rate_status: 'critical',
            risk: 'critical',
          }
      return { body: state }
    },
    'POST /api/v1/reports': (init) => {
      const payload = json(init)
      state = {
        ...state,
        risk: payload.severity,
        structures: { ...state.structures, [payload.structure_keys[0]]: payload.severity },
        incidents: [
          incident({
            id: 'INC-0002',
            title: 'Symptôme ou blessure signalé',
            source: 'symptomes',
            structures: payload.structure_keys,
          }),
        ],
      }
      return { status: 201, body: state }
    },
    'POST /api/bodyhealth/scenario': (init) => {
      state = json(init).scenario_id === 'snakebite' ? snakebite : bodyHealth
      return { body: state }
    },
    'POST /api/v1/scenarios/random': () => {
      state = snakebite
      return { body: state }
    },
    'POST /api/v1/scenarios/auto': (init) => {
      state = { ...state, auto_simulation: json(init).enabled, next_scenario_in_s: json(init).enabled ? 25 : null }
      return { body: state }
    },
    'POST /api/bodyhealth/reset': () => {
      state = bodyHealth
      return { body: state }
    },
    'POST /api/bodyhealth/incidents/INC-0001/ack': () => {
      state = { ...state, incidents: [incident({ status: 'acknowledged' })], escalation: bodyHealth.escalation }
      return { body: state.incidents[0] }
    },
    'POST /api/bodyhealth/incidents/INC-0001/resolve': () => {
      state = { ...state, incidents: [], structures: {}, escalation: bodyHealth.escalation }
      return { body: incident() }
    },
    'POST /api/bodyhealth/sos': (init) => {
      const { incident_id } = json(init)
      const title = incident_id ? 'Morsure de serpent' : null
      const sent = sos({ id: `SOS-000${log.length + 1}`, trigger: 'manuel', incident_id, incident_title: title })
      log = [sent, ...log]
      return { status: 201, body: sent }
    },
    'POST /api/bodyhealth/sos/SOS-0001/ack': () => {
      log = log.map((s) => ({ ...s, acknowledged: true }))
      return { body: log[0] }
    },
  })
  const posted = (path: string) =>
    spy.mock.calls.filter(([url, init]) => url === path && init?.method === 'POST').map(([, init]) => json(init))
  return { posted }
}

describe('<BodyHealth />', () => {
  it('shows the BODYGUARD dashboard: header, 2x3 vitals, body, all-clear, inspector and SOS log tab', async () => {
    serveBody()
    render(<BodyHealth />)
    expect(await screen.findByRole('heading', { level: 1, name: 'bodyHealth' })).toBeTruthy()
    expect(screen.getByText('BODYGUARD')).toBeTruthy()
    expect(screen.getByText('Bracelet relié')).toBeTruthy()
    expect(screen.getByText('ATTENTION', { selector: '.bh-pill' })).toBeTruthy()
    expect(screen.getByText(/Sesriem \(-24.71, 15.39\)/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Retour au cockpit' }).getAttribute('href')).toBe('#/')
    expect(screen.getByText('125').closest('.bh-metric')?.className).toContain('st-warning')
    expect(screen.getByText('MARCHE')).toBeTruthy()
    expect(screen.getByText('71/100')).toBeTruthy()
    expect(screen.getByRole('img', { name: /Carte du corps/ }).getAttribute('aria-label')).toContain('Cœur : attention')
    expect(screen.getByText('Cœur · Attention')).toBeTruthy()
    expect(screen.getByText('Aucun incident médical')).toBeTruthy()
    expect(await screen.findByRole('button', { name: /Morsure de serpent/ })).toBeTruthy()
    expect(await screen.findByText('Chaleur extrême')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /Journal SOS/ }))
    expect(await screen.findByText('Aucun SOS ni escalade enregistré.')).toBeTruthy()
  })

  it('connects via EventSource SSE and falls back to polling on error', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const instances: Array<{ onopen?: () => void; onmessage?: (e: MessageEvent) => void; onerror?: () => void; close: () => void }> = []
    class MockEventSource {
      onopen?: () => void
      onmessage?: (e: MessageEvent) => void
      onerror?: () => void
      close = vi.fn()
    }
    vi.stubGlobal(
      'EventSource',
      vi.fn(function () {
        const es = new MockEventSource()
        instances.push(es)
        return es
      }),
    )
    let polledWeather = { ...bodyWeather, temp_c: 39 }
    serveApi({ 'GET /api/v1/weather/current': () => ({ body: polledWeather }) })
    render(<BodyHealth />)
    await screen.findByRole('heading', { level: 1, name: 'bodyHealth' })
    await screen.findByText('39°C')
    expect(instances).toHaveLength(1)
    const instance = instances[0]

    act(() => {
      instance.onopen?.()
      instance.onmessage?.({
        data: JSON.stringify({
          summary: { ...bodyHealth, resp_rate_bpm: 21 },
          history: bodyHistory,
          emergency_history: [
            {
              id: 'EVT-0001',
              at: '2026-12-03T12:00:00Z',
              kind: 'incident',
              title: 'Coup de chaleur',
              severity: 'warning',
              detail: 'Air chaud',
              lat: -24.7,
              lon: 15.38,
            },
          ],
          sos: [],
          weather: { ...bodyWeather, temp_c: 48 },
        }),
      } as MessageEvent)
    })
    expect(screen.getByText('Flux SSE')).toBeTruthy()
    expect(screen.getByText('21')).toBeTruthy()
    expect(screen.getByText('48°C')).toBeTruthy()

    act(() => {
      instance.onerror?.()
    })
    expect(instance.close).toHaveBeenCalled()
    expect(screen.getByText('En direct')).toBeTruthy()
    expect(screen.queryByText('48°C')).toBeNull()
    polledWeather = { ...bodyWeather, temp_c: 32, alerts: [] }
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    const weatherCard = within(screen.getByRole('region', { name: 'Météo' }))
    expect(weatherCard.getByText('32°C')).toBeTruthy()
    expect(weatherCard.getByText('Dégagé')).toBeTruthy()
  })

  it('opens the Inspector tab, searches 147 structures, selects one and opens Report modal', async () => {
    const { posted } = serveBody()
    render(<BodyHealth />)
    const search = await screen.findByLabelText('Rechercher une structure anatomique')
    fireEvent.input(search, { target: { value: 'knee_r' } })
    fireEvent.click(screen.getByRole('button', { name: /Genou \(D\)/ }))
    expect(screen.getByRole('heading', { level: 3, name: 'Genou (D)' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Signaler une blessure ici/ }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.input(within(dialog).getByPlaceholderText(/douleur au genou/i), { target: { value: 'Entorse genou droit' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer le signalement' }))

    await vi.waitFor(() => expect(posted('/api/v1/reports')).toHaveLength(1))
    expect(posted('/api/v1/reports')[0]).toMatchObject({
      symptom: 'Entorse genou droit',
      structure_keys: ['knee_r'],
    })
    expect(await screen.findByText('Signalement enregistré.')).toBeTruthy()
  })

  it('opens Custom Input telemetry modal and applies overrides', async () => {
    const { posted } = serveBody()
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: /Saisie/ }))
    const dialog = await screen.findByRole('dialog')
    const respInput = within(dialog).getByLabelText(/Fréq. resp./)
    fireEvent.input(respInput, { target: { value: '32' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Appliquer' }))

    await vi.waitFor(() => expect(posted('/api/v1/telemetry/custom')).toHaveLength(1))
    expect(posted('/api/v1/telemetry/custom')[0].resp_rate_bpm).toBe(32)
    expect(await screen.findByText('Constantes personnalisées appliquées.')).toBeTruthy()
  })

  it('runs a scenario: incident, countdown, body zone and first aid', async () => {
    const { posted } = serveBody()
    const { container } = render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: /Morsure de serpent/ }))

    const countdown = await screen.findByRole('alert')
    expect(within(countdown).getByText('12 s')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 3, name: 'Morsure de serpent' })).toBeTruthy()
    expect(screen.getByText('Comment surmonter cette blessure')).toBeTruthy()
    expect(screen.getByText('• JAMAIS inciser la morsure.')).toBeTruthy()
    expect(screen.getByText(/Alerter si/).parentElement?.textContent).toContain('gonflement rapide')
    expect(screen.getByText('scénario de démonstration')).toBeTruthy()
    expect(screen.getByText('En attente de réponse')).toBeTruthy()
    expect(container.querySelector('[data-zone="jambe_g"]')?.getAttribute('class')).toContain('zone-critical')
    expect(screen.getByText('Jambe gauche · Critique')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Morsure de serpent/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Scénario lancé.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }))
    expect(await screen.findByText('Aucun incident médical')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Réinitialiser' }))
    await vi.waitFor(() => expect(posted('/api/bodyhealth/reset')).toHaveLength(1))
    expect(posted('/api/bodyhealth/scenario')).toEqual([{ scenario_id: 'snakebite' }, { scenario_id: null }])
  })

  it('answers the countdown with « Je vais bien », then resolves the incident', async () => {
    const { posted } = serveBody(snakebite)
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'Je vais bien' }))
    expect(await screen.findByText(/acquitté$/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Acquitter' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Résoudre' }))
    expect(await screen.findByText('Aucun incident médical')).toBeTruthy()
    expect(posted('/api/bodyhealth/incidents/INC-0001/ack')).toHaveLength(1)
  })

  it('acknowledges from the incident card', async () => {
    const { posted } = serveBody(snakebite)
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'Acquitter' }))
    await vi.waitFor(() => expect(posted('/api/bodyhealth/incidents/INC-0001/ack')).toHaveLength(1))
  })

  it('sends the SOS for the incident from the countdown, and logs it', async () => {
    const { posted } = serveBody(snakebite)
    const { container } = render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer le SOS' }))
    expect(await screen.findByText('SOS transmis au QG Star Command.')).toBeTruthy()
    expect(posted('/api/bodyhealth/sos')).toEqual([{ incident_id: 'INC-0001' }])
    fireEvent.click(screen.getByRole('tab', { name: /Journal SOS/ }))
    expect(await screen.findByText('TRANSMIS')).toBeTruthy()
    expect(container.querySelector('.bh-receipt')?.textContent).toContain('-24.7057, 15.3886 · manuel')
  })

  it('sends a manual SOS from the header, then acknowledges it in the log', async () => {
    const { posted } = serveBody()
    const { container } = render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'SOS' }))
    fireEvent.click(screen.getByRole('tab', { name: /Journal SOS/ }))
    expect(await screen.findByText('SOS manuel')).toBeTruthy()
    expect(posted('/api/bodyhealth/sos')).toEqual([{ incident_id: null }])
    expect(container.querySelector('.bh-count-badge')?.className).toContain('unread')
    fireEvent.click(screen.getByRole('button', { name: 'Acquitter' }))
    expect(await screen.findByText('Vu')).toBeTruthy()
    expect(container.querySelector('.bh-count-badge')?.className).not.toContain('unread')
  })

  it('sends a manual SOS from the log panel too', async () => {
    const { posted } = serveBody(bodyHealth, [sos({ acknowledged: true })])
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('tab', { name: /Journal SOS/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer un SOS' }))
    await vi.waitFor(() => expect(posted('/api/bodyhealth/sos')).toHaveLength(1))
  })

  it('unplugs the wearable: dashes, never a number, then plugs it back', async () => {
    serveBody()
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'Déconnecter' }))
    expect(await screen.findByText('Déconnecté')).toBeTruthy()
    expect(screen.getAllByText('—')).toHaveLength(5)
    expect(screen.getByText('Bracelet déconnecté.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reconnecter' }))
    expect(await screen.findByText('Bracelet relié')).toBeTruthy()
  })

  it('flags partial telemetry and an escalated SOS', async () => {
    serveBody({
      ...snakebite,
      missing: ['spo2'],
      incidents: [incident({ source: 'capteurs' })],
      escalation: { status: 'escalated', incident_id: 'INC-0001', remaining_s: null, sos_id: 'SOS-0001' },
    })
    render(<BodyHealth />)
    expect(await screen.findByText('Télémétrie partielle')).toBeTruthy()
    expect(screen.getByText('SOS transmis')).toBeTruthy()
    expect(screen.getByText('capteurs du bracelet')).toBeTruthy()
  })

  it('switches to the trends chart and toggles its series', async () => {
    serveBody()
    const { container } = render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Tendances' }))
    expect(await screen.findByRole('img', { name: 'Tendances des constantes' })).toBeTruthy()
    const series = () => [...container.querySelectorAll('[data-series]')].map((p) => p.getAttribute('data-series'))
    expect(series()).toEqual(['heart_rate', 'spo2', 'hydration'])
    fireEvent.click(screen.getByRole('button', { name: 'Temp.' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pouls' }))
    expect(series()).toEqual(['spo2', 'body_temp', 'hydration'])
    expect(container.querySelector('[data-series="spo2"]')?.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+ L/)
    fireEvent.click(screen.getByRole('tab', { name: 'Scénarios' }))
    expect(await screen.findByRole('button', { name: 'Aléatoire' })).toBeTruthy()
  })

  it('triggers a random scenario and toggles automatic simulation', async () => {
    const { posted } = serveBody()
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'Aléatoire' }))
    await vi.waitFor(() => expect(posted('/api/v1/scenarios/random')).toHaveLength(1))
    expect(await screen.findByText('Scénario aléatoire lancé.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Auto :/ }))
    await vi.waitFor(() => expect(posted('/api/v1/scenarios/auto')).toEqual([{ enabled: true, interval_s: 25 }]))
    expect(await screen.findByText('Auto : ON (25 s)')).toBeTruthy()
  })

  it('waits for telemetry before drawing the chart', async () => {
    serveApi({ 'GET /api/bodyhealth/history': () => ({ body: [] }) })
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Tendances' }))
    expect(screen.getByText('En attente de mesures…')).toBeTruthy()
    for (const name of ['Pouls', 'SpO2', 'Hydra.']) fireEvent.click(screen.getByRole('button', { name }))
    expect(screen.getByText('En attente de mesures…')).toBeTruthy()
  })

  it('waits for the stream, then shows the error', async () => {
    serveApi({ 'GET /api/bodyhealth': () => ({ status: 502 }) })
    render(<BodyHealth />)
    expect(screen.getByText('Connexion au flux bodyHealth…')).toBeTruthy()
    expect(await screen.findByText('HTTP 502')).toBeTruthy()
  })

  it('keeps the last view when the API drops, and offers a retry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let up = true
    serveApi({ 'GET /api/bodyhealth': () => (up ? { body: bodyHealth } : { status: 503 }) })
    render(<BodyHealth />)
    await screen.findByText('125')
    up = false
    await vi.advanceTimersByTimeAsync(2_500)
    expect((await screen.findByRole('alert')).textContent).toContain('HTTP 503')
    expect(screen.getByText('Synchro…')).toBeTruthy()
    up = true
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(await screen.findByText('En direct')).toBeTruthy()
  })

  it('reports a failed action in a toast that fades away', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    serveApi({ 'POST /api/bodyhealth/sos': () => ({ status: 500 }) })
    render(<BodyHealth />)
    fireEvent.click(await screen.findByRole('button', { name: 'SOS' }))
    expect((await screen.findByRole('status')).textContent).toBe('HTTP 500')
    await vi.advanceTimersByTimeAsync(3_600)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
