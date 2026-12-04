import type { MissionEvent, MissionPosition } from '../api'

const titles: Record<MissionEvent['kind'], string> = {
  wildlife: 'Serpent possible · observation à vérifier',
  duplicate: 'Deuxième réception · même observation',
  link_lost: 'Télémétrie interrompue',
  link_restored: 'Télémétrie rétablie',
  hydration: 'Hydratation basse · simulation',
  hydration_recovered: 'Hydratation rétablie · simulation',
  sos: 'SOS simulé · reçu par Star Command',
}

export const missionEventTitle = (event: MissionEvent) => event.kind === 'hydration' && event.severity === 'critical'
  ? 'Hydratation critique · simulation' : titles[event.kind]
export const missionPosition = (point: MissionPosition) => point.map((value) => value.toFixed(5)).join(', ')
export const missionTime = (value: string) => new Date(value).toLocaleTimeString('fr-FR', { timeZone: 'Africa/Windhoek' })
