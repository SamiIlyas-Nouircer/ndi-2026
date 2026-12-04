import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A minimal Web Audio double: records the tones that were scheduled.
class FakeAudio {
  static made = 0
  currentTime = 10
  destination = {}
  tones: { hz: number; start: number }[] = []
  resume = vi.fn(() => Promise.resolve())
  constructor() {
    FakeAudio.made++
  }
  createOscillator() {
    const tone = { type: '', frequency: { value: 0 }, connect: (n: unknown) => n, start: (t: number) => this.tones.push({ hz: tone.frequency.value, start: t }), stop: vi.fn() }
    return tone
  }
  createGain() {
    const ramp = vi.fn()
    return { gain: { setValueAtTime: ramp, exponentialRampToValueAtTime: ramp }, connect: (n: unknown) => n }
  }
}

const load = async () => (await import('./alarm')).alarm

describe('alarm', () => {
  beforeEach(() => {
    vi.resetModules()
    FakeAudio.made = 0
    Object.defineProperty(navigator, 'vibrate', { value: vi.fn(), configurable: true })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('beeps three times for a critical alert, once otherwise, and reuses its audio context', async () => {
    let audio: FakeAudio | undefined
    vi.stubGlobal(
      'AudioContext',
      class extends FakeAudio {
        constructor() {
          super()
          audio = this // eslint-disable-line @typescript-eslint/no-this-alias
        }
      },
    )
    const alarm = await load()
    alarm('critical')
    expect(audio!.tones.map((t) => t.hz)).toEqual([880, 880, 880])
    expect(audio!.tones[1].start).toBeGreaterThan(audio!.tones[0].start)
    alarm('info')
    expect(audio!.tones.at(-1)).toMatchObject({ hz: 520 })
    expect(FakeAudio.made).toBe(1)
    expect(navigator.vibrate).toHaveBeenLastCalledWith([80])
  })

  it('falls back to the prefixed constructor, or to vibration alone', async () => {
    vi.stubGlobal('AudioContext', undefined)
    vi.stubGlobal('webkitAudioContext', FakeAudio)
    ;(await load())('warning')
    expect(FakeAudio.made).toBe(1)

    vi.resetModules()
    vi.stubGlobal('webkitAudioContext', undefined)
    ;(await load())('warning')
    expect(navigator.vibrate).toHaveBeenLastCalledWith([200])
  })

  it('stays silent when the browser refuses audio', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('blocked')
        }
      },
    )
    expect(() => void load().then((alarm) => alarm('critical'))).not.toThrow()
    ;(await load())('critical')
    expect(navigator.vibrate).toHaveBeenCalled()
  })

  it('keeps vibration available when audio resume is rejected', async () => {
    vi.stubGlobal('AudioContext', class extends FakeAudio {
      resume = vi.fn(async () => { throw new Error('autoplay blocked') })
    })
    ;(await load())('warning')
    await Promise.resolve()
    expect(navigator.vibrate).toHaveBeenLastCalledWith([200])
  })
})
