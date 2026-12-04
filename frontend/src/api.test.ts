import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { mockFetch } from './test/fetch'

afterEach(() => vi.unstubAllGlobals())

const call = (spy: ReturnType<typeof mockFetch>, i = 0) => ({
  url: spy.mock.calls[i][0],
  method: spy.mock.calls[i][1]?.method ?? 'GET',
  body: spy.mock.calls[i][1]?.body ? JSON.parse(String(spy.mock.calls[i][1]?.body)) : undefined,
})

describe('api client', () => {
  it('reads the cockpit and the forecast with JSON headers', async () => {
    const spy = mockFetch(() => ({ body: [] }))
    await api.cockpit()
    await api.forecast()
    await api.forecast(6)
    expect(spy.mock.calls.map(([url]) => url)).toEqual([
      '/api/cockpit',
      '/api/cockpit/forecast?hours=12',
      '/api/cockpit/forecast?hours=6',
    ])
    expect(new Headers(spy.mock.calls[0][1]?.headers).get('Accept')).toBe('application/json')
  })

  it('manages alerts', async () => {
    const spy = mockFetch(() => ({ body: {} }))
    await api.alerts()
    await api.alerts(false)
    await api.raiseAlert({ message: 'Orage', severity: 'critical' })
    await api.ackAlert(3)
    await api.evaluateAlerts()
    expect(call(spy, 0).url).toBe('/api/alerts?active_only=true')
    expect(call(spy, 1).url).toBe('/api/alerts?active_only=false')
    expect(call(spy, 2)).toEqual({ url: '/api/alerts', method: 'POST', body: { message: 'Orage', severity: 'critical' } })
    expect(call(spy, 3)).toMatchObject({ url: '/api/alerts/3/ack', method: 'POST', body: undefined })
    expect(call(spy, 4)).toMatchObject({ url: '/api/alerts/evaluate', method: 'POST' })
  })

  it('handles the checklist', async () => {
    const spy = mockFetch(() => ({ body: {} }))
    await api.tasks()
    await api.completeTask('bilan-sante')
    await api.equipment()
    await api.checkSortie({ duration_h: 2, mode: 'pied', packed: ['radio'], water_l: 2 })
    expect(call(spy, 1)).toEqual({ url: '/api/tasks/done', method: 'POST', body: { task_id: 'bilan-sante' } })
    expect(call(spy, 2).url).toBe('/api/equipment')
    expect(call(spy, 3).body).toEqual({ duration_h: 2, mode: 'pied', packed: ['radio'], water_l: 2 })
  })

  it('sends vigilance tests and reads the HQ summary', async () => {
    const spy = mockFetch(() => ({ status: 201, body: {} }))
    await api.vigilance()
    await api.submitVigilance([300, 320])
    await api.hq()
    expect(call(spy, 1)).toEqual({ url: '/api/vigilance/tests', method: 'POST', body: { reaction_ms: [300, 320] } })
    expect(call(spy, 2).url).toBe('/api/hq/summary')
  })

  it('returns undefined on 204 No Content', async () => {
    mockFetch(() => ({ status: 204 }))
    await expect(api.fail('db')).resolves.toBeUndefined()
  })

  it('includes the request id in errors', async () => {
    mockFetch(() => ({ status: 500, body: {}, headers: { 'X-Request-ID': 'abc123' } }))
    await expect(api.fail('error')).rejects.toThrow('HTTP 500 (request abc123)')
  })

  it('reports the bare status when there is no request id', async () => {
    mockFetch(() => ({ status: 404, body: {} }))
    await expect(api.cockpit()).rejects.toThrow(/^HTTP 404$/)
  })

  it('calls BODYGUARD v1 endpoints for weather, custom telemetry and manual reports', async () => {
    const spy = mockFetch(() => ({ body: {} }))
    await api.bodyWeather()
    await api.setCustomTelemetry({ resp_rate_bpm: 28 })
    await api.submitBodyReport({ symptom: 'Douleur', structure_keys: ['knee_r'], severity: 'warning' })
    await api.randomBodyScenario()
    await api.setAutoSimulation(true, 15)
    expect(call(spy, 0).url).toBe('/api/v1/weather/current')
    expect(call(spy, 1)).toEqual({ url: '/api/v1/telemetry/custom', method: 'POST', body: { resp_rate_bpm: 28 } })
    expect(call(spy, 2)).toEqual({
      url: '/api/v1/reports',
      method: 'POST',
      body: { symptom: 'Douleur', structure_keys: ['knee_r'], severity: 'warning' },
    })
    expect(call(spy, 3)).toEqual({ url: '/api/v1/scenarios/random', method: 'POST', body: undefined })
    expect(call(spy, 4)).toEqual({ url: '/api/v1/scenarios/auto', method: 'POST', body: { enabled: true, interval_s: 15 } })
  })

  it('serialises log filters and fetches stats', async () => {
    const spy = mockFetch((url) => ({ body: url.includes('stats') ? { total: 3, levels: {}, error_components: {} } : [] }))
    await api.logs({ level: 'WARN', component: 'db' })
    const stats = await api.logStats()
    expect(spy.mock.calls[0][0]).toBe('/api/admin/logs?level=WARN&component=db')
    expect(stats.total).toBe(3)
  })
})
