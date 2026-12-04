import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { escapeGame, serveEscape } from '../test/escape'

vi.mock('../bodyhealth/anatomy', () => ({ hasWebGL: () => false }))
const { Escape } = await import('./Escape')

const flush = () => act(() => new Promise((r) => setTimeout(r, 0)))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Escape />', () => {
  it('shows the record, opens the console and comes back', async () => {
    serveEscape({ 'GET /api/escape/record': () => ({ body: { score: 3120, stars: 2 } }) })
    render(<Escape />)
    await flush()
    expect(screen.getByText('Record : 3120 pts · ★★')).toBeTruthy()
    const launcher = screen.getByRole('button', { name: /Ouvrir la console/ })
    fireEvent.click(launcher)
    expect(screen.getByRole('dialog', { name: /Cyber Escape/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Fermer la console/ }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(launcher)
  })

  it('updates the record when a game beats it', async () => {
    serveEscape({ 'POST /api/escape/games': () => ({ status: 201, body: escapeGame(0, { record: { score: 900, stars: 1 } }) }) })
    render(<Escape />)
    await flush()
    expect(screen.getByText('Record : —')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir la console/ }))
    fireEvent.click(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ }))
    await flush()
    expect(screen.getByText('Record : 900 pts · ★')).toBeTruthy()
  })

  it('still works when the record cannot be read', async () => {
    serveEscape({ 'GET /api/escape/record': () => ({ status: 500 }) })
    render(<Escape />)
    await flush()
    expect(screen.getByText('Record : —')).toBeTruthy()
  })
})
