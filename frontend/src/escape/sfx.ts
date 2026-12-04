// Console sounds, synthesised with Web Audio (no audio file to download).
import { seeded } from './random'

const rand = seeded(16)
let ctx: AudioContext | null = null
let muted = false

export const setMuted = (value: boolean) => {
  muted = value
}
export const isMuted = () => muted

function audio(): AudioContext | null {
  if (!ctx && typeof AudioContext !== 'undefined') ctx = new AudioContext()
  return ctx
}

function tone(freq: number, dur = 0.12, type: OscillatorType = 'square', vol = 0.04, delay = 0) {
  play(type, vol, delay, dur, (o, t) => o.frequency.setValueAtTime(freq, t))
}

function sweep(from: number, to: number, dur: number, vol = 0.05, type: OscillatorType = 'sawtooth') {
  play(type, vol, 0, dur, (o, t) => {
    o.frequency.setValueAtTime(from, t)
    o.frequency.exponentialRampToValueAtTime(to, t + dur)
  })
}

function play(type: OscillatorType, vol: number, delay: number, dur: number, shape: (o: OscillatorNode, t: number) => void) {
  const a = muted ? null : audio()
  if (!a) return
  try {
    const t = a.currentTime + delay
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = type
    shape(o, t)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(a.destination)
    o.start(t)
    o.stop(t + dur)
  } catch {
    // audio is a bonus: never break the game for it
  }
}

export const sfx = {
  siren() {
    for (let i = 0; i < 3; i++) {
      tone(880, 0.22, 'square', 0.03, i * 0.5)
      tone(620, 0.22, 'square', 0.03, i * 0.5 + 0.25)
    }
  },
  key: () => tone(1800 + rand() * 400, 0.015, 'square', 0.008),
  ok() {
    sweep(300, 1200, 0.35, 0.04, 'triangle')
    tone(1320, 0.25, 'sine', 0.05, 0.3)
  },
  err() {
    tone(150, 0.3, 'sawtooth', 0.06)
    tone(110, 0.35, 'sawtooth', 0.05, 0.12)
  },
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.25, 'triangle', 0.06, i * 0.13)),
  fail: () => sweep(400, 60, 1.4, 0.07),
}
