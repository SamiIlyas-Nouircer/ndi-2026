import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escapeGame, fileServer, serveEscape, SOLUTION } from '../test/escape'

vi.mock('../bodyhealth/anatomy', () => ({ hasWebGL: () => false })) // 2D robot in jsdom
const sounds = vi.hoisted(() => ({ played: [] as string[] }))
vi.mock('./sfx', async (real) => {
  const mod = await real<typeof import('./sfx')>()
  const sfx = Object.fromEntries(Object.keys(mod.sfx).map((k) => [k, () => sounds.played.push(k)]))
  return { ...mod, sfx }
})

const { EscapeGame } = await import('./EscapeGame')

const tick = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
const flush = () => tick(0)
const out = () => document.querySelector('.esc-out')?.textContent ?? ''
const input = () => screen.getByRole('textbox') as HTMLInputElement

async function type(line: string) {
  fireEvent.input(input(), { target: { value: line } })
  fireEvent.keyDown(input(), { key: 'Enter' })
  await flush()
}

async function start(onClose = vi.fn(), onRecord = vi.fn()) {
  render(<EscapeGame onClose={onClose} onRecord={onRecord} />)
  fireEvent.click(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ }))
  await flush()
  return { onClose, onRecord }
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false })
  sounds.played.length = 0
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('<EscapeGame />', () => {
  it('rebuilds the robot puzzle by puzzle and ends on the debrief', async () => {
    const { state } = serveEscape(fileServer('message_qg.txt', 'Code = GXQH42'))
    const { onRecord } = await start()
    expect(document.body.classList.contains('esc-locked')).toBe(true)
    expect(sounds.played).toContain('siren')
    expect(out()).toContain('Le chrono démarre MAINTENANT')
    expect(screen.getByRole('timer').textContent).toBe('5:00')

    fireEvent.click(screen.getByRole('button', { name: 'cat message_qg.txt' }))
    await flush()
    expect(out()).toContain('Code = GXQH42')

    await type('login GXQH42')
    expect(out()).toContain('ACCÈS REFUSÉ')
    expect(sounds.played).toContain('err')
    expect(screen.getByRole('timer').textContent).toBe('4:50')

    for (const line of SOLUTION) await type(line)
    expect(state.game.status).toBe('won')
    expect(out()).toContain('NOYAU REDÉMARRÉ')
    expect(sounds.played).toEqual(expect.arrayContaining(['ok', 'win']))
    expect(document.querySelectorAll('.esc-2d .pt.broken')).toHaveLength(0)
    expect(screen.getByText('✓ MENACE NEUTRALISÉE')).toBeTruthy()

    await tick(2600)
    expect(screen.getByText('QrX16 est reconstruit !')).toBeTruthy()
    expect(screen.getByText('🏆 Nouveau record !')).toBeTruthy()
    expect(screen.getByLabelText('3 étoiles sur 3')).toBeTruthy()
    expect(screen.getByText('Leçon 0')).toBeTruthy()
    expect(onRecord).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /REJOUER/ }))
    expect(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ })).toBeTruthy()
  })

  it('counts down, warns at one minute and lets the server call the loss', async () => {
    const { state } = serveEscape()
    await start()
    await tick(240_000)
    expect(screen.getByRole('timer').textContent).toBe('1:00')
    expect(out()).toContain('hyperthermie')

    state.game = escapeGame(1, { status: 'failed', left_s: 0 })
    await tick(60_000)
    await flush()
    expect(out()).toContain('TEMPS ÉCOULÉ')
    expect(screen.getAllByText('✖ SYSTÈME PERDU')).toHaveLength(2) // banner + toast
    await tick(2600)
    expect(screen.getByText('Le virus a gagné…')).toBeTruthy()
    expect(screen.getByText(/1 module restauré sur 5/)).toBeTruthy()
    expect(screen.getAllByText('Module non atteint : rejouez pour le découvrir.')).toHaveLength(4)
  })

  it('reconciles expiry when the page resumes after timer callbacks were suspended', async () => {
    const { state } = serveEscape()
    await start()
    vi.setSystemTime(Date.now() + 310_000)
    state.game = escapeGame(0, { status: 'failed', left_s: 0 })
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(screen.getByRole('timer').textContent).toBe('0:00')
    expect(out()).toContain('TEMPS ÉCOULÉ')
    await tick(2600)
    expect(screen.getByText('Le virus a gagné…')).toBeTruthy()
  })

  it('stops polling and offers a replay when the game is missing', async () => {
    const game = escapeGame(0, { left_s: 1 })
    const startGame = vi.fn(() => ({ status: 201, body: game }))
    const checkResult = vi.fn(() => ({ status: 404 }))
    serveEscape({
      'POST /api/escape/games': startGame,
      [`GET /api/escape/games/${game.id}`]: checkResult,
    })
    await start()
    await tick(1000)
    await flush()
    expect(screen.getByRole('alert').textContent).toContain('ne retrouve plus cette partie')
    const replay = screen.getByRole('button', { name: /REJOUER/ })
    expect(document.activeElement).toBe(replay)
    await tick(10_000)
    expect(checkResult).toHaveBeenCalledTimes(1)
    fireEvent.click(replay)
    fireEvent.click(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ }))
    await flush()
    expect(startGame).toHaveBeenCalledTimes(2)
    expect(input().disabled).toBe(false)
  })

  it('retries failed and stalled result requests without restarting the countdown', async () => {
    const game = escapeGame(0, { left_s: 1 })
    let checks = 0
    const { spy } = serveEscape({
      'POST /api/escape/games': () => ({ status: 201, body: game }),
      [`GET /api/escape/games/${game.id}`]: () => {
        checks++
        return checks === 1 ? { status: 503 } : { body: escapeGame(0, { status: 'failed', left_s: 0 }) }
      },
    })
    await start()
    await tick(1000)
    await flush()
    expect(screen.getByRole('timer').textContent).toBe('0:00')
    expect(out()).toContain('Nouvelle tentative')
    expect(checks).toBe(1)

    const stalled = vi.fn((_url, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
    }))
    spy.mockImplementationOnce(stalled)
    await tick(2000)
    const signal = stalled.mock.calls[0][1]?.signal
    expect(signal?.aborted).toBe(false)
    await tick(5000)
    expect(signal?.aborted).toBe(true)
    await tick(2000)
    expect(checks).toBe(2)
    expect(out()).toContain('TEMPS ÉCOULÉ')
    await tick(10_000)
    expect(checks).toBe(2)
    expect(screen.getByText('Le virus a gagné…')).toBeTruthy()
  })

  it.each(['before', 'after'])('ignores an earlier command reply arriving %s the final result', async (replyTiming) => {
    const game = escapeGame(0, { left_s: 1 })
    let firstCheck = true
    const { spy } = serveEscape({
      'POST /api/escape/games': () => ({ status: 201, body: game }),
      [`GET /api/escape/games/${game.id}`]: () => {
        if (firstCheck && replyTiming === 'before') {
          firstCheck = false
          return { status: 503 }
        }
        return { body: escapeGame(0, { status: 'failed', left_s: 0 }) }
      },
    })
    await start()
    let resolveCommand!: (response: Response) => void
    spy.mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveCommand = resolve }))
    await type('login d')
    await tick(1000)
    await flush()
    expect(out()).toContain(replyTiming === 'before' ? 'Nouvelle tentative' : 'TEMPS ÉCOULÉ')

    resolveCommand(Response.json({
      outcome: 'solved', message: 'Ancienne réponse', penalty_s: 0, learn: null,
      game: escapeGame(1, { left_s: 1 }),
    }))
    await flush()
    expect(out()).not.toContain('Ancienne réponse')
    expect(screen.getByRole('timer').textContent).toBe('0:00')
    if (replyTiming === 'before') await tick(2000)
    expect(input().disabled).toBe(true)
    await tick(2600)
    expect(screen.getByText('Le virus a gagné…')).toBeTruthy()
  })

  it('cancels the in-flight result check when the console closes', async () => {
    const game = escapeGame(0, { left_s: 1 })
    const { spy } = serveEscape({
      'POST /api/escape/games': () => ({ status: 201, body: game }),
    })
    await start()
    const pending = vi.fn((_url, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
    }))
    spy.mockImplementationOnce(pending)
    await tick(1000)
    const signal = pending.mock.calls[0][1]?.signal
    expect(signal?.aborted).toBe(false)
    cleanup()
    await tick(10_000)
    expect(signal?.aborted).toBe(true)
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('asks before abandoning a running mission', async () => {
    const { spy } = serveEscape()
    const { onClose } = await start()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Quitter le mini-jeu' }))
    await flush()
    expect(onClose).not.toHaveBeenCalled()

    confirm.mockReturnValue(true)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await flush()
    expect(onClose).toHaveBeenCalled()
    expect(spy.mock.calls.some(([url]) => String(url).endsWith('/abandon'))).toBe(true)
  })

  it('closes from the intro without starting a game', () => {
    serveEscape()
    const onClose = vi.fn()
    render(<EscapeGame onClose={onClose} onRecord={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: /Fermer la console/ }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('says when the robot cannot be reached', async () => {
    serveEscape({ 'POST /api/escape/games': () => ({ status: 503 }) })
    await start()
    expect(screen.getByRole('alert').textContent).toContain('HTTP 503')
  })

  it('keeps the console usable when the link drops', async () => {
    serveEscape({ [`POST /api/escape/games/${escapeGame().id}/answer`]: () => ({ status: 500 }) })
    await start()
    await type('login X')
    expect(out()).toContain('Liaison perdue')
    await type('')
    expect(input().value).toBe('')
  })

  it('allows focus navigation in both directions alongside autocomplete', async () => {
    serveEscape()
    await start()
    expect(fireEvent.keyDown(input(), { key: 'Tab' })).toBe(true)

    fireEvent.input(input(), { target: { value: 'obj' } })
    expect(fireEvent.keyDown(input(), { key: 'Tab', shiftKey: true })).toBe(true)
    expect(input().value).toBe('obj')
    expect(fireEvent.keyDown(input(), { key: 'Tab' })).toBe(false)
    expect(input().value).toBe('objectif ')

    fireEvent.input(input(), { target: { value: 'zzz' } })
    expect(fireEvent.keyDown(input(), { key: 'Tab' })).toBe(true)
  })

  it('has a shell: history, completion, chips, clear and sound', async () => {
    serveEscape()
    await start()
    await type('scan')
    await type('ls')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('ls')
    fireEvent.keyDown(input(), { key: 'ArrowUp' })
    expect(input().value).toBe('scan')
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    fireEvent.keyDown(input(), { key: 'ArrowDown' })
    expect(input().value).toBe('')

    fireEvent.input(input(), { target: { value: 'obj' } })
    fireEvent.keyDown(input(), { key: 'Tab' })
    expect(input().value).toBe('objectif ')
    fireEvent.input(input(), { target: { value: 's' } })
    fireEvent.keyDown(input(), { key: 'Tab' })
    expect(out()).toContain('scan')
    fireEvent.keyDown(input(), { key: 'a' })
    expect(sounds.played).toContain('key')

    fireEvent.click(screen.getByRole('button', { name: 'login …' }))
    expect(input().value).toBe('login ')

    await type('son off')
    expect(screen.getByRole('button', { name: 'Activer le son' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Activer le son' }))
    expect(screen.getByRole('button', { name: 'Couper le son' })).toBeTruthy()

    fireEvent.submit(document.querySelector('form') as HTMLFormElement)
    await flush()
    await type('clear')
    expect(out()).toBe('')
  })
})
