import { describe, expect, it } from 'vitest'
import type { McpEvent, McpOutcome } from '../../api'
import { arrivals, count, endsAt, journey, STOPS, stopIndex, tally } from './gates'

const ALL: McpOutcome[] = [
  'ok',
  'connexion',
  'confirmation_requise',
  'confirme',
  'annule',
  'injection_neutralisee',
  'erreur',
  'arguments_invalides',
  'refuse',
  'non_authentifie',
  'origine_bloquee',
  'trop_de_requetes',
  'liaison_coupee',
]

describe('line of defense', () => {
  it('sends every outcome to a checkpoint, in path order', () => {
    expect(STOPS.map((s) => s.id)).toEqual(['ia', 'cle', 'origine', 'format', 'bouclier', 'humain', 'cockpit'])
    for (const outcome of ALL) {
      const j = journey(outcome)
      expect(stopIndex(j.stop)).toBeGreaterThanOrEqual(outcome === 'liaison_coupee' ? 0 : 1)
      expect(j.sentence.length).toBeGreaterThan(5)
    }
  })

  it('stops refusals where the server stops them', () => {
    expect(journey('non_authentifie').stop).toBe('cle')
    expect(journey('refuse').stop).toBe('cle')
    expect(journey('trop_de_requetes').stop).toBe('origine')
    expect(journey('arguments_invalides').stop).toBe('format')
    expect(journey('confirmation_requise')).toMatchObject({ stop: 'humain', tone: 'waiting' })
    expect(journey('injection_neutralisee')).toMatchObject({ stop: 'cockpit', flagged: 'bouclier' })
  })

  it('counts per checkpoint, with singular and plural', () => {
    const counts = { ok: 3, confirme: 1, refuse: 1, non_authentifie: 2, injection_neutralisee: 1 }
    expect(tally('ia', counts)).toBe('8 sent')
    expect(tally('cle', counts)).toBe('3 blocked')
    expect(tally('origine', counts)).toBe('0 blocked')
    expect(tally('bouclier', counts)).toBe('1 flagged')
    expect(tally('humain', counts)).toBe('0 proposals')
    expect(tally('cockpit', counts)).toBe('5 delivered')
  })

  it('tells which requests a checkpoint stopped or flagged', () => {
    expect(endsAt('refuse', 'cle')).toBe(true)
    expect(endsAt('refuse', 'humain')).toBe(false)
    expect(endsAt('injection_neutralisee', 'bouclier')).toBe(true)
    expect(endsAt('injection_neutralisee', 'cockpit')).toBe(true)
    expect(endsAt('ok', 'ia')).toBe(true)
  })
})

describe('the requests that run along the track', () => {
  const event = (id: number, outcome: McpEvent['outcome']): McpEvent => ({ id, at: '', name: 'x', caller: 'ia', outcome, duration_ms: 1, detail: null })
  const feed = [event(5, 'liaison_coupee'), event(4, 'injection_neutralisee'), event(3, 'refuse'), event(2, 'ok')]

  it('counts what each checkpoint has seen', () => {
    const seen = { ok: 3, refuse: 1, non_authentifie: 2 }
    expect(count('ia', seen)).toBe(6)
    expect(count('cle', seen)).toBe(3)
    expect(count('bouclier', seen)).toBe(0)
    expect(count('cockpit', seen)).toBe(3)
  })

  it('replays only the latest request on arrival', () => {
    expect(arrivals([], null)).toEqual([])
    expect(arrivals(feed, null)).toEqual([{ id: 5, to: 0, tone: 'blocked', wait: 0 }])
  })

  it('then sends what is new in the activity feed, oldest first, one behind the other', () => {
    expect(arrivals(feed, 5)).toEqual([])
    const news = arrivals(feed, 2)
    expect(news.map((p) => p.id)).toEqual([3, 4, 5])
    expect(news.map((p) => p.tone)).toEqual(['blocked', 'flagged', 'blocked'])
    expect(news[0].to).toBeCloseTo(1 / 6, 9) // stopped at « Key »
    expect(news[1].to).toBe(1) // all the way to the cockpit
    expect(news[2].to).toBe(0) // the link is cut: it never leaves
    expect(news.map((p) => p.wait)).toEqual([0, 0.22, 0.44])
  })

  it('never sends more than fourteen at once', () => {
    const many = Array.from({ length: 40 }, (_, i) => event(100 - i, 'ok'))
    expect(arrivals(many, 1)).toHaveLength(14)
  })
})
