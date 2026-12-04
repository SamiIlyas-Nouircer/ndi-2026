import type { AnatomySex } from 'open-anatomy-3d'
import { useEffect, useState } from 'react'
import { api } from '../api'
import { usePoll } from '../usePoll'
import { AdvicePanel } from './AdvicePanel'
import { AlertPanel } from './AlertPanel'
import { Anatomy3D } from './Anatomy3D'
import { CustomInputModal } from './CustomInputModal'
import { HeaderBar } from './HeaderBar'
import { InspectorPanel } from './InspectorPanel'
import { ReportModal } from './ReportModal'
import { ScenarioPanel } from './ScenarioPanel'
import { SosPanel } from './SosPanel'
import { TrendChart } from './TrendChart'
import { useHealthStream } from './useHealthStream'
import { VitalCards } from './VitalCards'
import { WeatherWidget } from './WeatherWidget'
import './bodyhealth.css'

const TOAST_MS = 3_500

// BODYGUARD / bodyHealth: 3D-first layout (290px Left · minmax(0, 1fr) Borderless 3D Hero · 330px Right)
// driven by EventSource SSE (/api/v1/health/stream) with automatic polling fallback.
export function BodyHealth() {
  const { data, history, sosLog, emergencyHistory, streamWeather, error, streamMode, refresh } = useHealthStream()
  const { data: scenarios } = usePoll(api.bodyScenarios, 300_000)
  const weather = usePoll(api.bodyWeather, 15_000)
  const currentWeather = streamMode === 'sse' ? streamWeather ?? weather.data : weather.data
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [leftTab, setLeftTab] = useState<'scenarios' | 'trends'>('scenarios')
  const [rightTab, setRightTab] = useState<'inspector' | 'sos'>('inspector')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [sex, setSex] = useState<AnatomySex>('male')
  const [reportTarget, setReportTarget] = useState<string | null | undefined>(undefined)
  const [customOpen, setCustomOpen] = useState(false)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(t)
  }, [toast])

  if (!data) {
    return (
      <div className="bh">
        <p className="bh-loading" aria-busy="true">
          {error ?? 'Connexion au flux bodyHealth…'}
        </p>
      </div>
    )
  }

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true)
    try {
      await action()
      setToast(done)
      await refresh()
    } catch (e) {
      setToast((e as Error).message)
    }
    setBusy(false)
  }

  const sos = (incidentId: string | null = null) =>
    run(() => api.sendSos(incidentId), 'SOS transmis au QG Star Command.')
  const unread = sosLog.filter((s) => !s.acknowledged).length
  const effectiveHistory = history.length ? history : []

  const selectStructure = (key: string | null) => {
    setSelectedKey(key)
    if (key) setRightTab('inspector')
  }

  return (
    <div className="bh">
      <a className="bh-skip" href="#bh-main">
        Aller au contenu
      </a>
      <HeaderBar
        data={data}
        live={!error}
        streamMode={streamMode}
        sending={busy}
        onOpenReport={() => setReportTarget(selectedKey)}
        onSos={() => sos()}
      />

      {error && (
        <div className="bh-error" role="alert">
          <span>
            <strong>API indisponible :</strong> {error}
          </span>
          <button type="button" className="bh-chip" onClick={refresh}>
            Réessayer
          </button>
        </div>
      )}

      <main id="bh-main" className="bh-grid">
        <section className="bh-center" aria-label="Carte du corps">
          <Anatomy3D
            zones={data.zones}
            risk={data.risk}
            structures={data.structures}
            systemicAlert={data.systemic_alert}
            systemicTypes={data.systemic_types}
            selectedKey={selectedKey}
            sex={sex}
            onSelect={selectStructure}
            onChangeSex={setSex}
          />
        </section>

        <aside className="bh-left">
          <VitalCards
            data={data}
            busy={busy}
            onToggleSensor={() =>
              run(
                () => api.setBodySensor({ connected: !data.connected, missing: [] }),
                data.connected ? 'Bracelet déconnecté.' : 'Bracelet reconnecté.',
              )
            }
            onOpenCustom={() => setCustomOpen(true)}
          />
          <WeatherWidget weather={currentWeather} error={weather.error} onRefresh={weather.refresh} />
          <section className="bh-panel">
            <div className="bh-tabs" role="tablist" aria-label="Démo et tendances">
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'scenarios'}
                onClick={() => setLeftTab('scenarios')}
              >
                Scénarios
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={leftTab === 'trends'}
                onClick={() => setLeftTab('trends')}
              >
                Tendances
              </button>
            </div>
            {leftTab === 'scenarios' ? (
              <ScenarioPanel
                scenarios={scenarios ?? []}
                activeId={data.scenario_id}
                autoSim={Boolean(data.auto_simulation)}
                nextInS={data.next_scenario_in_s ?? null}
                busy={busy}
                onStart={(id) => run(() => api.startBodyScenario(id), 'Scénario lancé.')}
                onRandom={() => run(api.randomBodyScenario, 'Scénario aléatoire lancé.')}
                onToggleAuto={(enabled) =>
                  run(
                    () => api.setAutoSimulation(enabled),
                    enabled ? 'Simulation aléatoire activée.' : 'Simulation aléatoire désactivée.',
                  )
                }
                onStop={() => run(() => api.startBodyScenario(null), 'Scénario arrêté.')}
                onReset={() => run(api.resetBody, 'Retour aux capteurs réels.')}
              />
            ) : (
              <TrendChart history={effectiveHistory} />
            )}
          </section>
        </aside>

        <aside className="bh-right">
          <AlertPanel
            incidents={data.incidents}
            escalation={data.escalation}
            busy={busy}
            onAck={(id) => run(() => api.ackIncident(id), 'Incident acquitté.')}
            onResolve={(id) =>
              run(async () => {
                await api.resolveIncident(id)
                setSelectedKey(null)
              }, 'Incident résolu.')
            }
            onSos={(id) => sos(id)}
            onSelectStructure={(k) => selectStructure(k)}
          />
          <AdvicePanel incidents={data.incidents} />
          <section className="bh-panel" aria-label="Inspecteur 3D et Journal SOS">
            <div className="bh-tabs" role="tablist" aria-label="Inspecteur et SOS">
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'inspector'}
                onClick={() => setRightTab('inspector')}
              >
                Inspecteur
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'sos'}
                onClick={() => setRightTab('sos')}
              >
                Journal SOS{' '}
                {sosLog.length > 0 && <span className={`bh-count-badge ${unread ? 'unread' : ''}`}>{sosLog.length}</span>}
              </button>
            </div>
            {rightTab === 'inspector' ? (
              <InspectorPanel
                selectedKey={selectedKey}
                structures={data.structures ?? {}}
                sex={sex}
                onSelect={selectStructure}
                onReportHere={(k) => setReportTarget(k)}
              />
            ) : (
              <SosPanel
                log={sosLog}
                emergencyHistory={emergencyHistory}
                busy={busy}
                onSos={() => sos()}
                onAck={(id) => run(() => api.ackSos(id), 'SOS acquitté.')}
              />
            )}
          </section>
        </aside>
      </main>

      <footer className="bh-foot">
        BODYGUARD · Données simulées : aide à la vigilance, pas un diagnostic médical. Modèles 3D sous licence CC BY 4.0 (voir ATTRIBUTION.md).
      </footer>

      {reportTarget !== undefined && (
        <ReportModal
          initialStructure={reportTarget}
          sex={sex}
          busy={busy}
          onClose={() => setReportTarget(undefined)}
          onSubmit={(payload) =>
            run(async () => {
              await api.submitBodyReport(payload)
              setReportTarget(undefined)
            }, 'Signalement enregistré.')
          }
        />
      )}

      {customOpen && (
        <CustomInputModal
          data={data}
          busy={busy}
          onClose={() => setCustomOpen(false)}
          onApply={(payload) =>
            run(async () => {
              await api.setCustomTelemetry(payload)
              setCustomOpen(false)
            }, payload.clear ? 'Retour aux capteurs simulés.' : 'Constantes personnalisées appliquées.')
          }
        />
      )}

      {toast && (
        <div className="bh-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}
