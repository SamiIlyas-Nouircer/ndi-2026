import type { Severity } from '../api'

// Sound + vibration for a new alert: three urgent beeps when critical, one soft beep otherwise.
// Browsers may block audio until the first tap: then only the vibration plays.
const PATTERN: Record<Severity, { beeps: number; hz: number; vibrate: number[] }> = {
  critical: { beeps: 3, hz: 880, vibrate: [300, 100, 300, 100, 300] },
  warning: { beeps: 1, hz: 660, vibrate: [200] },
  info: { beeps: 1, hz: 520, vibrate: [80] },
}
const BEEP_S = 0.16

type AudioCtor = typeof AudioContext
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  const Ctor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext) as
    | AudioCtor
    | undefined
  if (!Ctor) return null
  ctx ??= new Ctor()
  return ctx
}

export function alarm(severity: Severity) {
  const { beeps, hz, vibrate } = PATTERN[severity]
  if ('vibrate' in navigator) navigator.vibrate(vibrate)
  try {
    const ac = audio()
    if (!ac) return
    void ac.resume?.()?.catch(() => {})
    for (let i = 0; i < beeps; i++) {
      const start = ac.currentTime + i * BEEP_S * 1.6
      const osc = ac.createOscillator()
      const gain = ac.createGain()
      osc.type = 'square'
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.2, start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + BEEP_S)
      osc.connect(gain).connect(ac.destination)
      osc.start(start)
      osc.stop(start + BEEP_S)
    }
  } catch {
    /* no sound available: the vibration and the visual state still warn */
  }
}
