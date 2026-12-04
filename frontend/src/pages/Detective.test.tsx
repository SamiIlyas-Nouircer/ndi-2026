import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DetectiveAnalysis, DetectiveAudit, DetectiveDecision, SortieCheck } from '../api'
import { serveApi } from '../test/fixtures'
import { Detective } from './Detective'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const check = (weight: number, warnings: string[] = []): SortieCheck => ({
  ready: false,
  missing: [],
  low_battery: [],
  water_needed_l: 9,
  water_packed_l: 9,
  total_weight_kg: weight,
  max_weight_kg: 25,
  warnings,
})

// Shape returned by POST /api/detective/sortie/analyse for a radio read twice.
const analysis: DetectiveAnalysis = {
  input: { duration_h: 12, mode: 'pied', packed: ['radio', 'radio'], water_l: 9 },
  scans: [
    { position: 1, item_id: 'radio', name: 'Radio satellite', weight_kg: 0.9, flagged: true, excluded: false },
    { position: 2, item_id: 'radio', name: 'Radio satellite', weight_kg: 0.9, flagged: true, excluded: true },
  ],
  anomalies: [
    {
      rule_id: 'DD-SOR-01',
      rule_version: 'v1',
      type: 'doublon',
      certainty: 'prouvee',
      scans: [1, 2],
      message: '« Radio satellite » scanné 2 fois (scans 1, 2).',
      explanation: 'Un objet physique ne pèse qu’une fois.',
      fix: 'Garder le scan 1, retirer le scan 2.',
    },
  ],
  initial: check(10.8),
  corrected: check(9.9),
  corrected_input: { duration_h: 12, mode: 'pied', packed: ['radio'], water_l: 9 },
  effect: { weight_delta_kg: -0.9, ready_changed: false, warnings_removed: [] },
  rules: [{ id: 'DD-SOR-01', version: 'v1', name: 'Objet scanné plusieurs fois', limits: '' }],
}

const saved: DetectiveDecision = {
  id: 'd1',
  case: 'sortie',
  created_at: '2026-12-03T12:00:00Z',
  request: { input: analysis.input, choice: 'accept', reason: 'Une seule radio', author: 'Lina' },
  rules: [{ id: 'DD-SOR-01', version: 'v1' }],
  anomalies: [analysis.anomalies[0].message],
  initial: { total_weight_kg: 10.8, ready: false },
  retained: { total_weight_kg: 9.9, ready: false },
  previous: null,
  hash: 'a'.repeat(64),
}

async function scanRadioTwice() {
  render(<Detective />)
  const radio = await screen.findByRole('button', { name: 'Scanner : Radio satellite' })
  fireEvent.click(radio)
  fireEvent.click(radio)
}

async function analyse() {
  await scanRadioTwice()
  fireEvent.click(screen.getByRole('button', { name: 'Analyser les scans' }))
  await screen.findByText('1 anomalie(s) dans les scans')
}

function fillDecision(pin = 'desert-operator-pin-1234') {
  fireEvent.input(screen.getByLabelText('Votre nom'), { target: { value: 'Lina' } })
  fireEvent.input(screen.getByLabelText('Motif (obligatoire)'), { target: { value: 'Une seule radio' } })
  fireEvent.input(screen.getByLabelText('Code PIN du cockpit'), { target: { value: pin } })
}

