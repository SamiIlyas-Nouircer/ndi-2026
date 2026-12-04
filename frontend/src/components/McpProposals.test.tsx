import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { proposals, serveApi } from '../test/fixtures'
import { McpProposals } from './McpProposals'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const decided = {
  ...proposals.actions[0],
  status: 'validee',
  decided_at: '2026-12-03T12:01:00Z',
  result_ref: '#7',
}

describe('<McpProposals />', () => {
  it('stays hidden as a banner when nothing waits', async () => {
    const fetch = serveApi()
    const { container } = render(<McpProposals variant="banner" />)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
  })

  it('lets a person validate a proposal', async () => {
    const fetch = serveApi({
      'GET /api/mcp/actions': () => ({ body: proposals }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ body: decided }),
    })
    render(<McpProposals variant="banner" />)
    expect(await screen.findByText(/\(critical, sandstorm\)/)).toBeTruthy()
    expect(screen.getByText(/A-1A2B3C, expires in \d+ min/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }))
    expect(await screen.findByText('A-1A2B3C approved #7')).toBeTruthy()
    const call = fetch.mock.calls.find(([url]) => String(url).includes('/decision'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ decision: 'valider' })
  })

  it('sends the PIN typed by the person and explains a wrong one', async () => {
    const fetch = serveApi({
      'GET /api/mcp/actions': () => ({ body: { ...proposals, pin_required: true } }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ status: 403 }),
    })
    render(<McpProposals variant="banner" />)
    fireEvent.input(await screen.findByLabelText('Cockpit PIN'), { target: { value: '0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(await screen.findByText('Refused: wrong cockpit PIN.')).toBeTruthy()
    const call = fetch.mock.calls.find(([url]) => String(url).includes('/decision'))
    const headers = (call?.[1]?.headers ?? {}) as Record<string, string>
    expect(headers['X-Cockpit-Pin']).toBe('0000')
  })

  it('takes the PIN typed in any other PIN field of the page, and fills every field with it', async () => {
    const fetch = serveApi({
      'GET /api/mcp/actions': () => ({ body: { ...proposals, pin_required: true } }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ body: decided }),
    })
    render(
      <div>
        <McpProposals variant="banner" />
        <McpProposals variant="page" />
      </div>,
    )
    await vi.waitFor(() => expect(screen.getAllByLabelText('Cockpit PIN')).toHaveLength(2))
    const [banner, page] = screen.getAllByLabelText('Cockpit PIN')
    fireEvent.input(page, { target: { value: 'typed-once-on-the-page' } })
    expect((banner as HTMLInputElement).value).toBe('typed-once-on-the-page')
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' })[0])
    await screen.findByText('A-1A2B3C approved #7')
    const call = fetch.mock.calls.find(([url]) => String(url).includes('/decision'))
    expect(((call?.[1]?.headers ?? {}) as Record<string, string>)['X-Cockpit-Pin']).toBe('typed-once-on-the-page')
    fireEvent.input(banner, { target: { value: '' } }) // the PIN lives in the page's memory only: leave it empty
  })

  it.each([
    [409, 'Already handled or expired.'],
    [429, 'Too many wrong codes: controls locked for 5 minutes.'],
    [500, 'Failed: HTTP 500'],
    [503, 'Approval unavailable: set a separate PIN on the server.'],
  ])('reports a failed decision (%i)', async (status, text) => {
    serveApi({
      'GET /api/mcp/actions': () => ({ body: proposals }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ status }),
    })
    render(<McpProposals variant="banner" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('shows waiting proposals and past decisions on the page', async () => {
    serveApi({
      'GET /api/mcp/actions': () => ({ body: proposals }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ body: { ...decided, status: 'refusee', result_ref: null } }),
    })
    render(<McpProposals variant="page" />)
    expect(await screen.findByText('Approved')).toBeTruthy()
    expect(screen.getByText(/\(warning, snake\)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }))
    expect(await screen.findByText('A-1A2B3C declined')).toBeTruthy()
  })

  it('says when there is nothing to validate', async () => {
    serveApi()
    render(<McpProposals variant="page" />)
    expect(screen.getByText('Looking for proposals…')).toBeTruthy()
    expect(await screen.findByText(/Nothing to approve/)).toBeTruthy()
  })
})
