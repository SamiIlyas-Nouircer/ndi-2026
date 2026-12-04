import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type IncidentView, type MissionEvent, type MissionView } from '../api'
import { alarm } from '../components/alarm'
import { usePoll } from '../usePoll'
import { FieldGuide } from './FieldGuide'
import type { GuideId } from './fieldGuideData'
import { Icon } from './Icon'
import { MissionMap } from './MissionMap'
import { MissionCriticalAlert } from './MissionCriticalAlert'
import { MissionHealthPanel } from './MissionHealthPanel'
import { actorPositions, destinations, makeTrack, observation, routeProgress, routes, timing, type ActorId, type Coordinate, type Destination, type RouteId } from './mission'
import { missionEventTitle } from './missionEvents'
import { planDestination } from './routePlanner'
import { distanceMeters, roverMoving, roverPosition, scanCoverage, scanOrder, waypointOrder, type RoverOrder } from './roverMotion'
import { scoutHazards, type ScoutHazardId } from './scoutHazards'
import './cockpit.css'

const checklist = [
  { title: 'Water supply', icon: 'drop' },
  { title: 'Radio check', icon: 'radio' },
  { title: 'Route saved', icon: 'route' },
] as const

const robots = [
  { id: 'CH2019', name: 'Camera scout', battery: 74 },
  { id: 'QrX16', name: 'Support rover', battery: 86 },
] as const

type Panel = 'mission' | 'incident' | 'preview' | 'hazards' | ActorId
type RoverId = Exclude<ActorId, 'explorer'>
type RoverDraft = { kind: 'waypoint'; target?: Coordinate } | { kind: 'patrol' }
type Replay = {
  elapsed: number
  playing: boolean
  reported: boolean
  panel: Panel
}

const initialReplay: Replay = { elapsed: 0, playing: false, reported: false, panel: 'mission' }
const routeLabels = { fastest: 'Le plus rapide', 'lower-exposure': 'Moins exposé', 'off-track': 'Hors piste simulé' }

function showOnPhone(id: 'namib-expedition-map' | 'namib-controls') {
  if (window.matchMedia?.('(max-width: 700px)').matches) {
    document.getElementById(id)?.scrollIntoView?.({ block: id === 'namib-controls' ? 'start' : 'nearest' })
  }
}