describe('<Detective />', () => {
  it('sends the scans as read, duplicates included, and shows the server analysis', async () => {
    const spy = serveApi({ 'POST /api/detective/sortie/analyse': () => ({ body: analysis }) })
    await analyse()
    const sent = spy.mock.calls.find(([url]) => url === '/api/detective/sortie/analyse')?.[1]?.body
    expect(JSON.parse(String(sent))).toEqual({ duration_h: 12, mode: 'pied', water_l: 9, packed: ['radio', 'radio'] })
    expect(screen.getByText('10.8 kg')).toBeTruthy()
    expect(screen.getByText('9.9 kg')).toBeTruthy()
    expect(screen.getByText('« Radio satellite » scanné 2 fois (scans 1, 2).')).toBeTruthy()
    const rows = screen.getByRole('table', { name: 'Données sources' }).querySelectorAll('tbody tr')
    expect(rows[0].className).toBe('warn')
    expect(rows[1].className).toBe('warn dd-excluded')
  })

  it('sends the outing settings with the scans', async () => {
    const spy = serveApi({ 'POST /api/detective/sortie/analyse': () => ({ body: analysis }) })
    await scanRadioTwice()
    fireEvent.change(screen.getByLabelText('Durée (heures)'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Mode de sortie'), { target: { value: 'robot' } })
    fireEvent.change(screen.getByLabelText('Eau emportée (litres)'), { target: { value: '5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les scans' }))
    await screen.findByText('1 anomalie(s) dans les scans')
    const sent = spy.mock.calls.find(([url]) => url === '/api/detective/sortie/analyse')?.[1]?.body
    expect(JSON.parse(String(sent))).toEqual({ duration_h: 6, mode: 'robot', water_l: 5, packed: ['radio', 'radio'] })
  })

  it('removing a scan invalidates the previous analysis', async () => {
    serveApi({ 'POST /api/detective/sortie/analyse': () => ({ body: analysis }) })
    await analyse()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer le scan 2' }))
    expect(screen.queryByText('1 anomalie(s) dans les scans')).toBeNull()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('discards a slow analysis after its outing settings change', async () => {
    const request = serveApi()
    await scanRadioTwice()
    let resolveAnalysis!: (response: Response) => void
    request.mockImplementationOnce(() => new Promise((resolve) => { resolveAnalysis = resolve }))
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les scans' }))
    fireEvent.change(screen.getByLabelText('Eau emportée (litres)'), { target: { value: '5' } })
    await act(async () => { resolveAnalysis(new Response(JSON.stringify(analysis))) })
    expect(screen.queryByText('Votre décision')).toBeNull()
    expect(screen.queryByText('1 anomalie(s) dans les scans')).toBeNull()
  })

  it('a clean pack says so, without claiming the pack is complete', async () => {
    serveApi({
      'POST /api/detective/sortie/analyse': () => ({
        body: { ...analysis, anomalies: [], rules: [], corrected: analysis.initial },
      }),
    })
    await scanRadioTwice()
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les scans' }))
    expect(await screen.findByText('Aucune anomalie dans les scans')).toBeTruthy()
    expect(screen.getByText(/ne prouve pas que le sac est complet/)).toBeTruthy()
    expect(screen.queryByText('Votre décision')).toBeNull()
  })

  it('cannot decide without a name, a reason and the PIN', async () => {
    serveApi({ 'POST /api/detective/sortie/analyse': () => ({ body: analysis }) })
    await analyse()
    const accept = screen.getByRole('button', { name: 'Accepter la correction' }) as HTMLButtonElement
    expect(accept.disabled).toBe(true)
    fillDecision('')
    expect(accept.disabled).toBe(true)
    fillDecision()
    expect(accept.disabled).toBe(false)
  })

  it('shows the decision only once the server has recorded it, then the verified journal', async () => {
    const spy = serveApi({
      'POST /api/detective/sortie/analyse': () => ({ body: analysis }),
      'POST /api/detective/sortie/decisions': () => ({ status: 201, body: { decision: saved, replayed: false } }),
      'GET /api/detective/decisions': () => ({ body: [saved] }),
      'GET /api/detective/decisions/verify': () => ({
        body: { valid: true, count: 1, broken_at: null, reason: null },
      }),
    })
    await analyse()
    fillDecision()
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Décision enregistrée par le serveur')).toBeTruthy()
    expect(await screen.findByText(/Journal intact : 1 décision/)).toBeTruthy()
    const call = spy.mock.calls.find(([url]) => url === '/api/detective/sortie/decisions')?.[1]
    const headers = call?.headers as Record<string, string>
    expect(headers['X-Cockpit-Pin']).toBe('desert-operator-pin-1234')
    expect(headers['Idempotency-Key']).toMatch(/^dd-/)
    expect(JSON.parse(String(call?.body))).toMatchObject({ choice: 'accept', displayed_weight_kg: 10.8 })
  })

  it('retries with the same idempotency key, and explains a refusal', async () => {
    let n = 0
    const spy = serveApi({
      'POST /api/detective/sortie/analyse': () => ({ body: analysis }),
      'POST /api/detective/sortie/decisions': () => ({ status: ++n === 1 ? 403 : 409 }),
    })
    await analyse()
    fillDecision()
    const defer = screen.getByRole('button', { name: 'Laisser à vérifier' })
    fireEvent.click(defer)
    expect((await screen.findByRole('alert')).textContent).toBe('Code PIN refusé.')
    fireEvent.click(defer)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/relancez l’analyse/))
    const keys = spy.mock.calls
      .filter(([url]) => url === '/api/detective/sortie/decisions')
      .map(([, init]) => (init?.headers as Record<string, string> | undefined)?.['Idempotency-Key'])
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
    expect(screen.queryByText('Décision enregistrée par le serveur')).toBeNull()
  })

  it('shows an unexplained server error as is', async () => {
    serveApi({ 'POST /api/detective/sortie/analyse': () => ({ status: 500 }) })
    await scanRadioTwice()
    fireEvent.click(screen.getByRole('button', { name: 'Analyser les scans' }))
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 500')
  })

  it('reports an equipment loading error', async () => {
    serveApi({ 'GET /api/equipment': () => ({ status: 503 }) })
    render(<Detective />)
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 503')
  })

  it('audits the live cockpit data and drops a stale audit on error', async () => {
    const audit: DetectiveAudit = {
      read_at: '2026-12-03T12:00:00Z',
      anomalies: 1,
      results: [
        {
          rule_id: 'DD-POS-01',
          group: 'position',
          type: 'incoherent',
          status: 'anomalie',
          field: 'position.distance_to_camp_km',
          expected: '5.2 km',
          observed: '2.1 km',
          targets: [],
        },
        {
          rule_id: 'DD-VIT-01',
          group: 'signes_vitaux',
          type: 'incoherent',
          status: 'ok',
          field: 'vitals.*',
          expected: null,
          observed: 'spo2_pct=97',
          targets: [],
        },
      ],
    }
    let n = 0
    serveApi({ 'GET /api/detective/audit': () => (++n === 1 ? { body: audit } : { status: 500 }) })
    render(<Detective />)
    fireEvent.click(screen.getByRole('button', { name: 'Contrôler les données du cockpit' }))
    expect(await screen.findByText(/1 anomalie\(s\)/)).toBeTruthy()
    expect(screen.getByText(/Attendu 5.2 km/)).toBeTruthy()
    expect(screen.getByLabelText('conforme')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Relire' }))
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 500')
    expect(screen.queryByText(/Attendu 5.2 km/)).toBeNull()
  })

  it('reports a broken journal', async () => {
    serveApi({
      'POST /api/detective/sortie/analyse': () => ({ body: analysis }),
      'POST /api/detective/sortie/decisions': () => ({ body: { decision: saved, replayed: true } }),
      'GET /api/detective/decisions': () => ({ body: [saved] }),
      'GET /api/detective/decisions/verify': () => ({
        body: { valid: false, count: 1, broken_at: 'd1', reason: 'content' },
      }),
    })
    await analyse()
    fillDecision()
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Journal altéré à la décision d1.')).toBeTruthy()
  })

  it('says when the journal cannot be re-read after a recorded decision', async () => {
    serveApi({
      'POST /api/detective/sortie/analyse': () => ({ body: analysis }),
      'POST /api/detective/sortie/decisions': () => ({ status: 201, body: { decision: saved, replayed: false } }),
      'GET /api/detective/decisions': () => ({ status: 503 }),
    })
    await analyse()
    fillDecision()
    fireEvent.click(screen.getByRole('button', { name: 'Accepter la correction' }))
    expect(await screen.findByText('Décision enregistrée par le serveur')).toBeTruthy()
    expect(await screen.findByText('Journal illisible pour l’instant (HTTP 503).')).toBeTruthy()
  })
})
