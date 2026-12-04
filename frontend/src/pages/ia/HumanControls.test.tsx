import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setPin } from '../../pin'
import { mcpActivity, mcpInfo, serveApi } from '../../test/fixtures'
import { Assistant } from '../Assistant'
import { HumanControls } from './HumanControls'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setPin('')
})

const typePin = (pin: string) => fireEvent.input(screen.getByLabelText('Code PIN du cockpit'), { target: { value: pin } })

const requestTo = (fetch: ReturnType<typeof serveApi>, path: string, method: string) =>
  fetch.mock.calls.find(([url, init]) => String(url) === path && init?.method === method)

describe('<HumanControls />', () => {
  it('cuts the link with the PIN typed by the person', async () => {
    const onChange = vi.fn()
    const fetch = serveApi({ 'POST /api/mcp/control/link': () => ({ body: { link_active: false } }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="https://namib.example/mcp" onChange={onChange} />)
    typePin('dunes-and-cactus-cockpit-pin')
    fireEvent.click(screen.getByRole('button', { name: 'Couper la liaison IA' }))
    expect(await screen.findByText(/Liaison coupée : plus aucune IA/)).toBeTruthy()
    const call = requestTo(fetch, '/api/mcp/control/link', 'POST')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ active: false })
    const headers = (call?.[1]?.headers ?? {}) as Record<string, string>
    expect(headers['X-Cockpit-Pin']).toBe('dunes-and-cactus-cockpit-pin')
    expect(onChange).toHaveBeenCalled()
  })

  it('turns the link back on', async () => {
    serveApi({ 'POST /api/mcp/control/link': () => ({ body: { link_active: true } }) })
    render(<HumanControls linkActive={false} juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(screen.getByText('Liaison IA coupée')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir la liaison' }))
    expect(await screen.findByText('Liaison rétablie.')).toBeTruthy()
  })

  it('creates a jury key, shows it once with a ready config, and revokes keys', async () => {
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    serveApi({
      'POST /api/mcp/control/jury-keys': () => ({
        status: 201,
        body: { key: 'jury_abc123', expires_at: '2026-12-03T23:30:00Z' },
      }),
      'DELETE /api/mcp/control/jury-keys': () => ({ body: { revoked: 2 } }),
    })
    render(<HumanControls linkActive juryKeys={2} endpoint="https://namib.example/mcp" onChange={() => {}} />)
    expect(screen.getByText(/2 clés actives\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Créer une clé jury' }))
    expect(await screen.findByText('jury_abc123')).toBeTruthy()
    expect(screen.getByText(/Elle ne sera plus affichée ensuite/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copier la configuration avec cette clé' }))
    expect(await screen.findByText('Configuration copiée')).toBeTruthy()
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain('Bearer jury_abc123')
    fireEvent.click(screen.getByRole('button', { name: 'Tout révoquer' }))
    expect(await screen.findByText('2 clés jury révoquées.')).toBeTruthy()
    expect(screen.queryByText('jury_abc123')).toBeNull()
  })

  it('reads well with a single key, and keeps going when the clipboard is refused', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('no'))) } })
    serveApi({
      'POST /api/mcp/control/jury-keys': () => ({ status: 201, body: { key: 'jury_x', expires_at: '2026-12-03T23:30:00Z' } }),
      'DELETE /api/mcp/control/jury-keys': () => ({ body: { revoked: 1 } }),
    })
    render(<HumanControls linkActive juryKeys={1} endpoint="/mcp" onChange={() => {}} />)
    expect(screen.getByText(/1 clé active\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Créer une clé jury' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copier la configuration avec cette clé' }))
    expect(await screen.findByRole('button', { name: 'Copier la configuration avec cette clé' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tout révoquer' }))
    expect(await screen.findByText('1 clé jury révoquée.')).toBeTruthy()
  })

  it('replays the jury demo, once at a time', async () => {
    let calls = 0
    const fetch = serveApi({
      'POST /api/mcp/control/demo': () => (++calls === 1 ? { status: 202, body: { started: true } } : { status: 409 }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    typePin('dunes-and-cactus-cockpit-pin')
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer la démo' }))
    expect(await screen.findByText(/Rediffusion lancée/)).toBeTruthy()
    expect(requestTo(fetch, '/api/mcp/control/demo', 'POST')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Rejouer la démo' }))
    expect(await screen.findByText('Une rediffusion est déjà en cours.')).toBeTruthy()
  })

  it('audits the defences and shows each attack with what stopped it', async () => {
    const checks = [
      { attack: 'Inventer une clé', defence: 'clé refusée', held: true },
      { attack: 'Réécrire une ligne du journal', defence: 'détectée', held: false },
    ]
    let all = true
    serveApi({
      'POST /api/mcp/control/selftest': () => ({
        body: all
          ? { held: 2, total: 2, checks: checks.map((c) => ({ ...c, held: true })) }
          : { held: 1, total: 2, checks },
      }),
    })
    const { container } = render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tester les défenses' }))
    expect(await screen.findByText('2 attaques lancées, 2 repoussées.')).toBeTruthy()
    expect(screen.getByText('clé refusée')).toBeTruthy()
    expect(container.querySelectorAll('.audit li.held')).toHaveLength(2)
    all = false
    fireEvent.click(screen.getByRole('button', { name: 'Tester les défenses' }))
    expect(await screen.findByText('Attention : 1 défense(s) n’ont pas tenu.')).toBeTruthy()
    expect(container.querySelector('.audit li.failed')?.textContent).toContain('défense en échec')
  })

  it('explains a brute-force lockout', async () => {
    serveApi({ 'POST /api/mcp/control/selftest': () => ({ status: 429 }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tester les défenses' }))
    expect(await screen.findByText('Trop de codes faux : contrôles bloqués 5 minutes.')).toBeTruthy()
  })

  it('offers the sealed log as a file', async () => {
    serveApi()
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    const link = await screen.findByRole('link', { name: 'Télécharger le journal scellé' })
    expect(link.getAttribute('href')).toBe('/api/mcp/activity/export')
  })

  it.each([
    [403, 'Refusé : code PIN du cockpit incorrect.'],
    [409, 'Déjà 10 clés jury actives : révoquez-les d’abord.'],
    [503, 'Indisponible : configurez un code PIN distinct sur le serveur.'],
    [500, 'Échec : HTTP 500'],
  ])('explains a refused control (%i)', async (status, text) => {
    serveApi({ 'POST /api/mcp/control/jury-keys': () => ({ status }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Créer une clé jury' }))
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('shows that the log is sealed, or where it was altered', async () => {
    serveApi()
    const { unmount } = render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText(/Journal scellé : 3 événements vérifiés/)).toBeTruthy()
    unmount()
    serveApi({
      'GET /api/mcp/activity/seal': () => ({ body: { intact: false, checked: 3, head: 'x', broken_at: 2 } }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText('Journal altéré : la chaîne est rompue à l’événement 2.')).toBeTruthy()
  })

  it('reports a log whose end was cut', async () => {
    serveApi({
      'GET /api/mcp/activity/seal': () => ({ body: { intact: false, checked: 1, head: 'x', broken_at: -1 } }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText('Journal altéré : la chaîne est rompue.')).toBeTruthy()
  })
})

describe('cut link on the line of defense', () => {
  it('puts a barrier on the trail and says so', async () => {
    serveApi({
      'GET /api/mcp/info': () => ({ body: { ...mcpInfo, link_active: false } }),
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [{ ...mcpActivity.events[0], outcome: 'liaison_coupee' }] },
      }),
    })
    const { container } = render(<Assistant />)
    expect(await screen.findByText('Liaison coupée.')).toBeTruthy()
    expect(container.querySelector('.ridge.is-cut .ridge-barrier')).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-blocked')?.textContent).toContain('IA')
  })
})
