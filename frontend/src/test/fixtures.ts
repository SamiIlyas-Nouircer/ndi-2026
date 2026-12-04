import type {
  Alert,
  BodyHealth,
  BodyHistoryPoint,
  BodyScenario,
  BodyWeather,
  Incident,
  Sos,
  Equipment,
  ForecastHour,
  HQSummary,
  McpActions,
  McpActivity,
  McpInfo,
  IncidentView,
  MissionEvent,
  Snapshot,
  SortieCheck,
  Task,
  VigilanceState,
} from '../api'
import { mockFetch } from './fetch'

export const hydrationWarning: MissionEvent = {
  id: 'sesriem-run:3', kind: 'hydration', source: 'wearable',
  observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:15+02:00',
  position: [-24.50105, 15.78797], explorer_position: [-24.50105, 15.78797],
  measurement_pct: 55, severity: 'warning', incident_id: 'dehydration-1',
  evidence_id: null, related_event_id: null, acknowledged_at: null, hq_acknowledged_at: null,
}

export const snapshot: Snapshot = {
  time: '2026-12-03T12:00:00Z',
  environment: { air_temp_c: 46.5, ground_temp_c: 69.2, humidity_pct: 6, wind_kmh: 22, uv_index: 11.8, sandstorm: false },
  position: { lat: -24.7, lon: 15.38, heading_deg: 240, distance_to_camp_km: 5.2, distance_to_helipad_km: 4.1 },
  vitals: { heart_rate_bpm: 118, body_temp_c: 38.2, hydration_pct: 72, spo2_pct: 97, activity: 'marche' },
  robots: [
    { id: 'QrX16', role: 'mule', battery_pct: 58, status: 'ok', detail: "suit l'explorateur" },
    { id: 'CH2019', role: 'garde', battery_pct: 80, status: 'alerte', detail: 'serpent détecté près du camp' },
  ],
}

export const forecast: ForecastHour[] = [
  { time: '2026-12-03T13:00:00Z', air_temp_c: 46.9, wind_kmh: 20, storm_risk_pct: 12 },
  { time: '2026-12-03T14:00:00Z', air_temp_c: 45.1, wind_kmh: 70, storm_risk_pct: 90 },
]

export const alert = (id: number, extra: Partial<Alert> = {}): Alert => ({
  id,
  kind: 'snake',
  severity: 'critical',
  message: `Alerte ${id}`,
  source: 'CH2019',
  created_at: '2026-12-03T12:00:00Z',
  acknowledged: false,
  ...extra,
})

export const tasks: Task[] = [
  { id: 'eau', title: "Vérifier les réserves d'eau", category: 'survie', frequency: 'daily', last_done_at: null, due: true },
  {
    id: 'panneaux',
    title: 'Dépoussiérer les panneaux solaires',
    category: 'materiel',
    frequency: 'daily',
    last_done_at: '2026-12-03T08:00:00Z',
    due: false,
  },
]

export const equipment: Equipment[] = [
  { id: 'radio', name: 'Radio satellite', category: 'communication', weight_kg: 0.9, battery_pct: 95 },
  { id: 'trousse', name: 'Trousse de secours', category: 'securite', weight_kg: 1.2, battery_pct: null },
]

export const sortieReady: SortieCheck = {
  ready: true,
  missing: [],
  low_battery: [],
  water_needed_l: 3,
  water_packed_l: 3,
  total_weight_kg: 5.1,
  max_weight_kg: 25,
  warnings: [],
}

export const vigilanceEmpty: VigilanceState = { latest: null, baseline_ms: 350, overdue: true, history: [] }

export const bodyHealth: BodyHealth = {
  time: '2026-12-03T12:00:00Z',
  risk: 'warning',
  connected: true,
  missing: [],
  activity: 'marche',
  activity_score: 71,
  resp_rate_bpm: 18,
  resp_rate_status: 'normal',
  explorer_id: 'EXP-NAMIB',
  sector: 'Sesriem, désert du Namib',
  lat: -24.70575,
  lon: 15.38862,
  scenario_id: null,
  custom_active: false,
  metrics: [
    { id: 'heart_rate', label: 'Pouls', value: 125, unit: 'bpm', status: 'warning', zone: 'coeur' },
    { id: 'body_temp', label: 'Température', value: 38.4, unit: '°C', status: 'warning', zone: 'corps' },
    { id: 'spo2', label: 'SpO2', value: 98, unit: '%', status: 'normal', zone: 'poumons' },
    { id: 'hydration', label: 'Hydratation', value: 61.6, unit: '%', status: 'normal', zone: 'corps' },
  ],
  zones: {
    tete: 'normal',
    coeur: 'warning',
    poumons: 'normal',
    corps: 'warning',
    bras_g: 'normal',
    bras_d: 'normal',
    jambe_g: 'normal',
    jambe_d: 'normal',
  },
  structures: { heart: 'warning' },
  systemic_alert: 'warning',
  systemic_types: ['heat_exhaustion'],
  incidents: [],
  reports: [],
  emergency_history: [],
  escalation: { status: 'idle', incident_id: null, remaining_s: null, sos_id: null },
}

