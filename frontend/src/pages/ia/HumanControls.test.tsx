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

const typePin = (pin: string) => fireEvent.input(screen.getByLabelText('Cockpit PIN'), { target: { value: pin } })

const requestTo = (fetch: ReturnType<typeof serveApi>, path: string, method: string) =>
  fetch.mock.calls.find(([url, init]) => String(url) === path && init?.method === method)

describe('<HumanControls />', () => {
  it('cuts the link with the PIN typed by the person', async () => {
    const onChange = vi.fn()
    const fetch = serveApi({ 'POST /api/mcp/control/link': () => ({ body: { link_active: false } }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="https://namib.example/mcp" onChange={onChange} />)
    typePin('dunes-and-cactus-cockpit-pin')
    fireEvent.click(screen.getByRole('button', { name: 'Cut the AI link' }))
    expect(await screen.findByText(/Link cut: no AI/)).toBeTruthy()
    const call = requestTo(fetch, '/api/mcp/control/link', 'POST')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ active: false })
    const headers = (call?.[1]?.headers ?? {}) as Record<string, string>
    expect(headers['X-Cockpit-Pin']).toBe('dunes-and-cactus-cockpit-pin')
    expect(onChange).toHaveBeenCalled()
  })

  it('turns the link back on', async () => {
    serveApi({ 'POST /api/mcp/control/link': () => ({ body: { link_active: true } }) })
    render(<HumanControls linkActive={false} juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(screen.getByText('AI link cut')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Restore the link' }))
    expect(await screen.findByText('Link restored.')).toBeTruthy()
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
    expect(screen.getByText(/2 active keys\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Create a jury key' }))
    expect(await screen.findByText('jury_abc123')).toBeTruthy()
    expect(screen.getByText(/It will not be shown again/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copy the configuration with this key' }))
    expect(await screen.findByText('Configuration copied')).toBeTruthy()
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain('Bearer jury_abc123')
    fireEvent.click(screen.getByRole('button', { name: 'Revoke all' }))
    expect(await screen.findByText('2 jury keys revoked.')).toBeTruthy()
    expect(screen.queryByText('jury_abc123')).toBeNull()
  })

  it('reads well with a single key, and keeps going when the clipboard is refused', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('no'))) } })
    serveApi({
      'POST /api/mcp/control/jury-keys': () => ({ status: 201, body: { key: 'jury_x', expires_at: '2026-12-03T23:30:00Z' } }),
      'DELETE /api/mcp/control/jury-keys': () => ({ body: { revoked: 1 } }),
    })
    render(<HumanControls linkActive juryKeys={1} endpoint="/mcp" onChange={() => {}} />)
    expect(screen.getByText(/1 active key\./)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Create a jury key' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Copy the configuration with this key' }))
    expect(await screen.findByRole('button', { name: 'Copy the configuration with this key' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Revoke all' }))
    expect(await screen.findByText('1 jury key revoked.')).toBeTruthy()
  })

  it('replays the jury demo, once at a time', async () => {
    let calls = 0
    const fetch = serveApi({
      'POST /api/mcp/control/demo': () => (++calls === 1 ? { status: 202, body: { started: true } } : { status: 409 }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    typePin('dunes-and-cactus-cockpit-pin')
    fireEvent.click(screen.getByRole('button', { name: 'Replay the demo' }))
    expect(await screen.findByText(/Replay started/)).toBeTruthy()
    expect(requestTo(fetch, '/api/mcp/control/demo', 'POST')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Replay the demo' }))
    expect(await screen.findByText('A replay is already running.')).toBeTruthy()
  })

  it('audits the defences and shows each attack with what stopped it', async () => {
    const checks = [
      { attack: 'Make up a key', defence: 'key refused', held: true },
      { attack: 'Rewrite a line of the log', defence: 'detected', held: false },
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
    fireEvent.click(screen.getByRole('button', { name: 'Test the defences' }))
    expect(await screen.findByText('2 attacks launched, 2 repelled.')).toBeTruthy()
    expect(screen.getByText('key refused')).toBeTruthy()
    expect(container.querySelectorAll('.audit li.held')).toHaveLength(2)
    all = false
    fireEvent.click(screen.getByRole('button', { name: 'Test the defences' }))
    expect(await screen.findByText('Warning: 1 defence(s) did not hold.')).toBeTruthy()
    expect(container.querySelector('.audit li.failed')?.textContent).toContain('defence failed')
  })

  it('explains a brute-force lockout', async () => {
    serveApi({ 'POST /api/mcp/control/selftest': () => ({ status: 429 }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Test the defences' }))
    expect(await screen.findByText('Too many wrong codes: controls locked for 5 minutes.')).toBeTruthy()
  })

  it('offers the sealed log as a file', async () => {
    serveApi()
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    const link = await screen.findByRole('link', { name: 'Download the sealed log' })
    expect(link.getAttribute('href')).toBe('/api/mcp/activity/export')
  })

  it.each([
    [403, 'Refused: wrong cockpit PIN.'],
    [409, 'Already 10 active jury keys: revoke them first.'],
    [503, 'Unavailable: set a separate PIN on the server.'],
    [500, 'Failed: HTTP 500'],
  ])('explains a refused control (%i)', async (status, text) => {
    serveApi({ 'POST /api/mcp/control/jury-keys': () => ({ status }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Create a jury key' }))
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('shows that the log is sealed, or where it was altered', async () => {
    serveApi()
    const { unmount } = render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText(/Sealed log: 3 events checked/)).toBeTruthy()
    unmount()
    serveApi({
      'GET /api/mcp/activity/seal': () => ({ body: { intact: false, checked: 3, head: 'x', broken_at: 2 } }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText('Log altered: the chain is broken at event 2.')).toBeTruthy()
  })

  it('reports a log whose end was cut', async () => {
    serveApi({
      'GET /api/mcp/activity/seal': () => ({ body: { intact: false, checked: 1, head: 'x', broken_at: -1 } }),
    })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} />)
    expect(await screen.findByText('Log altered: the chain is broken.')).toBeTruthy()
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
    expect(await screen.findByText('Link cut.')).toBeTruthy()
    expect(container.querySelector('.ridge.is-cut .ridge-barrier')).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-blocked')?.textContent).toContain('AI')
  })

  it('tells the page when the audit starts, ends or fails, so the model can show it', async () => {
    const told = vi.fn()
    serveApi({
      'POST /api/mcp/control/selftest': () => ({ body: { held: 2, total: 2, checks: [{ name: 'a', held: true, detail: '' }, { name: 'b', held: true, detail: '' }] } }),
    })
    const { unmount } = render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} onAudit={told} />)
    fireEvent.click(screen.getByRole('button', { name: 'Test the defences' }))
    await vi.waitFor(() => expect(told).toHaveBeenLastCalledWith({ running: false, held: 2, total: 2 }))
    expect(told).toHaveBeenNthCalledWith(1, { running: true })
    unmount()

    told.mockClear()
    serveApi({ 'POST /api/mcp/control/selftest': () => ({ status: 429 }) })
    render(<HumanControls linkActive juryKeys={0} endpoint="/mcp" onChange={() => {}} onAudit={told} />)
    fireEvent.click(screen.getByRole('button', { name: 'Test the defences' }))
    await vi.waitFor(() => expect(told).toHaveBeenLastCalledWith(null))
  })
})
