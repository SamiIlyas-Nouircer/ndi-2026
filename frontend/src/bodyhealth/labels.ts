import type { BodyRisk, BodyZone, Escalation, Incident, MetricStatus, Sos } from '../api'

// French labels shared by the BODYGUARD / bodyHealth components.
export const STATUS_LABEL: Record<MetricStatus, string> = {
  normal: 'Normal',
  warning: 'Attention',
  critical: 'Critique',
  unavailable: 'Indisponible',
}
export const RISK_LABEL: Record<BodyRisk, string> = { normal: 'NORMAL', warning: 'ATTENTION', critical: 'CRITIQUE' }
export const ZONE_LABEL: Record<BodyZone, string> = {
  tete: 'Tête',
  coeur: 'Cœur',
  poumons: 'Poumons',
  corps: 'Corps entier',
  bras_g: 'Bras gauche',
  bras_d: 'Bras droit',
  jambe_g: 'Jambe gauche',
  jambe_d: 'Jambe droite',
}
export const ZONES = Object.keys(ZONE_LABEL) as BodyZone[]
export const ESCALATION_LABEL: Record<Escalation['status'], string> = {
  idle: 'Aucune',
  awaiting_confirmation: 'En attente de réponse',
  escalated: 'SOS transmis',
}
export const SOURCE_LABEL: Record<Incident['source'], string> = {
  capteurs: 'capteurs du bracelet',
  scenario: 'scénario de démonstration',
  symptomes: 'symptômes signalés',
  hybride: 'hybride (capteurs + symptômes)',
  environnement: 'environnement + capteurs',
}
export const SOS_STATUS_LABEL: Record<Sos['status'], string> = {
  en_attente: 'EN ATTENTE',
  transmis: 'TRANSMIS',
  echec: 'ÉCHEC',
}

export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
export const coords = (lat: number, lon: number, digits = 4) => `${lat.toFixed(digits)}, ${lon.toFixed(digits)}`