export function Cockpit({ backToCockpit = false, healthView = false }: { backToCockpit?: boolean; healthView?: boolean }) {
  const [destination, setDestination] = useState<Destination>('canyon')
  const [route, setRoute] = useState<RouteId>('access-road')
  const [planned, setPlanned] = useState<ReturnType<typeof planDestination>>(null)
  const [option, setOption] = useState(0)
  const [picking, setPicking] = useState(false)
  const [freeExploration, setFreeExploration] = useState(false)
  const [pickError, setPickError] = useState(false)
  const [roverDraft, setRoverDraft] = useState<RoverDraft | null>(null)
  const [patrolRadius, setPatrolRadius] = useState(100)
  const [orders, setOrders] = useState<Partial<Record<RoverId, RoverOrder>>>({})
  const [automaticScout, setAutomaticScout] = useState(false)
  const [discovered, setDiscovered] = useState<ScoutHazardId[]>([])
  const [now, setNow] = useState(Date.now)
  const [checked, setChecked] = useState([false, false, false])
  const [guide, setGuide] = useState<GuideId | 'index' | MissionEvent | null>(null)
  const [sheetExpanded, setSheetOpen] = useState(false)
  const sheetOpen = healthView || sheetExpanded
  const [view, setView] = useState<'field' | 'base'>('field')
  const [replay, setReplay] = useState(initialReplay)
  const [rerouted, setRerouted] = useState(false)
  const [incidentView, setIncidentView] = useState<IncidentView | null>(null)
  const [incidentLoadError, setIncidentLoadError] = useState(false)
  const [sharedRunId, setSharedRunId] = useState(() => sessionStorage.getItem('namib-mission-run'))
  const [operationError, setOperationError] = useState(false)
  const [sharedBusy, setSharedBusy] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(() => sessionStorage.getItem('namib-mission-sound') === 'on')
  const soundedEvent = useRef<string | null>(sessionStorage.getItem('namib-mission-sounded'))
  const { data: observedMission, error: missionError, refresh: refreshMission } = usePoll(api.mission, 1000)
  const demo = observedMission && observedMission.run_id === sharedRunId ? observedMission : null
  const demoTrack = useMemo(() => demo ? makeTrack(demo.track) : null, [demo?.run_id]) // eslint-disable-line react-hooks/exhaustive-deps
  const panel = healthView ? 'explorer' : replay.panel
  const elapsed = demo ? demo.elapsed_seconds / demo.duration_seconds * timing.arrival : replay.elapsed
  const playing = demo ? demo.status === 'running' : replay.playing
  const reported = demo ? demo.events.some((event) => event.kind === 'wildlife') : replay.reported
  const hydrationEvent = demo?.events.find((event) => event.kind === 'hydration' || event.kind === 'hydration_recovered')
  const warning = hydrationEvent?.kind === 'hydration' && !hydrationEvent.acknowledged_at ? hydrationEvent : null
  const completed = checked.filter(Boolean).length
  const arrived = elapsed === timing.arrival
  const started = elapsed > 0 || playing || rerouted
  const progress = Math.round(elapsed / timing.arrival * 100)
  const selectedPlan = planned?.options[option]
  const comparisonTrack = started ? undefined : planned?.options[1 - option]?.track
  const missionTrack = demoTrack ?? selectedPlan?.track ?? route
  const routeName = demo ? routes['access-road'].name : selectedPlan ? routeLabels[selectedPlan.profile] : routes[route].name
  const destinationName = demo ? destinations.canyon.name : planned ? 'Point sur la carte' : destinations[destination].name
  const positions = actorPositions(missionTrack, elapsed, reported)
  const selectedRobot = robots.find((robot) => robot.id === panel)
  const selectedDevice = selectedRobot ? demo?.devices[selectedRobot.id] : undefined
  const activeOrder = selectedRobot ? orders[selectedRobot.id] : undefined
  const anyRoverMoving = Object.values(orders).some((order) => roverMoving(order, now))
  for (const { id } of robots) {
    const order = orders[id]
    if (order) positions[id] = roverPosition(order, positions.explorer, now)
    const reading = demo?.devices[id]?.reading
    if (reading) positions[id] = reading.position
  }
  if (demo?.devices.wearable) positions.explorer = demo.devices.wearable.reading.position
  const explorerPosition = useRef(positions.explorer)
  const [explorerLat, explorerLng] = positions.explorer
  const scoutOrder = orders.CH2019
  const scan = !demo && scoutOrder?.kind === 'scan' ? scanCoverage(scoutOrder, now) : null
  const roverTarget = roverDraft?.kind === 'waypoint' ? roverDraft.target : activeOrder?.kind === 'waypoint' ? activeOrder.target : undefined
  const radius = roverDraft?.kind === 'patrol' ? patrolRadius : activeOrder?.kind === 'patrol' ? activeOrder.radius : undefined
  const picker = demo || view !== 'field' ? null
    : selectedRobot && roverDraft?.kind === 'waypoint' && !roverDraft.target ? 'rover'
    : picking && panel === 'mission' ? (freeExploration ? 'free' : 'track') : null

  useEffect(() => {
    explorerPosition.current = [explorerLat, explorerLng]
  }, [explorerLat, explorerLng])

  useEffect(() => {
    if (healthView) showOnPhone('namib-controls')
  }, [healthView])

  useEffect(() => {
    if (!soundEnabled || !warning || soundedEvent.current === warning.id) return
    soundedEvent.current = warning.id
    sessionStorage.setItem('namib-mission-sounded', warning.id)
    alarm(warning.severity ?? 'warning')
  }, [soundEnabled, warning])

  useEffect(() => {
    if (!reported) return
    let active = true
    api.incident(observation.id).then((view) => {
      if (active) {
        setIncidentView(view)
        setIncidentLoadError(false)
      }
    }).catch(() => {
      if (active) {
        setIncidentView(null)
        setIncidentLoadError(true)
      }
    })
    return () => { active = false }
  }, [reported])

  useEffect(() => {
    if (demo || !anyRoverMoving) return
    const timer = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (!scoutOrder || scoutOrder.kind === 'stopped') return
      const scout = roverPosition(scoutOrder, explorerPosition.current, time)
      if (scoutOrder.kind === 'scan' && distanceMeters(scout, observation.position) <= 180) {
        setReplay((state) => state.reported ? state : {
          ...state, playing: false, reported: true, panel: state.playing ? 'incident' : state.panel,
        })
      }
      const nearby = scoutHazards.filter((hazard) => distanceMeters(scout, hazard.position) <= 180)
      if (!nearby.length) return
      setDiscovered((previous) => {
        const additions = nearby.filter((hazard) => !previous.includes(hazard.id))
        return additions.length ? [...previous, ...additions.map(({ id }) => id)] : previous
      })
    }, timing.tick)
    return () => window.clearInterval(timer)
  }, [demo?.run_id, anyRoverMoving, scoutOrder]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (demo || !playing) return
    const timer = window.setInterval(() => setReplay((state) => {
      if (!state.playing) return state
      const next = Math.min(state.elapsed + timing.tick, timing.arrival)
      if (!state.reported && !orders.CH2019 && missionTrack === 'access-road' && next >= timing.observation) {
        return { elapsed: timing.observation, playing: false, reported: true, panel: 'incident' }
      }
      return { ...state, elapsed: next, playing: next < timing.arrival }
    }), timing.tick)
    return () => window.clearInterval(timer)
  }, [demo, playing, missionTrack, orders.CH2019])

  async function changeDemo(action: () => Promise<MissionView | null>, enabled: boolean) {
    setSharedBusy(true)
    setOperationError(false)
    try {
      const result = await action()
      const runId = enabled ? result?.run_id ?? null : null
      setSharedRunId(runId)
      if (runId) sessionStorage.setItem('namib-mission-run', runId)
      else sessionStorage.removeItem('namib-mission-run')
      openPanel('mission')
      await refreshMission()
    } catch {
      setOperationError(true)
    } finally {
      setSharedBusy(false)
    }
  }

  async function acknowledgeWarning(id: string) {
    try {
      await api.acknowledgeMissionEvent(id)
      await refreshMission()
    } catch {
      setOperationError(true)
    }
  }

  function openPanel(next: Panel) {
    setSheetOpen(true)
    setRoverDraft(null)
    const openHealthRoute = backToCockpit && demo && next === 'explorer'
    setReplay((state) => ({ ...state, panel: openHealthRoute ? 'mission' : next }))
    if (openHealthRoute) location.hash = '#/map/sante'
    else if (healthView) location.hash = '#/map'
  }

  function collapseSheet() {
    setSheetOpen(false)
    if (healthView) location.hash = '#/map'
  }

  function openFieldDetails(next: Panel) {
    openPanel(next)
    showOnPhone('namib-controls')
  }

  function selectDestination(next: Destination) {
    setDestination(next)
    setPlanned(null)
    setPicking(false)
    setPickError(false)
    setRoute(destinations[next].routes[0])
    setChecked((current) => [current[0], current[1], false])
  }

  function changeRoute(next: RouteId) {
    setRoute(next)
    setChecked((current) => [current[0], current[1], false])
  }

  function playOrPause() {
    if (!started && automaticScout) scanAhead()
    setReplay((state) => ({ ...state, playing: !state.playing }))
  }

  function resetMission() {
    setReplay(initialReplay)
    setRerouted(false)
    setPlanned(null)
    setPicking(false)
    setChecked([false, false, false])
    setOrders({})
    setAutomaticScout(false)
    setDiscovered([])
  }

  function toggleDestinationPicker() {
    setPicking(!picking)
    setPickError(false)
    if (!picking) showOnPhone('namib-expedition-map')
  }

  function selectMapPoint(point: Coordinate) {
    if (picker === 'rover') {
      setRoverDraft({ kind: 'waypoint', target: point })
      showOnPhone('namib-controls')
      return
    }
    const result = planDestination(point, freeExploration, started ? positions.explorer : undefined)
    setPickError(!result)
    if (!result) return
    setPlanned(result)
    setSheetOpen(true)
    setOption(0)
    setPicking(false)
    if (started) {
      setRerouted(true)
      setReplay((state) => ({ ...state, elapsed: 0 }))
      if (automaticScout) scanAhead(result.options[0].track.points)
    } else {
      setChecked((current) => [current[0], current[1], false])
    }
    showOnPhone('namib-controls')
  }

  function scanAhead(points = routeProgress(missionTrack, elapsed).remaining) {
    const at = Date.now()
    const order = scanOrder(positions.CH2019, points, at)
    if (!order) return
    setNow(at)
    setOrders((current) => ({ ...current, CH2019: order }))
  }

  function dispatchRover(id: RoverId, draft: RoverDraft) {
    const startedAt = Date.now()
    const from = positions[id]
    const order: RoverOrder = draft.kind === 'patrol'
      ? { kind: 'patrol', from, radius: patrolRadius, started: startedAt }
      : draft.target ? waypointOrder(from, draft.target, startedAt) : { kind: 'stopped', position: from }
    setNow(startedAt)
    if (id === 'CH2019') setAutomaticScout(false)
    setOrders((current) => ({ ...current, [id]: order }))
    setRoverDraft(null)
  }

  function applyAlternate() {
    setRoute('gravel-track')
    openPanel('mission')
  }

  const missionLabel = arrived ? 'Arrived' : playing ? 'In progress' : started ? 'Paused' : completed === 3 ? 'Ready' : 'Preparing'
  const observationCount = discovered.length + Number(reported)

  return (
    <div className="namib" lang="en">
      <a className="namib-skip" href="#namib-controls" onClick={(event) => {
        event.preventDefault()
        document.getElementById('namib-controls')?.focus()
      }}>Skip to mission controls</a>
      <header className="namib-top">
        <div className="namib-identity">
          {backToCockpit ? (
            <a href="#/" aria-label="Back to cockpit" title="Back to cockpit"><Icon name="mountain" size={25} /><strong>NAMIB</strong></a>
          ) : (
            <><span className="namib-mark"><Icon name="mountain" size={26} /></span><strong>NAMIB</strong></>
          )}
          <span className="namib-product">Expedition cockpit</span>
        </div>
        <nav className="namib-view-switch" aria-label="Cockpit view">
          <button type="button" aria-pressed={view === 'field'} onClick={() => { setView('field'); openPanel('mission') }}>Field</button>
          <button type="button" aria-pressed={view === 'base'} onClick={() => { setView('base'); openPanel('mission') }}>Base camp</button>
        </nav>
        <span className="namib-sim"><span /> Simulation</span>
      </header>
      <main className={`namib-workspace${selectedRobot && sheetOpen ? ' is-robot-sheet' : ''}${panel === 'explorer' && demo?.health ? ' is-health-sheet' : ''}`} id="main">
        <MissionMap route={missionTrack} positions={positions} reported={reported} alternateVisible={panel === 'preview'}
          elapsed={elapsed} playing={playing || anyRoverMoving} canFollow={view === 'field' && panel !== 'incident' && panel !== 'preview' && !arrived}
          selectedActor={panel === 'explorer' || panel === 'CH2019' || panel === 'QrX16' ? panel : null}
          comparisonTrack={comparisonTrack}
          destinationPin={planned?.position} picker={picker} roverTarget={roverTarget} patrolRadius={radius}
          discovered={discovered} scoutTrail={scan?.traveled} onHazards={() => openFieldDetails('hazards')}
          onPickDestination={!demo && panel === 'mission' && view === 'field' ? toggleDestinationPicker : undefined}
          onDestination={selectMapPoint} destinationError={pickError}
          onActor={openFieldDetails} onObservation={() => openFieldDetails('incident')} onGuide={() => setGuide('index')} />

        <nav className="namib-mobile-deck" aria-label="Navigation de terrain" lang="fr">
          <button type="button" aria-pressed={!sheetOpen} onClick={() => {
            collapseSheet()
            showOnPhone('namib-expedition-map')
          }}><Icon name="map" size={17} /> Carte</button>
          <button type="button" aria-pressed={sheetOpen && panel === 'explorer'}
            onClick={() => openFieldDetails('explorer')}><Icon name="heart" size={17} /> Santé</button>
          <button type="button" aria-pressed={sheetOpen && !!selectedRobot}
            onClick={() => openFieldDetails(selectedRobot?.id ?? 'CH2019')}><Icon name="radio" size={17} /> Robots</button>
          <details>
            <summary>Plus</summary>
            <button type="button" onClick={(event) => {
              event.currentTarget.closest('details')?.removeAttribute('open')
              setGuide('index')
            }}>Guide de terrain</button>
            <a href="#/hq">Star Command</a>
            <a href={demo ? '#/detective/sesriem' : '#/detective'}>Data Detective</a>
          </details>
        </nav>

        <div className="namib-fleet" aria-label="Robot fleet">
          {robots.map((robot) => {
            const device = demo?.devices[robot.id]
            const battery = device?.reading.reading.battery_pct ?? robot.battery - (started ? 1 : 0)
            return (
            <button key={robot.id} type="button" onClick={() => openFieldDetails(robot.id)} aria-pressed={panel === robot.id}
              aria-label={`${robot.id}, ${robot.name}, ${battery} percent battery`}>
              <span className={`namib-fleet-art namib-actor--${robot.id}`} aria-hidden="true" />
              <span className="namib-fleet-id"><strong>{robot.id}</strong><small>{robot.name}</small></span>
              <span className="namib-fleet-battery"><Icon name="battery" size={17} /> {battery}%{device?.stale && ' · Liaison perdue'}</span>
            </button>
          )})}
        </div>

        <section className={`namib-panel${panel === 'explorer' && demo?.health ? ' namib-panel--health' : ''}${sheetOpen ? ' is-sheet-open' : ''}`}
          id="namib-controls" tabIndex={-1} aria-label="Mission controls">
          <button className={`namib-sheet-toggle${warning && !sheetOpen ? ' is-warning' : ''}`}
            type="button" lang="fr" aria-expanded={sheetOpen} aria-controls="namib-sheet-details"
            onClick={() => {
              if (sheetOpen) collapseSheet()
              else openPanel('mission')
            }}>
            <span>{warning && !sheetOpen ? 'Hydratation basse' : destinationName}</span>
            <span>{sheetOpen ? 'Réduire' : 'Mission'}</span>
          </button>
          <div className="namib-sheet-details" id="namib-sheet-details">
          {warning && warning.severity !== 'critical' && <div className="namib-mission-warning" lang="fr">
            <p role="alert"><strong>{missionEventTitle(warning)}</strong> · Bracelet · {warning.measurement_pct} %</p>
            <div>
              <button type="button" className="namib-secondary" onClick={() => openFieldDetails('explorer')}>Voir Santé</button>
              <button type="button" className="namib-secondary" onClick={() => setGuide(warning)}>Ouvrir le guide</button>
              <button type="button" className="namib-secondary" onClick={() => void acknowledgeWarning(warning.id)}>Acquitter</button>
            </div>
          </div>}
          {panel !== 'mission' && (
            <button className="namib-back" aria-label="Back to mission" onClick={() => openPanel('mission')} type="button">
              <Icon name="close" size={18} />
            </button>
          )}

          {panel === 'mission' && (
            <>
              <div className="namib-panel-heading">
                <span className="namib-panel-icon"><Icon name={view === 'base' ? 'radio' : 'map'} size={18} /></span>
                <span>{view === 'base' ? 'Base camp' : 'Field mission'}</span>
                <span className="namib-state">{missionLabel}</span>
              </div>
              <h1 lang={planned ? 'fr' : undefined}>{destinationName}</h1>
              <p className="namib-location">Namib-Naukluft National Park</p>

              {demo ? (
                <div className="namib-progress" lang="fr">
                  <div><strong>Mission partagée</strong><code>{demo.run_id.slice(0, 8)}</code></div>
                  <progress aria-label="Progression de la mission partagée" value={progress} max={100} />
                  <a href="#/hq">Ouvrir Star Command</a>
                  <a href="#/detective/sesriem">Auditer la mission</a>
                  <button type="button" className="namib-secondary" onClick={() => openFieldDetails('explorer')}>Santé de l’explorateur</button>
                  <button type="button" className="namib-secondary" aria-pressed={soundEnabled} onClick={() => {
                    if (!soundEnabled) alarm('info')
                    sessionStorage.setItem('namib-mission-sound', soundEnabled ? 'off' : 'on')
                    setSoundEnabled(!soundEnabled)
                  }}>Alertes sonores</button>
                  {demo.events.length > 0 && <p>{missionEventTitle(demo.events[0])}</p>}
                  {view === 'field' && demo.status !== 'complete' && (
                    <button className="namib-secondary" type="button" disabled={sharedBusy}
                      onClick={() => void changeDemo(() => api.pauseMission(demo.status === 'running'), true)}>
                      {demo.status === 'running' ? 'Mettre en pause' : 'Reprendre'}
                    </button>
                  )}
                  {view === 'field' && <button className="namib-secondary" type="button" disabled={sharedBusy}
                    onClick={() => void changeDemo(api.resetMission, false)}>Terminer la démo</button>}
                </div>
              ) : view === 'base' ? (
                <div className="namib-telemetry">
                  <div><span><Icon name="route" size={17} /> Selected route</span><strong>{routeName}</strong></div>
                  <div><span><Icon name="locate" size={17} /> Explorer position</span><strong>{positions.explorer.map((value) => value.toFixed(4)).join(', ')}</strong></div>
                  <div><span><Icon name="check" size={17} /> Departure checks</span><strong>{completed}/3</strong></div>
                  <div><span><Icon name="alert" size={17} /> Scout observations</span><strong>{observationCount ? `${observationCount} unconfirmed` : 'None reported'}</strong></div>
                  <div><span>Route progress</span><strong>{progress}%</strong></div>
                </div>
              ) : !started ? (
                <>
                  <label className="namib-destination">
                    <span>Destination</span>
                    <span className="namib-select">
                      <Icon name="pin" size={17} />
                      <select value={planned ? '' : destination} onChange={(event) => selectDestination(event.currentTarget.value as Destination)}>
                        {planned && <option value="" disabled>Point sur la carte</option>}
                        {Object.entries(destinations).map(([id, entry]) => <option key={id} value={id}>{entry.name}</option>)}
                      </select>
                    </span>
                  </label>
                  <label className="namib-free-choice" lang="fr">
                    <input type="checkbox" checked={freeExploration} onChange={(event) => setFreeExploration(event.currentTarget.checked)} />
                    Exploration libre hors piste
                  </label>
                  <button type="button" className="namib-secondary namib-pick-button" lang="fr" aria-pressed={picking} onClick={toggleDestinationPicker}>
                    <Icon name="pin" size={18} />{picking ? 'Annuler la sélection' : 'Choisir sur la carte'}
                  </button>
                  {planned ? <fieldset className="namib-choices" lang="fr">
                    <legend>Itinéraires simulés</legend>
                    {planned.offset > 10 && <p className="namib-location">Point ramené à la piste à {Math.round(planned.offset)} m.</p>}
                    {planned.options.map((item, index) => (
                      <label key={item.profile} className={option === index ? 'namib-choice is-selected' : 'namib-choice'}>
                        <input type="radio" name="namib-route" checked={option === index} onChange={() => {
                          setOption(index)
                          setChecked((current) => [current[0], current[1], false])
                        }} />
                        <strong>{routeLabels[item.profile]}</strong>
                        <small>{Math.ceil(item.minutes)} min · {(item.meters / 1000).toFixed(1)} km</small>
                      </label>
                    ))}
                    {planned.options.length > 1 && <p className="namib-location">Le détour réduit le passage sur la piste exposée du scénario.</p>}
                    {selectedPlan?.profile === 'off-track' && <p className="namib-location">Trajet direct simulé. Terrain et dangers non évalués.</p>}
                  </fieldset> : <fieldset className="namib-choices">
                    <legend>Choose a route</legend>
                    {destinations[destination].routes.map((id) => (
                      <label key={id} className={route === id ? 'namib-choice is-selected' : 'namib-choice'}>
                        <input type="radio" name="namib-route" value={id} checked={route === id}
                          aria-label={`${routes[id].name}, ${routes[id].minutes} minutes`} onChange={() => changeRoute(id)} />
                        <strong>{routes[id].name}</strong><small>{routes[id].minutes} min</small>
                      </label>
                    ))}
                  </fieldset>}
                  <fieldset className="namib-checklist">
                    <legend>Before departure <span>{completed}/3</span></legend>
                    {checklist.map((item, index) => (
                      <label key={item.title}>
                        <Icon name={item.icon} size={19} />
                        <span>{item.title}</span>
                        <input type="checkbox" checked={checked[index]} onChange={(event) => {
                          const value = event.currentTarget.checked
                          setChecked((previous) => previous.map((entry, i) => i === index ? value : entry))
                        }} />
                      </label>
                    ))}
                  </fieldset>
                </>
              ) : (
                <>
                  <div className="namib-progress">
                    <div><strong>{routeName}</strong><span>{progress}%</span></div>
                    <progress aria-label="Mission progress" value={progress} max={100} />
                    <p>{arrived ? 'The explorer has reached the destination.' : 'Following the simulated expedition route.'}</p>
                  </div>
                  <label className="namib-free-choice" lang="fr">
                    <input type="checkbox" checked={freeExploration} onChange={(event) => setFreeExploration(event.currentTarget.checked)} />
                    Exploration libre hors piste
                  </label>
                  <button type="button" className="namib-secondary namib-pick-button" lang="fr"
                    aria-pressed={picking} onClick={toggleDestinationPicker}>
                    <Icon name="pin" size={18} />{picking ? 'Annuler la sélection' : 'Changer de destination'}
                  </button>
                  {rerouted && <p className="namib-location" lang="fr">
                    {selectedPlan?.profile === 'off-track'
                      ? 'Trajet direct simulé. Terrain et dangers non évalués.'
                      : 'Nouvel itinéraire depuis votre position.'}
                  </p>}
                </>
              )}

              {reported && (
                <a href={incidentView?.incident.deep_link ?? `/#/incidents/${observation.id}`} className="namib-alert-link">
                  <Icon name="alert" size={18} /> {incidentView?.incident.summary ?? 'CH2019 reported an incident'}<Icon name="chevron" size={16} />
                </a>
              )}

              {!demo && view === 'field' && !arrived && (
                <button className="namib-primary" type="button" disabled={completed !== 3 || picking} onClick={playOrPause}>
                  <Icon name={playing ? 'pause' : 'play'} size={19} />
                  {playing ? 'Pause mission' : started ? 'Resume mission' : 'Start mission'}
                </button>
              )}
              {!demo && view === 'field' && started && <button className="namib-secondary" type="button" onClick={resetMission}><Icon name="reset" size={17} /> Reset mission</button>}
              {!demo && view === 'field' && !started && (
                <button className="namib-secondary" type="button" disabled={sharedBusy || picking}
                  onClick={() => void changeDemo(api.startMission, true)} lang="fr">
                  {observedMission ? 'Rejoindre la démo partagée' : 'Démarrer la démo partagée'}
                </button>
              )}
              {!demo && !observedMission && view === 'field' && !started && (
                <button className="namib-secondary" type="button" disabled={sharedBusy || picking}
                  onClick={() => void changeDemo(() => api.startMission('critical'), true)} lang="fr">
                  Démarrer la démo critique
                </button>
              )}
              {(operationError || (sharedRunId && missionError)) && <p role="status" lang="fr">Liaison indisponible · dernier état conservé.</p>}
            </>
          )}

          {panel === 'hazards' && (
            <div lang="fr">
              <h1>Signalements du robot</h1>
              <p className="namib-location">CH2019 · Observations simulées</p>
              <ul className="namib-discovered">
                {scoutHazards.filter(({ id }) => discovered.includes(id)).map((hazard) => (
                  <li key={hazard.id}><strong>{hazard.title}</strong><p>{hazard.detail}</p></li>
                ))}
              </ul>
            </div>
          )}

          {(panel === 'incident' || panel === 'preview') && (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon is-amber"><Icon name="alert" size={18} /></span><span>Scout observation</span></div>
              <h1>{panel === 'preview' ? 'Preview alternate route' : incidentView?.incident.summary ?? (incidentLoadError ? 'Incident details unavailable' : 'Loading incident details…')}</h1>
              <p className="namib-location">
                CH2019 · {incidentView?.evidence.receipts[0]?.observed_at ?? '—'} · {incidentView?.evidence.uncertainty ?? '—'}
              </p>
              {panel === 'incident' && <a className="namib-alert-link" href={incidentView?.incident.deep_link ?? `/#/incidents/${observation.id}`}>Open incident review · {observation.id}</a>}
              {panel === 'incident' && (
                <>
                  <figure className="namib-evidence">
                    <img src="/namib/scout-frame.jpg" alt="Illustrative scout camera frame of a possible snake on a gravel trail" />
                    <figcaption><Icon name="camera" size={15} /> Simulated camera evidence</figcaption>
                  </figure>
                  <div className="namib-evidence-summary">
                    {incidentView ? (
                      <>
                        <strong>{incidentView.evidence.received_count} receipts · {incidentView.evidence.distinct_count} observation</strong>
                        <small>{incidentView.evidence.calculation_rule}</small>
                      </>
                    ) : (
                      <small>{incidentLoadError ? 'Shared incident evidence could not be loaded.' : 'Loading shared incident evidence…'}</small>
                    )}
                  </div>
                  <button type="button" className="namib-secondary" onClick={() => setGuide('serpent')} lang="fr">
                    <Icon name="book" size={18} /> Guide · Serpent aperçu
                  </button>
                  {incidentView && <details className="namib-receipts">
                    <summary>View source receipts</summary>
                    {incidentView?.evidence.receipts.map((receipt) => (
                      <div key={receipt.id}>{receipt.id} · {receipt.source_observation_id} · {receipt.received_at}</div>
                    ))}
                  </details>}
                  {!demo && route === 'access-road' && !arrived && elapsed <= timing.observation && (
                    <button className="namib-primary" type="button" onClick={() => openPanel('preview')}>Preview alternate route <Icon name="arrow" size={19} /></button>
                  )}
                </>
              )}
              {panel === 'preview' && (
                <>
                  <div className="namib-route-compare">
                    <div><span className="namib-line-sample" /><span>Current route</span><strong>{routes[route].minutes} min</strong></div>
                    <div><span className="namib-line-sample is-dashed" /><span>Gravel track</span><strong>{routes['gravel-track'].minutes} min</strong></div>
                  </div>
                  <p className="namib-location">Illustrative route options around the recorded observation.</p>
                  <button className="namib-primary" type="button" onClick={applyAlternate}>Use alternate route <Icon name="arrow" size={19} /></button>
                  <button className="namib-secondary" type="button" onClick={() => openPanel('incident')}>Keep current route</button>
                </>
              )}
            </>
          )}

          {selectedRobot && (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="signal" size={18} /></span><span>Robot telemetry</span></div>
              <h1>{selectedRobot.id}</h1>
              <p className="namib-location">{selectedRobot.name}</p>
              <div className="namib-telemetry">
                <div><span><Icon name="battery" size={17} /> Battery</span><strong>{selectedDevice?.reading.reading.battery_pct ?? selectedRobot.battery - (started ? 1 : 0)}%</strong></div>
                <div><span><Icon name="radio" size={17} /> Signal</span><strong>{selectedDevice?.reading.reading.signal_dbm ?? (selectedRobot.id === 'CH2019' ? '−71' : '−68')} dBm</strong></div>
                <div><span><Icon name="pin" size={17} /> Position</span><strong>{positions[selectedRobot.id].map((value) => value.toFixed(4)).join(', ')}</strong></div>
                {selectedDevice?.reading.reading.water_l != null &&
                  <div><span>Réserve d’eau</span><strong>{selectedDevice.reading.reading.water_l} L</strong></div>}
              </div>
              {selectedDevice && <p className="namib-location" lang="fr">
                Dernière télémétrie il y a {selectedDevice.age_seconds} s
                {selectedDevice.stale && ' · Liaison perdue'}
              </p>}
              {!demo && view === 'field' && <fieldset className="namib-robot-commands" lang="fr">
                <legend>Commandes simulées</legend>
                {selectedRobot.id === 'CH2019' && <>
                  <label className="namib-free-choice">
                    <input type="checkbox" checked={automaticScout} onChange={(event) => {
                      setAutomaticScout(event.currentTarget.checked)
                      if (event.currentTarget.checked && started) scanAhead()
                      else if (activeOrder?.kind === 'scan') {
                        setOrders((current) => ({ ...current, CH2019: { kind: 'stopped', position: positions.CH2019 } }))
                      }
                    }} />
                    Scanner automatiquement le trajet
                  </label>
                  <button type="button" className="namib-secondary" disabled={arrived} onClick={() => scanAhead()}>Scanner le trajet restant</button>
                  {scan && <label className="namib-location">
                    Couverture simulée <progress aria-label="Couverture du scan" value={Math.round(scan.progress * 100)} max={100} />
                  </label>}
                </>}
                {activeOrder && <p role="status" className="namib-location">{
                  activeOrder.kind === 'stopped' ? 'À l’arrêt' : activeOrder.kind === 'patrol' ? 'En ronde'
                    : activeOrder.kind === 'scan' ? roverMoving(activeOrder, now) ? 'Scan en cours' : 'Scan terminé'
                      : roverMoving(activeOrder, now) ? 'En route' : 'Point atteint'
                }</p>}
                <div className="namib-robot-actions">
                  <button type="button" className="namib-secondary" onClick={() => {
                    setRoverDraft({ kind: 'waypoint' })
                    showOnPhone('namib-expedition-map')
                  }}>Explorer un point</button>
                  <button type="button" className="namib-secondary" onClick={() => setRoverDraft({
                    kind: 'waypoint', target: planned?.position ?? routes[route].points.at(-1),
                  })}>Même destination</button>
                  <button type="button" className="namib-secondary" onClick={() => setRoverDraft({ kind: 'patrol' })}>Ronde autour de moi</button>
                  <button type="button" className="namib-secondary" onClick={() => {
                    const id = selectedRobot.id
                    if (id === 'CH2019') setAutomaticScout(false)
                    setOrders((current) => ({ ...current, [id]: { kind: 'stopped', position: positions[id] } }))
                    setRoverDraft(null)
                  }}>Arrêter le robot</button>
                </div>
                {roverDraft?.kind === 'patrol' && <label className="namib-radius">
                  Rayon de ronde
                  <select value={patrolRadius} onChange={(event) => setPatrolRadius(Number(event.currentTarget.value))}>
                    {[50, 100, 200].map((value) => <option key={value} value={value}>{value} m</option>)}
                  </select>
                </label>}
                {roverDraft?.kind === 'waypoint' && roverDraft.target && <p className="namib-radius">
                  Objectif <strong>{roverDraft.target.map((value) => value.toFixed(4)).join(', ')}</strong>
                </p>}
                {roverDraft && <div className="namib-robot-actions">
                  <button type="button" className="namib-primary" disabled={roverDraft.kind === 'waypoint' && !roverDraft.target}
                    onClick={() => dispatchRover(selectedRobot.id, roverDraft)}>Confirmer l’envoi</button>
                  <button type="button" className="namib-secondary" onClick={() => setRoverDraft(null)}>Annuler</button>
                </div>}
              </fieldset>}
              {selectedRobot.id === 'CH2019' && reported && (
                <button className="namib-primary" type="button" onClick={() => openPanel('incident')}>Open latest observation <Icon name="arrow" size={19} /></button>
              )}
            </>
          )}

          {panel === 'explorer' && (demo?.health
            ? <MissionHealthPanel health={demo.health} age={demo.devices.wearable?.age_seconds} />
            : (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="locate" size={18} /></span><span>Field status</span></div>
              <h1>Explorer</h1>
              <p className="namib-location">Simulated GPS position</p>
              <div className="namib-telemetry">
                <div><span>Mission</span><strong>{missionLabel}</strong></div>
                <div><span>Progress</span><strong>{progress}%</strong></div>
                <div><span>Position</span><strong>{positions.explorer.map((value) => value.toFixed(4)).join(', ')}</strong></div>
              </div>
              <a className="namib-secondary" href="#/bodyhealth">Ouvrir bodyHealth</a>
            </>
          ))}
          </div>
        </section>
        <div className="namib-live" role="status">{reported ? 'CH2019 reported a possible snake. The sighting is unconfirmed.' : ''}</div>
      </main>
      {warning?.severity === 'critical' && <MissionCriticalAlert key={warning.id} event={warning}
        sent={!!demo?.events.some((event) => event.kind === 'sos' && event.related_event_id === warning.id)}
        acknowledge={() => void acknowledgeWarning(warning.id)} refresh={refreshMission} />}
      {guide && <FieldGuide initialArticle={typeof guide === 'string' ? (guide === 'index' ? undefined : guide) : 'hydratation'}
        hydrationAlert={typeof guide === 'object' ? guide : undefined} position={positions.explorer}
        onClose={() => setGuide(null)} />}
    </div>
  )
}
