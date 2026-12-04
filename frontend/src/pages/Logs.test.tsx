import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LogEntry } from '../api'
import { mockFetch } from '../test/fetch'
import { Logs } from './Logs'

const entry: LogEntry = {
  id: 1,
  time: '2026-12-03T20:00:00Z',
  level: 'ERROR',
  component: 'db',
  message: 'connexion perdue',
  request_id: 'req-42',
  attrs: { hint: 'vérifier la base' },
}
const stats = { total: 5, levels: { ERROR: 1, INFO: 4 }, error_components: { db: 1 } }

function serve(entries: LogEntry[] = [entry]) {
  return mockFetch((url) => {
    if (url.startsWith('/api/admin/logs/stats')) return { body: stats }
    if (url.startsWith('/api/debug/fail')) return { status: 500, body: {} }
    return { body: entries }
  })
}

const logCalls = (spy: ReturnType<typeof serve>) =>
  spy.mock.calls.map(([url]) => String(url)).filter((u) => u.startsWith('/api/admin/logs?'))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('<Logs />', () => {
  it('renders entries and stats', async () => {
    serve()
    render(<Logs />)
    expect(await screen.findByText('connexion perdue')).toBeTruthy()
    expect(screen.getByText('Total : 5')).toBeTruthy()
    expect(screen.getByText('INFO 4')).toBeTruthy()
  })

  it('shows the empty state', async () => {
    serve([])
    render(<Logs />)
    expect(await screen.findByText('Rien à signaler ☕')).toBeTruthy()
  })

  it('toggles the attributes of a row', async () => {
    serve()
    render(<Logs />)
    fireEvent.click(await screen.findByText('connexion perdue'))
    expect(screen.getByText(/vérifier la base/)).toBeTruthy()
    fireEvent.click(screen.getByText('connexion perdue'))
    expect(screen.queryByText(/vérifier la base/)).toBeNull()
  })

  it('filters by request id and drops to DEBUG when clicking a request', async () => {
    const spy = serve()
    render(<Logs />)
    fireEvent.click(await screen.findByRole('button', { name: 'req-42' }))
    await waitFor(() => expect(logCalls(spy).some((u) => u.includes('request_id=req-42') && u.includes('level=DEBUG'))).toBe(true))
    expect((screen.getByLabelText('Request ID') as HTMLInputElement).value).toBe('req-42')
  })

  it('filters by component from the stats and by text', async () => {
    const spy = serve()
    render(<Logs />)
    fireEvent.click(await screen.findByRole('button', { name: '⚠ db: 1' }))
    fireEvent.change(screen.getByLabelText('Texte'), { target: { value: 'perdue' } })
    fireEvent.change(screen.getByLabelText('Niveau min.'), { target: { value: 'ERROR' } })
    await waitFor(() =>
      expect(logCalls(spy).some((u) => u.includes('component=db') && u.includes('q=perdue') && u.includes('level=ERROR'))).toBe(true),
    )
  })

  it('submits manually entered component and request filters together', async () => {
    const spy = serve()
    render(<Logs />)
    await screen.findByText('connexion perdue')
    fireEvent.change(screen.getByLabelText('Composant'), { target: { value: 'http' } })
    fireEvent.change(screen.getByLabelText('Request ID'), { target: { value: 'another request' } })
    await waitFor(() =>
      expect(logCalls(spy).some((url) => {
        const params = new URLSearchParams(url.split('?')[1])
        return params.get('component') === 'http' && params.get('request_id') === 'another request'
      })).toBe(true),
    )
  })

  it('polls while live and stops when live is unchecked', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const spy = serve()
    render(<Logs />)
    await screen.findByText('connexion perdue')
    const before = logCalls(spy).length
    await vi.advanceTimersByTimeAsync(3100)
    expect(logCalls(spy).length).toBeGreaterThan(before)

    fireEvent.click(screen.getByLabelText('Live'))
    const paused = logCalls(spy).length
    await vi.advanceTimersByTimeAsync(9000)
    expect(logCalls(spy).length).toBe(paused)
  })

  it('keeps the last view when the server is down', async () => {
    let up = true
    mockFetch((url) => {
      if (!up) return { status: 502, body: {} }
      return { body: url.includes('stats') ? stats : [entry] }
    })
    render(<Logs />)
    await screen.findByText('connexion perdue')
    up = false
    fireEvent.change(screen.getByLabelText('Texte'), { target: { value: 'x' } })
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.getByText('connexion perdue')).toBeTruthy()
  })

  it('fires the demo failure endpoints without crashing', async () => {
    const spy = serve()
    render(<Logs />)
    await screen.findByText('connexion perdue')
    for (const name of ['Erreur API', 'Panne BDD', 'Panic']) fireEvent.click(screen.getByRole('button', { name }))
    await waitFor(() => {
      const fails = spy.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith('/api/debug/fail'))
      expect(fails).toEqual(['/api/debug/fail?kind=error', '/api/debug/fail?kind=db', '/api/debug/fail?kind=panic'])
    })
  })
})
