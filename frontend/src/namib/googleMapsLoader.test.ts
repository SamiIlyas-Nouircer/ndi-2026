import { expect, it, vi } from 'vitest'
import { authFailureEvent, loadMaps } from './googleMapsLoader'

it('shares the SDK request, reports auth failures and retries a blocked script', async () => {
  const authListener = vi.fn()
  const callbacks = window as Window & { namibGoogleMapsReady?: () => void; gm_authFailure?: () => void }
  const sdk = () => document.head.querySelector<HTMLScriptElement>('script[src*="maps.googleapis.com/maps/api/js"]')
  window.addEventListener(authFailureEvent, authListener)
  try {
    const loading = loadMaps('test-key')
    expect(loadMaps('test-key')).toBe(loading)
    expect(new URL(sdk()!.src).searchParams.get('key')).toBe('test-key')
    callbacks.gm_authFailure?.()
    expect(authListener).toHaveBeenCalledOnce()

    const rejected = expect(loading).rejects.toThrow('could not be loaded')
    sdk()?.dispatchEvent(new Event('error'))
    await rejected
    expect(sdk()).toBeNull()
    expect(callbacks.namibGoogleMapsReady).toBeUndefined()

    const retry = loadMaps('test-key')
    expect(retry).not.toBe(loading)
    callbacks.namibGoogleMapsReady?.()
    await retry
    expect(callbacks.namibGoogleMapsReady).toBeUndefined()
  } finally {
    sdk()?.remove()
    window.removeEventListener(authFailureEvent, authListener)
    delete callbacks.gm_authFailure
  }
})
