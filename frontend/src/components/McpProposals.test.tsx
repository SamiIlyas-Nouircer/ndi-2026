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
    expect(await screen.findByText(/« tempête de sable »/)).toBeTruthy()
    expect(screen.getByText(/A-1A2B3C · expire dans \d+ min/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }))
    expect(await screen.findByText('A-1A2B3C validée #7')).toBeTruthy()
    const call = fetch.mock.calls.find(([url]) => String(url).includes('/decision'))
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ decision: 'valider' })
  })

  it('sends the PIN typed by the person and explains a wrong one', async () => {
    const fetch = serveApi({
      'GET /api/mcp/actions': () => ({ body: { ...proposals, pin_required: true } }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ status: 403 }),
    })
    render(<McpProposals variant="banner" />)
    fireEvent.input(await screen.findByLabelText('Code PIN du cockpit'), { target: { value: '0000' } })
    fireEvent.click(screen.getByRole('button', { name: 'Refuser' }))
    expect(await screen.findByText('Refusé : code PIN du cockpit incorrect.')).toBeTruthy()
    const call = fetch.mock.calls.find(([url]) => String(url).includes('/decision'))
    const headers = (call?.[1]?.headers ?? {}) as Record<string, string>
    expect(headers['X-Cockpit-Pin']).toBe('0000')
  })

  it.each([
    [409, 'Déjà traitée ou expirée.'],
    [429, 'Trop de codes faux : contrôles bloqués 5 minutes.'],
    [500, 'Échec : HTTP 500'],
    [503, 'Validation indisponible : configurez un code PIN distinct sur le serveur.'],
  ])('reports a failed decision (%i)', async (status, text) => {
    serveApi({
      'GET /api/mcp/actions': () => ({ body: proposals }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ status }),
    })
    render(<McpProposals variant="banner" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Valider' }))
    expect(await screen.findByText(text)).toBeTruthy()
  })

  it('shows waiting proposals and past decisions on the page', async () => {
    serveApi({
      'GET /api/mcp/actions': () => ({ body: proposals }),
      'POST /api/mcp/actions/A-1A2B3C/decision': () => ({ body: { ...decided, status: 'refusee', result_ref: null } }),
    })
    render(<McpProposals variant="page" />)
    expect(await screen.findByText('✅ validée')).toBeTruthy()
    expect(screen.getByText(/« serpent »/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Refuser' }))
    expect(await screen.findByText('A-1A2B3C refusée')).toBeTruthy()
  })

  it('says when there is nothing to validate', async () => {
    serveApi()
    render(<McpProposals variant="page" />)
    expect(screen.getByText('Recherche des propositions…')).toBeTruthy()
    expect(await screen.findByText(/Rien à valider/)).toBeTruthy()
  })
})
