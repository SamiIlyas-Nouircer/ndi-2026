/* 3D anatomy catalog & highlight helpers (no three.js import so it stays out of the page chunk). */

import { ANATOMY_BY_KEY, ANATOMY_STRUCTURES, type AnatomySex, type AnatomyStructure } from 'open-anatomy-3d'
import type { BodyZone, MetricStatus } from '../../api'
import { frenchLabel } from './anatomyLabels'

export type Severity = 'warning' | 'critical'
export type Highlight = {
  keys: Map<string, Severity>
  wholeBody: Severity | null
  selectedKey?: string | null
  systemicTypes?: string[]
}
export type MeshSystem = 'skin' | 'muscles' | 'skeleton' | 'joints' | 'organs' | 'vessels' | 'nerves'
export type Layers = Record<MeshSystem, boolean>

export const LAYER_LABEL: Record<MeshSystem, string> = {
  skin: 'Peau',
  muscles: 'Muscles',
  skeleton: 'Squelette',
  joints: 'Articulations',
  organs: 'Organes',
  vessels: 'Vaisseaux',
  nerves: 'Nerfs',
}

export const SYSTEMS = Object.keys(LAYER_LABEL) as MeshSystem[]

export const DEFAULT_LAYERS: Layers = {
  skin: true,
  muscles: false,
  skeleton: true,
  joints: false,
  organs: true,
  vessels: true,
  nerves: true,
}

export const ZONE_STRUCTURES: Record<Exclude<BodyZone, 'corps'>, string[]> = {
  tete: ['brain'],
  coeur: ['heart'],
  poumons: ['lung_l', 'lung_r'],
  bras_g: ['arteries_arm_l', 'forearm_l'],
  bras_d: ['arteries_arm_r', 'forearm_r'],
  jambe_g: ['shin_muscles_l', 'lower_leg_l'],
  jambe_d: ['shin_muscles_r', 'lower_leg_r'],
}

const SEVERE: Partial<Record<MetricStatus, Severity>> = { warning: 'warning', critical: 'critical' }
const worst = (a: Severity | null | undefined, b: Severity): Severity => (a === 'critical' ? a : b)

export function highlightsFor(
  zones: Partial<Record<BodyZone, MetricStatus>>,
  structures?: Record<string, Severity>,
  systemicAlert?: Severity | null,
  selectedKey?: string | null,
  systemicTypes?: string[],
): Highlight {
  const keys = new Map<string, Severity>()
  let wholeBody: Severity | null = systemicAlert ?? null
  for (const [zone, status] of Object.entries(zones) as [BodyZone, MetricStatus][]) {
    const severity = SEVERE[status]
    if (!severity) continue
    if (zone === 'corps') {
      wholeBody = worst(wholeBody, severity)
      continue
    }
    for (const key of ZONE_STRUCTURES[zone]) keys.set(key, worst(keys.get(key), severity))
  }
  if (structures) {
    for (const [key, sev] of Object.entries(structures)) {
      if (ANATOMY_BY_KEY[key]) keys.set(key, worst(keys.get(key), sev))
    }
  }
  return { keys, wholeBody, selectedKey: selectedKey ?? null, systemicTypes: systemicTypes ?? [] }
}

export function structureLabel(key: string): string {
  const label = ANATOMY_BY_KEY[key]?.label
  return label ? (frenchLabel(label) ?? label) : key
}

export function structureDetails(key: string): {
  key: string
  label: string
  englishLabel: string
  system: MeshSystem
  systemLabel: string
  category: string
  color: string
  sex?: AnatomySex
} | null {
  const entry = ANATOMY_BY_KEY[key]
  if (!entry) return null
  const system = entry.system as MeshSystem
  return {
    key: entry.key,
    label: structureLabel(entry.key),
    englishLabel: entry.label,
    system,
    systemLabel: LAYER_LABEL[system],
    category: entry.category,
    color: entry.color,
    sex: entry.sex,
  }
}

export function searchCatalog(query: string, sex: AnatomySex = 'male'): AnatomyStructure[] {
  const q = query.trim().toLowerCase()
  return ANATOMY_STRUCTURES.filter((item) => {
    if (item.sex && item.sex !== sex) return false
    if (!q) return true
    const fr = (frenchLabel(item.label) ?? '').toLowerCase()
    return (
      item.key.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      fr.includes(q) ||
      item.category.toLowerCase().includes(q)
    )
  })
}

export function hasWebGL() {
  if (typeof window === 'undefined' || !('WebGLRenderingContext' in window)) return false
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}