export const incident = (extra: Partial<Incident> = {}): Incident => ({
  id: 'INC-0001',
  type: 'snakebite',
  title: 'Morsure de serpent',
  description: 'Morsure signalée à la jambe gauche, gonflement et douleur.',
  severity: 'critical',
  status: 'active',
  source: 'scenario',
  detected_at: '2026-12-03T12:00:00Z',
  zones: ['jambe_g'],
  advice: {
    summary: 'Rester immobile, immobiliser le membre, retirer ce qui serre, évacuer.',
    steps: ['Rester totalement immobile et calme.', 'Immobiliser le membre.'],
    do_not: ['JAMAIS inciser la morsure.'],
    escalate_if: 'gonflement rapide, vertiges.',
    disclaimer: "Conduite à tenir d'urgence, pas un diagnostic médical.",
  },
  ...extra,
})

export const bodyScenarios: BodyScenario[] = [
  { id: 'normal_expedition', name: 'Marche normale', description: 'Constantes normales.', risk: 'normal' },
  { id: 'snakebite', name: 'Morsure de serpent', description: 'Morsure à la jambe gauche.', risk: 'critical' },
]

export const bodyWeather: BodyWeather = {
  location: 'Sesriem, désert du Namib',
  temp_c: 44.6,
  feels_like_c: 39.1,
  humidity_pct: 6.5,
  wind_kmh: 22.4,
  description: 'Ciel dégagé',
  storm_approaching: false,
  heat_rising: true,
  alerts: [
    {
      type: 'heat',
      severity: 'critical',
      title: 'Chaleur extrême',
      detail: 'Actuellement 44.6 °C (ressenti 39.1 °C). Risque élevé de coup de chaleur.',
    },
  ],
}

export const sos = (extra: Partial<Sos> = {}): Sos => ({
  id: 'SOS-0001',
  at: '2026-12-03T12:00:20Z',
  trigger: 'automatique',
  incident_id: 'INC-0001',
  incident_title: 'Morsure de serpent',
  lat: -24.70575,
  lon: 15.38862,
  vitals: { heart_rate: 116, body_temp: 36.9, spo2: 96, hydration: 75 },
  status: 'transmis',
  acknowledged: false,
  ...extra,
})

export const bodyHistory: BodyHistoryPoint[] = [
  { time: '2026-12-03T11:50:00Z', values: { heart_rate: 120, body_temp: 38.6, spo2: 96, hydration: 62 }, risk: 'critical' },
  { time: '2026-12-03T12:00:00Z', values: { heart_rate: 125, body_temp: 38.4, spo2: 98, hydration: 61.6 }, risk: 'warning' },
]

export const hq: HQSummary = {
  time: '2026-12-03T12:00:00Z',
  status: 'attention',
  position: snapshot.position,
  vitals: snapshot.vitals,
  vigilance: 'unknown',
  vigilance_overdue: true,
  active_alerts: 1,
  critical_alerts: 0,
  tasks_due: 4,
}

export const mcpActivity: McpActivity = {
  events: [
    { id: 3, at: '2026-12-03T12:00:05Z', name: 'raise_alert', caller: 'lecteur', outcome: 'refuse', duration_ms: 0, detail: 'operator key required' },
    { id: 2, at: '2026-12-03T12:00:03Z', name: 'list_alerts', caller: 'operateur', outcome: 'injection_neutralisee', duration_ms: 2, detail: '1 suspicious passage(s) flagged' },
    { id: 1, at: '2026-12-03T12:00:01Z', name: 'get_cockpit', caller: 'operateur', outcome: 'ok', duration_ms: 3, detail: null },
  ],
  total_calls: 3,
  refusals: 1,
  injections_neutralised: 1,
  by_tool: { raise_alert: 1, list_alerts: 1, get_cockpit: 1 },
  by_outcome: { refuse: 1, injection_neutralisee: 1, ok: 1 },
  seal_head: '3fa2c1d4e5b6',
}

