import { describe, expect, it } from 'vitest'
import type { McpOutcome } from '../../api'
import { endsAt, journey, STOPS, stopIndex, tally } from './gates'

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
    expect(tally('ia', counts)).toBe('8 envoyées')
    expect(tally('cle', counts)).toBe('3 bloquées')
    expect(tally('origine', counts)).toBe('0 bloquées')
    expect(tally('bouclier', counts)).toBe('1 signalée')
    expect(tally('humain', counts)).toBe('0 propositions')
    expect(tally('cockpit', counts)).toBe('5 abouties')
  })

  it('tells which requests a checkpoint stopped or flagged', () => {
    expect(endsAt('refuse', 'cle')).toBe(true)
    expect(endsAt('refuse', 'humain')).toBe(false)
    expect(endsAt('injection_neutralisee', 'bouclier')).toBe(true)
    expect(endsAt('injection_neutralisee', 'cockpit')).toBe(true)
    expect(endsAt('ok', 'ia')).toBe(true)
  })
})
