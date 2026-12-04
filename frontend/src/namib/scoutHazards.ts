import { dune, routes, type Coordinate } from './mission'

export const scoutHazards = [
  {
    id: 'soft-sand',
    title: 'Sable meuble',
    position: dune,
    detail: 'CH2019 signale une zone de sable meuble sur l’approche de la dune.',
  },
  {
    id: 'rockfall',
    title: 'Chute de pierres',
    position: routes['gravel-track'].points[7],
    detail: 'CH2019 signale des pierres sur la piste près du canyon.',
  },
  {
    id: 'scorpion-traces',
    title: 'Indices de scorpions',
    position: [-24.4902, 15.7933] as Coordinate,
    detail: 'CH2019 a enregistré des traces près de la piste. Présence de scorpions à vérifier.',
  },
  {
    id: 'steep-ground',
    title: 'Descente rocailleuse',
    position: [-24.5085, 15.815] as Coordinate,
    detail: 'CH2019 signale une pente avec des pierres meubles dans le scénario.',
  },
  {
    id: 'flood-wash',
    title: 'Passage en lit de rivière',
    position: [-24.5135, 15.7725] as Coordinate,
    detail: 'CH2019 signale un lit de rivière à vérifier si un orage est prévu en amont.',
  },
] as const

export type ScoutHazardId = typeof scoutHazards[number]['id']
