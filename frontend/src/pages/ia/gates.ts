import type { McpEvent, McpOutcome } from '../../api'

// The path every assistant request travels on the server, in order. Each checkpoint can stop it.
export const STOPS = [
  { id: 'ia', label: 'AI', role: 'the assistant sends its request' },
  { id: 'cle', label: 'Key', role: 'a valid key, and the operator key to propose' },
  { id: 'origine', label: 'Origin', role: 'an allowed site, no more than 120 requests a minute' },
  { id: 'format', label: 'Format', role: 'arguments that match the tool’s schema' },
  { id: 'bouclier', label: 'Shield', role: 'planted text spotted and reported to the AI' },
  { id: 'humain', label: 'Human', role: 'a person approves or declines on the cockpit' },
  { id: 'cockpit', label: 'Cockpit', role: 'the request went through' },
] as const
export type StopId = (typeof STOPS)[number]['id']

export type Journey = {
  stop: StopId // where the request ended
  tone: 'ok' | 'blocked' | 'waiting' | 'flagged'
  flagged?: StopId // checkpoint that raised a warning on the way
  sentence: string // what happened, for the caption, the log and screen readers
}

const JOURNEYS: Record<McpOutcome, Journey> = {
  ok: { stop: 'cockpit', tone: 'ok', sentence: 'done, data returned' },
  connexion: { stop: 'cockpit', tone: 'ok', sentence: 'new connection' },
  confirmation_requise: { stop: 'humain', tone: 'waiting', sentence: 'proposed, waiting for your decision' },
  confirme: { stop: 'cockpit', tone: 'ok', sentence: 'approved by a person' },
  annule: { stop: 'humain', tone: 'blocked', sentence: 'declined or withdrawn' },
  injection_neutralisee: {
    stop: 'cockpit',
    tone: 'flagged',
    flagged: 'bouclier',
    sentence: 'planted text spotted, the shield warned the AI',
  },
  erreur: { stop: 'format', tone: 'blocked', sentence: 'rejected, unknown action or already handled' },
  arguments_invalides: { stop: 'format', tone: 'blocked', sentence: 'rejected, the arguments do not match' },
  refuse: { stop: 'cle', tone: 'blocked', sentence: 'blocked, the operator key is needed' },
  non_authentifie: { stop: 'cle', tone: 'blocked', sentence: 'blocked, key missing or wrong' },
  origine_bloquee: { stop: 'origine', tone: 'blocked', sentence: 'blocked, site not allowed' },
  trop_de_requetes: { stop: 'origine', tone: 'blocked', sentence: 'slowed down, too many requests' },
  liaison_coupee: { stop: 'ia', tone: 'blocked', sentence: 'blocked, AI link cut by a person' },
}

export const journey = (outcome: McpOutcome): Journey => JOURNEYS[outcome]

export const stopIndex = (id: StopId) => STOPS.findIndex((s) => s.id === id)

// Did a request with this outcome stop at (or get flagged by) this checkpoint? Everything left from « AI ».
export function endsAt(outcome: McpOutcome, stop: StopId): boolean {
  const j = JOURNEYS[outcome]
  return stop === 'ia' || j.stop === stop || j.flagged === stop
}

// What each checkpoint counts, and how to say it (singular, plural).
const COUNTED: Record<StopId, { outcomes: McpOutcome[]; words: [string, string] }> = {
  ia: { outcomes: Object.keys(JOURNEYS) as McpOutcome[], words: ['sent', 'sent'] },
  cle: { outcomes: ['refuse', 'non_authentifie'], words: ['blocked', 'blocked'] },
  origine: { outcomes: ['origine_bloquee', 'trop_de_requetes'], words: ['blocked', 'blocked'] },
  format: { outcomes: ['erreur', 'arguments_invalides'], words: ['rejected', 'rejected'] },
  bouclier: { outcomes: ['injection_neutralisee'], words: ['flagged', 'flagged'] },
  humain: { outcomes: ['confirmation_requise'], words: ['proposal', 'proposals'] },
  cockpit: { outcomes: ['ok', 'connexion', 'confirme', 'injection_neutralisee'], words: ['delivered', 'delivered'] },
}

// How many requests a checkpoint has counted, from the server's tallies by outcome.
export const count = (id: StopId, byOutcome: Partial<Record<McpOutcome, number>>): number =>
  COUNTED[id].outcomes.reduce((sum, o) => sum + (byOutcome[o] ?? 0), 0)

// « 3 blocked » under each checkpoint.
export function tally(id: StopId, byOutcome: Partial<Record<McpOutcome, number>>): string {
  const n = count(id, byOutcome)
  return `${n} ${COUNTED[id].words[n === 1 ? 0 : 1]}`
}

// The audit of the defences, while it runs and just after.
export type Audit = { running: true } | { running: false; held: number; total: number }

// A request on its way along the track: where it ends (0 at « AI », 1 at « Cockpit »), how it
// ends, and how long it waits behind the ones that left before it.
export type Packet = { id: number; to: number; tone: Journey['tone']; wait: number }

const SPACING = 0.22 // seconds between two requests leaving

// The requests to send down the track when the activity feed (newest first) is read again:
// everything newer than the last one seen, oldest first. The first time, only the latest.
export function arrivals(events: McpEvent[], seen: number | null): Packet[] {
  const news = seen === null ? events.slice(0, 1) : events.filter((e) => e.id > seen).slice(0, 14)
  return news.reverse().map((e, i) => {
    const j = journey(e.outcome)
    return { id: e.id, to: stopIndex(j.stop) / (STOPS.length - 1), tone: j.tone, wait: i * SPACING }
  })
}