export const mcpInfo: McpInfo = {
  endpoint: '/mcp',
  mode: 'dev',
  link_active: true,
  jury_keys_active: 0,
  protocol_versions: ['2025-06-18'],
  tools: [
    { name: 'get_cockpit', description: 'Current environment', access: 'lecture' },
    { name: 'raise_alert', description: 'PROPOSE an alert', access: 'operateur' },
  ],
  prompts: ['briefing_du_matin'],
  resources: ['namib://manuel-assistant'],
}

export const incidentView: IncidentView = {
  simulation: true,
  incident_id: 'inc-001',
  incident: {
    id: 'inc-001', kind: 'wildlife', robot_id: 'CH2019', summary: 'Possible snake sighting',
    observed_at: '2026-12-03T14:26:14+02:00', evidence_revision: 1, uncertainty: 'unconfirmed',
    displayed_count: 2, review_status: 'none', deep_link: '/#/incidents/inc-001',
  },
  evidence: {
    simulation: true, incident_id: 'inc-001', evidence_revision: 1, displayed_count: 2, received_count: 2,
    distinct_count: 1, duplicate_ids: ['rx-002'], calculation_rule: 'Group receipts by robot and observation ID.',
    uncertainty: 'unconfirmed', review_status: 'none', deep_link: '/#/incidents/inc-001',
    receipts: [
      { id: 'rx-001', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:16+02:00', evidence_link: '/#/incidents/inc-001' },
      { id: 'rx-002', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:21+02:00', evidence_link: '/#/incidents/inc-001' },
    ],
  },
  draft: null,
  decision_status: 'none',
}

export const noActions: McpActions = { pin_required: false, actions: [] }

export const proposals: McpActions = {
  pin_required: false,
  actions: [
    {
      id: 'A-1A2B3C',
      tool: 'raise_alert',
      summary: 'Raise an alert (critical, sandstorm)',
      status: 'en_attente',
      created_at: '2026-12-03T12:00:00Z',
      expires_at: '2099-01-01T00:00:00Z',
      decided_at: null,
      result_ref: null,
    },
    {
      id: 'A-OLD001',
      tool: 'raise_alert',
      summary: 'Raise an alert (warning, snake)',
      status: 'validee',
      created_at: '2026-12-03T11:00:00Z',
      expires_at: '2026-12-03T11:10:00Z',
      decided_at: '2026-12-03T11:02:00Z',
      result_ref: '#4',
    },
  ],
}

type Reply = { status?: number; body?: unknown }

// A fake backend: answers every route with the fixtures above unless overridden.
export function serveApi(overrides: Record<string, (init?: RequestInit) => Reply> = {}) {
  return mockFetch((url, init) => {
    const method = init?.method ?? 'GET'
    const path = url.split('?')[0]
    const key = `${method} ${path}`
    if (overrides[key]) return overrides[key](init)
    switch (key) {
      case 'GET /api/cockpit':
        return { body: snapshot }
      case 'GET /api/cockpit/forecast':
        return { body: forecast }
      case 'GET /api/alerts':
        return { body: [] }
      case 'GET /api/tasks':
        return { body: tasks }
      case 'GET /api/equipment':
        return { body: equipment }
      case 'GET /api/vigilance':
        return { body: vigilanceEmpty }
      case 'GET /api/bodyhealth':
      case 'GET /api/v1/health/summary':
        return { body: bodyHealth }
      case 'GET /api/bodyhealth/history':
      case 'GET /api/v1/health/history':
        return { body: bodyHistory }
      case 'GET /api/bodyhealth/scenarios':
      case 'GET /api/v1/scenarios':
        return { body: bodyScenarios }
      case 'GET /api/bodyhealth/sos':
      case 'GET /api/v1/sos':
        return { body: [] }
      case 'GET /api/bodyhealth/weather':
      case 'GET /api/v1/weather/current':
        return { body: bodyWeather }
      case 'GET /api/hq/summary':
        return { body: hq }
      case 'GET /api/admin/logs':
        return { body: [] }
      case 'GET /api/admin/logs/stats':
        return { body: { total: 0, levels: {}, error_components: {} } }
      case 'GET /api/mcp/activity':
        return { body: mcpActivity }
      case 'GET /api/incidents/inc-001':
        return { body: incidentView }
      case 'GET /api/mcp/info':
        return { body: mcpInfo }
      case 'GET /api/mcp/actions':
        return { body: noActions }
      case 'GET /api/mcp/activity/seal':
        return { body: { intact: true, checked: 3, head: '3fa2c1d4e5b6', broken_at: null } }
      default:
        return { status: 404, body: { detail: 'not found' } }
    }
  })
}
