import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { alert, serveApi } from '../test/fixtures'
import { AlertBanner } from './AlertBanner'
import { EscapeGame } from '../escape/EscapeGame'
import { serveEscape } from '../test/escape'

vi.mock('../bodyhealth/anatomy', () => ({ hasWebGL: () => false }))

beforeEach(() => {
  // jsdom does not implement the native dialog methods.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') } },
    close: { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') } },
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function stubVibrate() {
  const vibrate = vi.fn()
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  return vibrate
}
const banner = () => within(screen.getByRole('region', { name: 'Alertes actives' }))

describe('<AlertBanner />', () => {
  it('renders nothing without alerts', async () => {
    const spy = serveApi()
    const { container } = render(<AlertBanner />)
    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(container.innerHTML).toBe('')
  })

  it('takes the whole screen for a critical alert, rings once, and is acknowledged in one tap', async () => {
    const vibrate = stubVibrate()
    let active = [alert(1, { kind: 'heat_stroke', message: 'Coup de chaleur' }), alert(2, { severity: 'warning', message: 'Batterie QrX16' })]
    const spy = serveApi({
      'GET /api/alerts': () => ({ body: active }),
      'POST /api/alerts/1/ack': () => {
        active = active.filter((a) => a.id !== 1)
        return { body: { ...alert(1), acknowledged: true } }
      },
    })
    render(<AlertBanner />)
    const dialog = await screen.findByRole('alertdialog', { name: 'Coup de chaleur' })
    expect(dialog.matches('dialog[open]')).toBe(true)
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false)
    expect(within(dialog).getByText('🌡️')).toBeTruthy()
    expect(within(dialog).getByText('Alerte critique · CH2019')).toBeTruthy()
    const ack = within(dialog).getByRole('button', { name: "J'ai compris" })
    await waitFor(() => expect(document.activeElement).toBe(ack))
    expect(banner().getAllByRole('alert')[1].className).toContain('alert-warning')
    await waitFor(() => expect(vibrate).toHaveBeenCalledTimes(1))
    expect(vibrate).toHaveBeenCalledWith([300, 100, 300, 100, 300])

    fireEvent.click(ack)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(spy.mock.calls.some(([url, init]) => url === '/api/alerts/1/ack' && init?.method === 'POST')).toBe(true)
    expect(banner().getByText('Batterie QrX16')).toBeTruthy()
    expect(vibrate).toHaveBeenCalledTimes(1) // nothing new: no second ring
  })

  it('interrupts an active Escape game and restores the command input after acknowledgment', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const critical = alert(9, { kind: 'sandstorm', message: 'Tempête de sable' })
    let active: typeof critical[] = []
    serveEscape({
      'GET /api/alerts': () => ({ body: active }),
      'POST /api/alerts/9/ack': () => {
        active = []
        return { body: { ...critical, acknowledged: true } }
      },
    })
    render(<><AlertBanner /><EscapeGame onClose={vi.fn()} onRecord={vi.fn()} /></>)
    fireEvent.click(screen.getByRole('button', { name: /PRENDRE LE CONTRÔLE/ }))
    const input = await screen.findByRole('textbox')
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false))
    input.focus()

    active = [critical]
    await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
    const dialog = await screen.findByRole('alertdialog', { name: critical.message })
    expect(dialog).toBeInstanceOf(HTMLDialogElement)
    expect((dialog as HTMLDialogElement).open).toBe(true)
    const ack = within(dialog).getByRole('button', { name: "J'ai compris" })
    await waitFor(() => expect(document.activeElement).toBe(ack))
    expect(fireEvent(dialog, new Event('cancel', { cancelable: true }))).toBe(false)
    expect((dialog as HTMLDialogElement).open).toBe(true)

    fireEvent.click(ack)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(document.activeElement).toBe(input)
    expect((input as HTMLInputElement).disabled).toBe(false)
  })

  it('rings softly for a warning, without taking the screen', async () => {
    const vibrate = stubVibrate()
    serveApi({ 'GET /api/alerts': () => ({ body: [alert(3, { severity: 'warning', kind: 'robot_battery' })] }) })
    render(<AlertBanner />)
    expect(await screen.findByText('Alerte 3')).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await waitFor(() => expect(vibrate).toHaveBeenCalledWith([200]))
  })

  it('acknowledges from the banner too, with a generic icon for other kinds', async () => {
    let active = [alert(4, { kind: 'manual' })]
    serveApi({
      'GET /api/alerts': () => ({ body: active }),
      'POST /api/alerts/4/ack': () => {
        active = []
        return { body: alert(4) }
      },
    })
    render(<AlertBanner />)
    expect(within(await screen.findByRole('alertdialog')).getByText('⚠️')).toBeTruthy()
    fireEvent.click(banner().getByRole('button', { name: 'Acquitter : Alerte 4' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Alertes actives' })).toBeNull())
  })

  it('keeps the alert when acknowledging fails', async () => {
    serveApi({
      'GET /api/alerts': () => ({ body: [alert(7)] }),
      'POST /api/alerts/7/ack': () => ({ status: 503 }),
    })
    render(<AlertBanner />)
    fireEvent.click(await screen.findByRole('button', { name: 'Acquitter : Alerte 7' }))
    await new Promise((r) => setTimeout(r, 50))
    expect(banner().getByText('Alerte 7')).toBeTruthy()
    expect(screen.getByRole('alertdialog', { name: 'Alerte 7' })).toBeTruthy()
  })
})
