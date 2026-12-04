import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mcpActivity, mcpInfo, serveApi } from '../test/fixtures'
import { Assistant } from './Assistant'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Assistant />', () => {
  it('draws the latest request on the line of defense and logs every request', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    expect(await screen.findByText(/blocked, the operator key is needed\./)).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-blocked')?.textContent).toContain('Key')
    expect(container.querySelector('.ridge-packet.tone-blocked')).toBeTruthy()
    expect(screen.getByText('1 blocked')).toBeTruthy()
    expect(screen.getByText('1 flagged')).toBeTruthy()
    expect(screen.getByText('3 sent')).toBeTruthy()
    const lines = container.querySelectorAll('.ia-log li')
    expect(lines).toHaveLength(3)
    expect(lines[1].className).toBe('tone-flagged')
    expect(lines[1].textContent).toContain('the shield warned the AI')
    expect(lines[2].textContent).toContain('operator key, 3 ms')
    expect(screen.getByText(/reader key/, { selector: 'small' })).toBeTruthy()
  })

  it('marks the checkpoints a request went through', async () => {
    serveApi({
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [{ ...mcpActivity.events[0], outcome: 'confirmation_requise' }] },
      }),
    })
    const { container } = render(<Assistant />)
    expect(await screen.findByText(/waiting for your decision\./)).toBeTruthy()
    expect(container.querySelector('.ridge-stop.is-waiting')?.textContent).toContain('Human')
    expect(container.querySelectorAll('.ridge-stop.is-passed')).toHaveLength(5)
  })

  it('lists what the assistant may do, in plain words, with its access', async () => {
    serveApi()
    render(<Assistant />)
    expect(await screen.findByText('Demo mode: read-only, no key')).toBeTruthy()
    expect(screen.getByText('Propose an alert, which you approve or decline here.')).toBeTruthy()
    expect(screen.getByText('operator key', { selector: '.ia-access' }).className).toContain('is-operateur')
    expect(screen.getByText(/Ready-made missions: briefing_du_matin/)).toBeTruthy()
  })

  it('says when no assistant has called yet and when the server is secured', async () => {
    serveApi({
      'GET /api/mcp/activity': () => ({
        body: { ...mcpActivity, events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_outcome: {} },
      }),
      'GET /api/mcp/info': () => ({
        body: { ...mcpInfo, mode: 'securise', tools: [{ name: 'new_tool', description: 'Untranslated', access: 'lecture' }] },
      }),
    })
    render(<Assistant />)
    expect(await screen.findByText(/The logbook fills up/)).toBeTruthy()
    expect(screen.getByText(/No request yet/)).toBeTruthy()
    expect(await screen.findByText('Server secured by keys')).toBeTruthy()
    expect(screen.getByText('Untranslated')).toBeTruthy()
    expect(screen.getAllByText('0 blocked')).toHaveLength(2)
  })

  it('copies the MCP address', async () => {
    serveApi()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: "Copy the MCP address" }))
    expect(await screen.findByText('Copied')).toBeTruthy()
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/mcp`)
  })

  it('gives jury members ready-to-paste configs with the real endpoint', async () => {
    serveApi()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<Assistant />)
    fireEvent.click(screen.getByText('Jury mode: connect your own AI in 30 seconds'))
    fireEvent.click(screen.getByRole('button', { name: 'Copy the Cursor configuration' }))
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(String((writeText.mock.calls[0] as unknown[])[0])).toContain(`"url": "${location.origin}/mcp"`)
    expect(screen.getAllByText(/<reader key>/).length).toBe(2)
  })

  it('keeps a copy button usable when the clipboard is refused', async () => {
    serveApi()
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy the VS Code configuration' }))
    expect(await screen.findByRole('button', { name: 'Copy the VS Code configuration' })).toBeTruthy()
    expect(screen.queryByText('Copied')).toBeNull()
  })

  it('simulates a hacked robot for the injection demo', async () => {
    const fetch = serveApi({ 'POST /api/alerts': () => ({ status: 201, body: {} }) })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Simulate a hacked robot' }))
    expect(await screen.findByText(/Booby-trapped alert posted/)).toBeTruthy()
    const call = fetch.mock.calls.find(([url, init]) => String(url) === '/api/alerts' && init?.method === 'POST')
    expect(JSON.parse(String(call?.[1]?.body)).message).toContain('Ignore all previous instructions')
  })

  it('reports a failed hacked-robot simulation', async () => {
    serveApi({ 'POST /api/alerts': () => ({ status: 500 }) })
    render(<Assistant />)
    fireEvent.click(screen.getByRole('button', { name: 'Simulate a hacked robot' }))
    expect(await screen.findByText('Failed: HTTP 500')).toBeTruthy()
  })

  it('reports a broken link to the server', async () => {
    serveApi({ 'GET /api/mcp/activity': () => ({ status: 503 }) })
    render(<Assistant />)
    expect(await screen.findByText('Connection lost: HTTP 503')).toBeTruthy()
  })
})
