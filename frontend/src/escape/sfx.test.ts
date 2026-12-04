import { afterEach, describe, expect, it, vi } from 'vitest'

const made = { oscillators: 0 }
class FakeAudio {
  currentTime = 0
  destination = {}
  createOscillator() {
    made.oscillators++
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }
    return { type: 'sine', frequency: param, connect: (g: unknown) => g, start: vi.fn(), stop: vi.fn() }
  }
  createGain() {
    return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: (d: unknown) => d }
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  made.oscillators = 0
})

describe('sfx', () => {
  it('plays every sound, and stays quiet when muted', async () => {
    vi.stubGlobal('AudioContext', FakeAudio)
    const { sfx, setMuted, isMuted } = await import('./sfx')
    for (const play of Object.values(sfx)) play()
    expect(made.oscillators).toBeGreaterThan(10)
    setMuted(true)
    expect(isMuted()).toBe(true)
    const before = made.oscillators
    sfx.win()
    expect(made.oscillators).toBe(before)
  })

  it('never breaks the game when audio fails or is missing', async () => {
    vi.stubGlobal(
      'AudioContext',
      class extends FakeAudio {
        createOscillator(): never {
          throw new Error('blocked')
        }
      },
    )
    const { sfx } = await import('./sfx')
    expect(() => sfx.err()).not.toThrow()
    vi.resetModules()
    vi.stubGlobal('AudioContext', undefined)
    const again = await import('./sfx')
    expect(() => again.sfx.ok()).not.toThrow()
  })
})
