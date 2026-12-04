import type { McpOutcome } from '../../api'

// The path every assistant request travels on the server, in order. Each checkpoint can stop it.
export const STOPS = [
  { id: 'ia', label: 'IA', role: "l'assistant envoie sa demande" },
  { id: 'cle', label: 'Clé', role: 'clé valide, et clé opérateur pour proposer' },
  { id: 'origine', label: 'Origine', role: 'site autorisé, pas plus de 120 requêtes par minute' },
  { id: 'format', label: 'Format', role: 'arguments conformes au schéma de l’outil' },
  { id: 'bouclier', label: 'Bouclier', role: 'texte piégé repéré et signalé à l’IA' },
  { id: 'humain', label: 'Humain', role: 'une personne valide ou refuse sur le cockpit' },
  { id: 'cockpit', label: 'Cockpit', role: 'la demande a abouti' },
] as const
export type StopId = (typeof STOPS)[number]['id']

export type Journey = {
  stop: StopId // where the request ended
  tone: 'ok' | 'blocked' | 'waiting' | 'flagged'
  flagged?: StopId // checkpoint that raised a warning on the way
  sentence: string // what happened, for the caption, the log and screen readers
}

const JOURNEYS: Record<McpOutcome, Journey> = {
  ok: { stop: 'cockpit', tone: 'ok', sentence: 'abouti, données transmises' },
  connexion: { stop: 'cockpit', tone: 'ok', sentence: 'nouvelle connexion' },
  confirmation_requise: { stop: 'humain', tone: 'waiting', sentence: 'proposée, en attente de votre décision' },
  confirme: { stop: 'cockpit', tone: 'ok', sentence: 'validée par une personne' },
  annule: { stop: 'humain', tone: 'blocked', sentence: 'refusée ou retirée' },
  injection_neutralisee: {
    stop: 'cockpit',
    tone: 'flagged',
    flagged: 'bouclier',
    sentence: 'texte piégé repéré, le bouclier a prévenu l’IA',
  },
  erreur: { stop: 'format', tone: 'blocked', sentence: 'rejetée : action inconnue ou déjà traitée' },
  arguments_invalides: { stop: 'format', tone: 'blocked', sentence: 'rejetée : arguments non conformes' },
  refuse: { stop: 'cle', tone: 'blocked', sentence: 'bloquée : il faut la clé opérateur' },
  non_authentifie: { stop: 'cle', tone: 'blocked', sentence: 'bloquée : clé absente ou fausse' },
  origine_bloquee: { stop: 'origine', tone: 'blocked', sentence: 'bloquée : site non autorisé' },
  trop_de_requetes: { stop: 'origine', tone: 'blocked', sentence: 'freinée : trop de requêtes' },
  liaison_coupee: { stop: 'ia', tone: 'blocked', sentence: 'bloquée : liaison IA coupée par une personne' },
}

export const journey = (outcome: McpOutcome): Journey => JOURNEYS[outcome]

export const stopIndex = (id: StopId) => STOPS.findIndex((s) => s.id === id)

// Did a request with this outcome stop at (or get flagged by) this checkpoint? Everything left from « IA ».
export function endsAt(outcome: McpOutcome, stop: StopId): boolean {
  const j = JOURNEYS[outcome]
  return stop === 'ia' || j.stop === stop || j.flagged === stop
}

// What each checkpoint counts, and how to say it (singular, plural).
const COUNTED: Record<StopId, { outcomes: McpOutcome[]; words: [string, string] }> = {
  ia: { outcomes: Object.keys(JOURNEYS) as McpOutcome[], words: ['envoyée', 'envoyées'] },
  cle: { outcomes: ['refuse', 'non_authentifie'], words: ['bloquée', 'bloquées'] },
  origine: { outcomes: ['origine_bloquee', 'trop_de_requetes'], words: ['bloquée', 'bloquées'] },
  format: { outcomes: ['erreur', 'arguments_invalides'], words: ['rejetée', 'rejetées'] },
  bouclier: { outcomes: ['injection_neutralisee'], words: ['signalée', 'signalées'] },
  humain: { outcomes: ['confirmation_requise'], words: ['proposition', 'propositions'] },
  cockpit: { outcomes: ['ok', 'connexion', 'confirme', 'injection_neutralisee'], words: ['aboutie', 'abouties'] },
}

// « 3 bloquées » under each checkpoint, from the server's tallies by outcome.
export function tally(id: StopId, byOutcome: Partial<Record<McpOutcome, number>>): string {
  const { outcomes, words } = COUNTED[id]
  const n = outcomes.reduce((sum, o) => sum + (byOutcome[o] ?? 0), 0)
  return `${n} ${n === 1 ? words[0] : words[1]}`
}
