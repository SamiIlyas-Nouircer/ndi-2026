import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type IncidentView } from '../api'
import { FieldGuide } from './FieldGuide'
import type { GuideId } from './fieldGuideData'
import { Icon } from './Icon'
import { isTyping } from './keys'
import { MissionMap } from './MissionMap'
import {
  camp, coverage, describe, destinationIds, distanceToPath, hazardById, hazards, minutes, places, planPath,
  roverPosition, routeOptions, snap, summary, timing,
  type ActorId, type Coordinate, type Hazard, type HazardId, type Path, type PlaceId,
} from './mission'
import {
  ahead, arrivedAt, crosses, explorerStatus, follow, goalName, goalPoint, initialExplorer, remainingPath,
  stepExplorer, type Explorer, type Goal, type WalkMode,
} from './explorer'
import {
  activity, driveTo, initialScout, joinFrom, known as knownTo, scanRoute, scoutStatus, setMode, stepScout, stop,
  type ScoutMode, type ScoutState,
} from './scout'
import { ScoutDock } from './ScoutDock'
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

/** The snake sighting is the shared incident the base camp reviews (backend app/incidents.py). */
const snakeIncident = 'inc-001'
const guideFor: Partial<Record<HazardId, GuideId>> = { snake: 'serpent', scorpions: 'scorpion' }

/** On a phone the panel sits under the map: bring it into view when it changes. */
function showControlsOnPhone() {
  if (window.matchMedia?.('(max-width: 700px)').matches) {
    document.getElementById('namib-controls')?.scrollIntoView?.({ block: 'start' })
  }
}

const speeds = [1, 2, 4] as const
type Speed = typeof speeds[number]
type Panel = 'mission' | 'incident' | ActorId
type Sim = {
  elapsed: number
  playing: boolean
  panel: Panel
  /** Hazard shown in the observation panel. */
  incident: HazardId | null
  scout: ScoutState
  explorer: Explorer
  /** Changes whenever the explorer gets a new plan, so the scout knows to scan it. */
  plan: number
  /** Length of the current plan when it was made, for the progress bar. */
  planMetres: number
  /** Every point the explorer walked through, for the map and the support rover. */
  trail: Coordinate[]
}
type Toast = { id: number; tone: 'warn' | 'ok' | 'info'; text: string; hazard?: HazardId }

const shortcuts = [
  ['Space', 'Start, pause or resume'],
  ['S', 'Scan the path with the camera scout'],
  ['W', 'Explorer: follow route or free walk'],
  ['M', 'Switch scout between auto and manual'],
  ['X', 'Change playback speed'],
  ['R', 'Recenter the map'],
  ['F', 'Follow the explorer'],
  ['Esc', 'Back to the mission'],
  ['?', 'Show these shortcuts'],
] as const

function load<T extends string | number>(name: string, allowed: readonly T[], fallback: T): T {
  try {
    const saved = window.localStorage.getItem(name)
    return allowed.find((value) => String(value) === saved) ?? fallback
  } catch {
    return fallback
  }
}

function save(name: string, value: string | number) {
  try { window.localStorage.setItem(name, String(value)) } catch { /* storage unavailable */ }
}

function initialSim(mode: ScoutMode): Sim {
  return {
    elapsed: 0, playing: false, panel: 'mission', incident: null, scout: initialScout(mode),
    explorer: initialExplorer(), plan: 0, planMetres: 1, trail: [camp],
  }
}

const km = (path: Path) => (path.metres / 1000).toFixed(1)
const sameWay = (a: Path, b: Path) => a.points.length === b.points.length
  && a.points.every((point, i) => point[0] === b.points[i][0] && point[1] === b.points[i][1])

/** A route through a chosen point, then on to the goal. */
function through(from: Coordinate, via: Coordinate, to: Coordinate, known: Hazard[]) {
  return describe(from, [...planPath(from, via, { known }).waypoints, ...planPath(via, to, { known }).waypoints], known)
}

/** In automatic mode the scout scans the explorer's path ahead, from where it joins it. */
function escort(scout: ScoutState, explorer: Explorer, plan: number): ScoutState {
  const points = remainingPath(explorer)
  const from = joinFrom(scout, points)
  const route = describe(points[from], explorer.path.slice(from), knownTo(scout))
  return scanRoute(scout, route, `the path to ${goalName(explorer.goal!)}`, `escort:${plan}`)
}

// One simulation tick: the explorer walks their plan, the scout drives and scans
// on its own clock, and a sighting on the explorer's path stops them and makes the
// scout check the safest way round.
function advance(state: Sim, speed: Speed): Sim {
  const busy = state.scout.path.length > 0 || state.scout.hold > 0
  if (!state.playing && !busy) return state
  const step = timing.tick * speed
  let { elapsed, playing, panel, incident, scout, explorer, trail } = state
  if (playing) {
    elapsed += step
    const walked = stepExplorer(explorer, step)
    explorer = walked.state
    if (walked.passed.length) trail = [...trail, ...walked.passed]
    if (arrivedAt(explorer)) playing = false
  }
  if (playing && scout.mode === 'auto' && !scout.path.length && !scout.hold && explorer.path.length
    && scout.job !== `escort:${state.plan}`) {
    scout = escort(scout, explorer, state.plan)
  }
  if (scout.path.length || scout.hold) {
    const result = stepScout(scout, step)
    scout = result.state
    for (const hazard of result.spotted) {
      const inTheWay = crosses(explorer, hazard)
      if (inTheWay && explorer.goal) {
        playing = false
        panel = 'incident'
        incident = hazard.id
        if (scout.mode === 'auto') {
          const safest = planPath(explorer.at, goalPoint(explorer.goal), { known: knownTo(scout) })
          scout = scanRoute(scout, safest, `the safest way to ${goalName(explorer.goal)}`, `check:${state.plan}`)
        }
      } else if (elapsed === 0) {
        panel = 'incident'
        incident = hazard.id
      } else if (scout.mode === 'auto') {
        scout = { ...scout, job: null }
      }
    }
  }
  return { ...state, elapsed, playing, panel, incident, scout, explorer, trail }
}

export function Cockpit({ backToCockpit = false }: { backToCockpit?: boolean }) {
  const [target, setTarget] = useState<Goal>({ place: 'canyon' })
  const [via, setVia] = useState<Coordinate | null>(null)
  const [choice, setChoice] = useState(0)
  const [checked, setChecked] = useState([false, false, false])
  const [view, setView] = useState<'field' | 'base'>('field')
  const [speed, setSpeed] = useState<Speed>(() => load('namib.speed', speeds, 1))
  const [sim, setSim] = useState(() => initialSim(load('namib.scoutMode', ['auto', 'manual'] as const, 'auto')))
  const [toasts, setToasts] = useState<Toast[]>([])
  const [help, setHelp] = useState(false)
  const [walkMode, setWalkMode] = useState<WalkMode>(() => load('namib.walkMode', ['route', 'free'] as const, 'route'))
  const [clickTarget, setClickTarget] = useState<'explorer' | 'scout'>('explorer')
  const [guide, setGuide] = useState<GuideId | 'index' | null>(null)
  const [incidentView, setIncidentView] = useState<IncidentView | null>(null)
  const [incidentLoadError, setIncidentLoadError] = useState(false)
  const toastId = useRef(1)
  const seen = useRef(0)
  const { elapsed, playing, panel, scout, explorer, trail } = sim
  const scoutState = activity(scout)
  const scoutBusy = scoutState !== 'idle'
  const known = useMemo(() => knownTo(scout), [scout])
  const completed = checked.filter(Boolean).length
  const started = elapsed > 0 || playing
  const arrived = started && arrivedAt(explorer)
  const waiting = started && !arrived && !explorer.path.length
  const goalAt = goalPoint(target)
  const targetName = goalName(target)

  const options = useMemo(() => started ? [] : via ? [through(camp, via, goalAt, known)] : routeOptions(camp, goalAt, known),
    [started, via, goalAt, known])
  const chosen = options[Math.min(choice, options.length - 1)]
  const current = started ? ahead(explorer, known) : chosen
  const onPath = (hazard: Hazard) => current.points.length > 1 && distanceToPath(hazard.at, current.points) < hazard.radius
  const hazardsAhead = known.filter(onPath)
  const startPoint = started ? explorer.at : camp
  const suggestion = useMemo(() => hazardsAhead.length && !arrived ? planPath(startPoint, goalAt, { known }) : null,
    // Recompute when a hazard is found or the plan changes, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [known, hazardsAhead.length, sim.plan, target, arrived, started])
  const betterWay = suggestion && !sameWay(suggestion, current) ? suggestion : null
  const suggestionChecked = suggestion ? coverage(suggestion.points, scout.trail) : 0
  const pathCoverage = coverage(current.points, scout.trail)
  const incident = sim.incident ? hazardById[sim.incident] : null
  const showingSnake = panel === 'incident' && incident?.id === 'snake'
  const progress = arrived ? 100 : started ? Math.max(0, Math.round((1 - current.metres / sim.planMetres) * 100)) : 0
  const canPlay = view === 'field' && completed === 3 && !arrived
  const positions: Record<ActorId, Coordinate> = { explorer: explorer.at, CH2019: scout.at, QrX16: roverPosition(trail, elapsed) }
  const selectedRobot = robots.find((robot) => robot.id === panel)
  const clickMode = view === 'field' && !arrived
    ? scout.mode === 'manual' && clickTarget === 'scout' ? 'scout' : 'explorer'
    : scout.mode === 'manual' ? 'scout' : null
  const pickHint = clickMode === 'scout' ? 'Click to send CH2019 here'
    : clickMode === 'explorer' ? walkMode === 'free' ? 'Click to walk the explorer here' : 'Click to route the explorer through here'
      : null

  useEffect(() => {
    if (!playing && !scoutBusy) return
    const timer = window.setInterval(() => setSim((state) => advance(state, speed)), timing.tick)
    return () => window.clearInterval(timer)
  }, [playing, scoutBusy, speed])

  // The snake sighting's evidence comes from the shared incident review.
  useEffect(() => {
    if (!showingSnake || incidentView) return
    let active = true
    api.incident(snakeIncident).then((view) => {
      if (active) { setIncidentView(view); setIncidentLoadError(false) }
    }).catch(() => {
      if (active) setIncidentLoadError(true)
    })
    return () => { active = false }
  }, [showingSnake, incidentView])

  const notify = useCallback((toast: Omit<Toast, 'id'>) => {
    const id = toastId.current++
    setToasts((list) => [...list.slice(-2), { ...toast, id }])
  }, [])

  useEffect(() => {
    if (!toasts.length) return
    const timer = window.setTimeout(() => setToasts((list) => list.slice(1)), 6000)
    return () => window.clearTimeout(timer)
  }, [toasts])

  useEffect(() => {
    for (const id of scout.found.slice(seen.current)) {
      notify({ tone: 'warn', text: `CH2019 spotted: ${hazardById[id].title}.`, hazard: id })
    }
    seen.current = scout.found.length
  }, [scout.found, notify])

  const safeChecked = Boolean(betterWay && suggestionChecked >= 0.95 && !betterWay.hazards.length)
  useEffect(() => {
    if (safeChecked) notify({ tone: 'ok', text: `CH2019 checked the safest way to ${targetName}: clear.` })
    // Only the moment the check completes should announce.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [safeChecked, notify])

  useEffect(() => {
    // The goal cannot change once the explorer has arrived, so this fires once per arrival.
    if (arrived) notify({ tone: 'ok', text: `The explorer reached ${targetName}.` })
  }, [arrived, targetName, notify])

  function openPanel(next: Panel, hazard?: HazardId) {
    setSim((state) => ({ ...state, panel: next, incident: hazard ?? state.incident }))
  }

  /** Open a panel from the map or a notification, and show it on a phone. */
  function showPanel(next: Panel, hazard?: HazardId) {
    openPanel(next, hazard)
    showControlsOnPhone()
  }

  function updateScout(change: (current: ScoutState) => ScoutState) {
    setSim((state) => ({ ...state, scout: change(state.scout) }))
  }

  /** Give the explorer a new walk during the mission. */
  function reroute(path: Path, goal: Goal) {
    setSim((state) => ({ ...state, explorer: follow(state.explorer, path, goal), plan: state.plan + 1, planMetres: Math.max(1, path.metres) }))
    const blocked = path.hazards.filter((hazard) => hazard.severity === 'avoid')
    if (blocked.length) notify({ tone: 'warn', text: `This way goes through: ${blocked.map((hazard) => hazard.title).join(', ')}.`, hazard: blocked[0].id })
  }

  function headFor(place: PlaceId) {
    const goal = { place }
    setTarget(goal)
    setVia(null)
    setChoice(0)
    if (started) reroute(planPath(explorer.at, places[place].at, { known }), goal)
    else setChecked((current) => [current[0], current[1], false])
  }

  function pick(point: Coordinate) {
    if (clickMode === 'scout') {
      updateScout((current) => driveTo(current, point))
      return
    }
    setChoice(0)
    if (walkMode === 'free') {
      const goal = { point }
      setTarget(goal)
      setVia(null)
      if (started) reroute(planPath(explorer.at, point, { known }), goal)
    } else {
      // A route goes along the tracks: a click next to one means that track.
      const near = snap(point)
      const onTrack = near.gap < 200 ? near.at : point
      setVia(onTrack)
      if (started) reroute(through(explorer.at, onTrack, goalAt, known), target)
    }
    if (!started) setChecked((current) => [current[0], current[1], false])
  }

  function clearVia() {
    setVia(null)
    if (started) reroute(planPath(explorer.at, goalAt, { known }), target)
  }

  function applySafest() {
    if (!suggestion) return
    setVia(null)
    if (started) reroute(suggestion, target)
    else setChoice(0)
    openPanel('mission')
    notify({ tone: 'info', text: `Rerouted: ${summary(suggestion)}.` })
  }

  function playOrPause() {
    if (!started) {
      setSim((state) => ({
        ...state, playing: true, explorer: follow(state.explorer, chosen, target), plan: state.plan + 1, planMetres: Math.max(1, chosen.metres),
      }))
      return
    }
    setSim((state) => ({ ...state, playing: !state.playing }))
  }

  function resetMission() {
    setSim((state) => initialSim(state.scout.mode))
    setChecked([false, false, false])
    setVia(null)
    setChoice(0)
    seen.current = 0
  }

  function changeWalkMode(mode: WalkMode) {
    setWalkMode(mode)
    save('namib.walkMode', mode)
    setClickTarget('explorer')
  }

  function changeScoutMode(mode: ScoutMode) {
    save('namib.scoutMode', mode)
    setClickTarget(mode === 'manual' ? 'scout' : 'explorer')
    updateScout((current) => setMode(current, mode))
  }

  /** Scan the explorer's path ahead, or the chosen route before departure. */
  function scanNow() {
    updateScout((rover) => scanRoute(rover, current, `the path to ${targetName}`))
  }

  function scanTo(place: PlaceId) {
    updateScout((rover) => scanRoute(rover, planPath(rover.at, places[place].at, { known: knownTo(rover) }), `the way to ${places[place].name}`))
  }

  function chooseSpeed(next: Speed) {
    setSpeed(next)
    save('namib.speed', next)
  }

  const onKey = useRef<(event: KeyboardEvent) => void>(() => {})
  const handleKey = (event: KeyboardEvent) => {
    if (isTyping(event)) return
    const onControl = (event.target as HTMLElement | null)?.closest?.('button, a, summary')
    switch (event.key) {
      case ' ':
        if (onControl) return
        event.preventDefault()
        if (canPlay) playOrPause()
        break
      case 's': case 'S': scanNow(); break
      case 'm': case 'M': changeScoutMode(scout.mode === 'auto' ? 'manual' : 'auto'); break
      case 'w': case 'W': changeWalkMode(walkMode === 'route' ? 'free' : 'route'); break
      case 'x': case 'X': chooseSpeed(speeds[(speeds.indexOf(speed) + 1) % speeds.length]); break
      case '?': setHelp((open) => !open); break
      case 'Escape': setHelp(false); openPanel('mission'); break
    }
  }
  // Keep the window listener stable while it always sees the latest state.
  useEffect(() => { onKey.current = handleKey })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey.current(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const missionLabel = arrived ? 'Arrived' : playing ? 'In progress' : started ? 'Paused' : completed === 3 ? 'Ready' : 'Preparing'
  const missionTone = arrived ? 'ok' : playing ? 'live' : hazardsAhead.length ? 'warn' : completed === 3 ? 'ok' : 'idle'
  const suggestionStatus = !betterWay ? '' : suggestionChecked >= 0.95 ? (betterWay.hazards.length ? 'Checked' : 'Checked · clear')
    : scoutBusy ? `Scout checking · ${Math.round(suggestionChecked * 100)}%` : 'Not checked yet'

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
        <div className="namib-top-end">
          <button type="button" className="namib-help-toggle" aria-expanded={help} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"
            onClick={() => setHelp(!help)}><Icon name="keyboard" size={18} /></button>
          <span className="namib-sim"><span /> Simulation</span>
        </div>
        {help && (
          <div className="namib-help" role="dialog" aria-label="Keyboard shortcuts list">
            <strong>Keyboard shortcuts</strong>
            <dl>{shortcuts.map(([key, text]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{text}</dd></div>)}</dl>
          </div>
        )}
      </header>
      <main className="namib-workspace" id="main">
        <MissionMap positions={positions} known={known} playing={playing}
          traveled={trail.length > 1 ? trail : []} remaining={current.points.length > 1 ? current.points : []}
          alternate={panel === 'incident' && betterWay ? betterWay.points : []}
          target={'place' in target ? target.place : null} via={via} point={'point' in target ? target.point : null}
          frame={current.points} frameKey={`${targetName}|${sim.plan}|${choice}|${via}|${panel === 'incident'}`}
          canFollow={view === 'field' && panel !== 'incident' && !arrived}
          selectedActor={panel === 'explorer' || panel === 'CH2019' || panel === 'QrX16' ? panel : null}
          scoutTrail={scout.trail} scoutActivity={scoutState} pickHint={pickHint} onPick={pick}
          onActor={showPanel} onHazard={(id) => showPanel('incident', id)} onGuide={() => setGuide('index')} />

        <div className="namib-fleet" aria-label="Robot fleet">
          {robots.map((robot) => {
            const battery = robot.battery - (started ? 1 : 0)
            const working = robot.id === 'CH2019' ? scoutBusy : playing
            return (
              <button key={robot.id} type="button" onClick={() => showPanel(robot.id)} aria-pressed={panel === robot.id}
                aria-label={`${robot.id}, ${robot.name}, ${battery} percent battery`}>
                <span className={`namib-fleet-art namib-actor--${robot.id}`} aria-hidden="true" />
                <span className="namib-fleet-id"><strong><i className={`namib-dot${working ? ' is-live' : ''}`} />{robot.id}</strong><small>{robot.name}</small></span>
                <span className="namib-fleet-battery">
                  <span className="namib-battery" aria-hidden="true"><i style={{ width: `${battery}%` }} /></span> {battery}%
                </span>
              </button>
            )
          })}
        </div>

        <div className="namib-toasts" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`namib-toast is-${toast.tone}`}>
              <Icon name={toast.tone === 'warn' ? 'alert' : toast.tone === 'ok' ? 'shield' : 'route'} size={17} />
              <span>{toast.text}</span>
              {toast.hazard && <button type="button" onClick={() => showPanel('incident', toast.hazard)}>View</button>}
              <button type="button" className="namib-toast-close" aria-label="Dismiss notification"
                onClick={() => setToasts((list) => list.filter((entry) => entry.id !== toast.id))}><Icon name="close" size={14} /></button>
            </div>
          ))}
        </div>

        <ScoutDock scout={scout} pathCoverage={pathCoverage} onMode={changeScoutMode} onScanTo={scanTo}
          onScan={scanNow} onStop={() => updateScout(stop)}
          clickTarget={view === 'field' && !arrived && scout.mode === 'manual' ? clickTarget : null} onClickTarget={setClickTarget} />

        <section className="namib-panel" id="namib-controls" tabIndex={-1} aria-label="Mission controls">
          {panel !== 'mission' && (
            <button className="namib-back" aria-label="Back to mission" title="Back to mission (Esc)" onClick={() => openPanel('mission')} type="button">
              <Icon name="close" size={18} />
            </button>
          )}
          <div className="namib-panel-body" key={`${panel}-${sim.incident}`}>

            {panel === 'mission' && (
              <>
                <div className="namib-panel-heading">
                  <span className="namib-panel-icon"><Icon name={view === 'base' ? 'radio' : 'map'} size={18} /></span>
                  <span>{view === 'base' ? 'Base camp' : 'Field mission'}</span>
                  <span className={`namib-state is-${missionTone}`}>{missionLabel}</span>
                </div>
                <h1>{'place' in target ? targetName : 'Chosen point'}</h1>
                <p className="namib-location">Namib-Naukluft National Park</p>

                {view === 'base' ? (
                  <div className="namib-telemetry">
                    <div><span><Icon name="route" size={17} /> Route</span><strong>{summary(current)}</strong></div>
                    <div><span><Icon name="locate" size={17} /> Explorer position</span><strong>{explorer.at.map((value) => value.toFixed(4)).join(', ')}</strong></div>
                    <div><span><Icon name="check" size={17} /> Departure checks</span><strong>{completed}/3</strong></div>
                    <div><span><Icon name="alert" size={17} /> Hazards spotted</span><strong>{known.length ? `${known.length} unconfirmed` : 'None reported'}</strong></div>
                    <div><span><Icon name="radar" size={17} /> Camera scout</span><strong>{scoutStatus(scout)}</strong></div>
                    <div><span><Icon name="gauge" size={17} /> Route progress</span><strong>{progress}%</strong></div>
                  </div>
                ) : !started ? (
                  <>
                    <label className="namib-destination">
                      <span>Destination</span>
                      <span className="namib-select">
                        <Icon name="pin" size={17} />
                        <select value={'place' in target ? target.place : 'point'} onChange={(event) => headFor(event.currentTarget.value as PlaceId)}>
                          {destinationIds.map((id) => <option key={id} value={id}>{places[id].name}</option>)}
                          {'point' in target && <option value="point" disabled>Chosen point</option>}
                        </select>
                      </span>
                    </label>
                    <fieldset className="namib-choices">
                      <legend>Choose a route <small>or click any track on the map</small></legend>
                      <div className="namib-options">
                        {options.map((option, index) => (
                          <label key={option.names.join('>') + index} className={`namib-choice${index === choice ? ' is-selected' : ''}${option.hazards.length ? ' is-flagged' : ''}`}>
                            <input type="radio" name="namib-route" checked={index === choice}
                              aria-label={`${summary(option)}, ${minutes(option.ms)} minutes`} onChange={() => setChoice(index)} />
                            <span className="namib-choice-text">
                              <strong>{via ? `Via your point: ${summary(option)}` : summary(option)}</strong>
                              <small>{minutes(option.ms)} min · {km(option)} km{index === 0 && !via ? ' · safest' : ''}</small>
                              {option.hazards.length > 0 && (
                                <span className="namib-option-hazards">
                                  {option.hazards.map((hazard) => <span key={hazard.id} className="namib-badge is-warn"><Icon name="alert" size={11} /> {hazard.title}</span>)}
                                </span>
                              )}
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    {via && (
                      <p className="namib-via"><Icon name="pin" size={14} /> Routing through your point<button type="button" onClick={clearVia}>Clear</button></p>
                    )}
                    <fieldset className="namib-checklist">
                      <legend>Before departure
                        <span className="namib-meter" aria-hidden="true"><i style={{ width: `${completed / 3 * 100}%` }} /></span>
                        <span>{completed}/3</span>
                      </legend>
                      {checklist.map((item, index) => (
                        <label key={item.title} className={checked[index] ? 'is-done' : ''}>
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
                  <div className="namib-progress">
                    <div><strong>{summary(current)}</strong><span>{progress}%</span></div>
                    <progress aria-label="Mission progress" value={progress} max={100} className={playing ? 'is-live' : ''} />
                    <div className="namib-progress-meta">
                      <span><Icon name="clock" size={15} /> {arrived ? 'Arrived' : waiting ? 'Waiting' : `≈ ${minutes(current.ms)} min left · ${km(current)} km`}</span>
                      <span className="namib-segment is-small" role="group" aria-label="Playback speed">
                        {speeds.map((value) => (
                          <button key={value} type="button" aria-pressed={speed === value} aria-label={`Speed ${value}x`}
                            onClick={() => chooseSpeed(value)}>{value}×</button>
                        ))}
                      </span>
                    </div>
                    <p>{arrived ? 'The explorer has reached the destination.' : `${playing ? '' : 'Paused · '}${explorerStatus(explorer, started)}`}</p>
                  </div>
                )}

                {view === 'field' && !arrived && (
                  <div className="namib-walk">
                    <div className="namib-walk-head">
                      <span>Explorer movement <kbd>W</kbd></span>
                      <span className="namib-segment is-small" role="group" aria-label="Explorer movement">
                        <button type="button" aria-pressed={walkMode === 'route'} onClick={() => changeWalkMode('route')}>Follow route</button>
                        <button type="button" aria-pressed={walkMode === 'free'} onClick={() => changeWalkMode('free')}>Free walk</button>
                      </span>
                    </div>
                    <p className="namib-walk-hint"><Icon name="pin" size={13} /> {walkMode === 'free'
                      ? 'Click anywhere on the map: the explorer walks there, off-track if needed.'
                      : `Click any track on the map to route through it to ${targetName}.`}</p>
                    {started && (
                      <div className="namib-walk-routes is-places" role="group" aria-label="Head for">
                        {destinationIds.map((id) => (
                          <button key={id} type="button" aria-pressed={'place' in target && target.place === id && !waiting} onClick={() => headFor(id)}>
                            <strong>{places[id].name}</strong>
                          </button>
                        ))}
                      </div>
                    )}
                    {started && via && (
                      <p className="namib-via"><Icon name="pin" size={14} /> Routing through your point<button type="button" onClick={clearVia}>Clear</button></p>
                    )}
                  </div>
                )}

                {known.length > 0 && (
                  <div className="namib-hazard-list">
                    {known.map((hazard) => (
                      <button key={hazard.id} type="button" onClick={() => openPanel('incident', hazard.id)}
                        className={`namib-alert-link${hazard.severity === 'caution' ? ' is-caution' : ''}`}>
                        <Icon name="alert" size={18} /> {hazard.title}{hazardsAhead.includes(hazard) ? ' · on your route' : ''}<Icon name="chevron" size={16} />
                      </button>
                    ))}
                  </div>
                )}

                {view === 'field' && !arrived && (
                  <button className="namib-primary" type="button" disabled={completed !== 3} onClick={playOrPause}>
                    <Icon name={playing ? 'pause' : 'play'} size={19} />
                    {playing ? 'Pause mission' : started ? 'Resume mission' : 'Start mission'}
                    <kbd>Space</kbd>
                  </button>
                )}
                {view === 'field' && !started && completed !== 3 && (
                  <p className="namib-hint">Tick the {3 - completed} remaining check{completed === 2 ? '' : 's'} to unlock the start.</p>
                )}
                {view === 'field' && started && <button className="namib-secondary" type="button" onClick={resetMission}><Icon name="reset" size={17} /> Reset mission</button>}
              </>
            )}

            {panel === 'incident' && incident && (
              <>
                <div className="namib-panel-heading"><span className="namib-panel-icon is-amber"><Icon name="alert" size={18} /></span><span>Scout observation</span></div>
                <h1>{incident.title}</h1>
                <p className="namib-location">CH2019 · {incident.severity === 'avoid' ? 'Avoid' : 'Caution'} · Unconfirmed</p>
                {incident.id === 'snake' ? (
                  <figure className="namib-evidence">
                    <img src="/namib/scout-frame.jpg" alt="Illustrative scout camera frame of a possible snake on a gravel trail" />
                    <figcaption><Icon name="camera" size={15} /> Simulated camera evidence <span className="namib-rec">REC</span></figcaption>
                  </figure>
                ) : (
                  <div className={`namib-sensor is-${incident.severity}`}>
                    <Icon name="camera" size={22} />
                    <strong>{incident.title.toUpperCase()}</strong>
                    <span>Simulated mast-camera reading</span>
                  </div>
                )}
                {incident.id === 'snake' ? (
                  <>
                    <div className="namib-evidence-summary">
                      {incidentView ? <>
                        <strong>{incidentView.evidence.received_count} receipts · {incidentView.evidence.distinct_count} observation</strong>
                        <small>{incidentView.evidence.calculation_rule}</small>
                      </> : <>
                        <strong>Seen by CH2019</strong>
                        <small>{incidentLoadError ? 'Shared incident evidence could not be loaded.' : 'Loading shared incident evidence…'}</small>
                      </>}
                    </div>
                    {incidentView && (
                      <details className="namib-receipts">
                        <summary>View source receipts</summary>
                        {incidentView.evidence.receipts.map((receipt) => (
                          <div key={receipt.id}>{receipt.id} · {receipt.source_observation_id} · {receipt.received_at}</div>
                        ))}
                      </details>
                    )}
                    <a className="namib-alert-link" href={incidentView?.incident.deep_link ?? `/#/incidents/${snakeIncident}`}>
                      <Icon name="shield" size={18} /> Open incident review · {snakeIncident}<Icon name="chevron" size={16} />
                    </a>
                  </>
                ) : (
                  <div className="namib-evidence-summary"><strong>Seen by CH2019</strong><small>{incident.detail}</small></div>
                )}
                {guideFor[incident.id] && (
                  <button type="button" className="namib-secondary" onClick={() => setGuide(guideFor[incident.id]!)}>
                    <Icon name="book" size={18} /> Field guide · {incident.title}
                  </button>
                )}
                {hazardsAhead.includes(incident) && !arrived ? (
                  betterWay ? (
                    <>
                      <div className="namib-suggestion">
                        <span>Safest way to {targetName}</span>
                        <strong>{summary(betterWay)}</strong>
                        <small>{minutes(betterWay.ms)} min · {km(betterWay)} km · current route {minutes(current.ms)} min</small>
                        <span className={`namib-badge ${suggestionStatus === 'Checked · clear' ? 'is-ok' : 'is-info'}`}>{suggestionStatus}</span>
                        {betterWay.hazards.length > 0 && <small>Still passes: {betterWay.hazards.map((hazard) => hazard.title).join(', ')}</small>}
                      </div>
                      <button className="namib-primary" type="button" onClick={applySafest}>Use safest route <Icon name="arrow" size={19} /></button>
                      <button className="namib-secondary" type="button" onClick={() => openPanel('mission')}>Keep current route</button>
                    </>
                  ) : (
                    <p className="namib-note is-warn"><Icon name="alert" size={16} /> No other way to {targetName} avoids this. Go carefully or pick another destination.</p>
                  )
                ) : (
                  <p className="namib-note"><Icon name="radar" size={16} /> Not on the explorer's route. {scoutStatus(scout)}</p>
                )}
              </>
            )}

            {selectedRobot && (
              <>
                <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="signal" size={18} /></span><span>Robot telemetry</span></div>
                <h1>{selectedRobot.id}</h1>
                <p className="namib-location">{selectedRobot.name}</p>
                <div className="namib-telemetry">
                  <div><span><Icon name="battery" size={17} /> Battery</span><strong>{selectedRobot.battery - (started ? 1 : 0)}%</strong></div>
                  <div><span><Icon name="radio" size={17} /> Signal</span><strong>{selectedRobot.id === 'CH2019' ? '−71' : '−68'} dBm</strong></div>
                  <div><span><Icon name="pin" size={17} /> Position</span><strong>{positions[selectedRobot.id].map((value) => value.toFixed(4)).join(', ')}</strong></div>
                  {selectedRobot.id === 'CH2019' && <>
                    <div><span><Icon name={scout.mode === 'auto' ? 'sparkle' : 'hand'} size={17} /> Mode</span><strong>{scout.mode === 'auto' ? 'Automatic' : 'Manual'}</strong></div>
                    <div><span><Icon name="radar" size={17} /> Task</span><strong>{scoutStatus(scout)}</strong></div>
                    <div><span><Icon name="alert" size={17} /> Hazards spotted</span><strong>{known.length}/{hazards.length}</strong></div>
                  </>}
                </div>
                {selectedRobot.id === 'CH2019' && known.length > 0 && (
                  <button className="namib-primary" type="button" onClick={() => openPanel('incident', known.at(-1)!.id)}>Open latest observation <Icon name="arrow" size={19} /></button>
                )}
              </>
            )}

            {panel === 'explorer' && (
              <>
                <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="locate" size={18} /></span><span>Field status</span></div>
                <h1>Explorer</h1>
                <p className="namib-location">Simulated GPS position</p>
                <div className="namib-telemetry">
                  <div><span>Mission</span><strong>{missionLabel}</strong></div>
                  <div><span>Progress</span><strong>{progress}%</strong></div>
                  <div><span>Time left</span><strong>{arrived || waiting ? '—' : `≈ ${minutes(current.ms)} min`}</strong></div>
                  <div><span>Movement</span><strong>{walkMode === 'free' ? 'Free walk' : 'Follow route'}</strong></div>
                  <div><span>Status</span><strong>{explorerStatus(explorer, started)}</strong></div>
                  <div><span>Position</span><strong>{explorer.at.map((value) => value.toFixed(4)).join(', ')}</strong></div>
                </div>
              </>
            )}
          </div>
        </section>
      </main>
      {guide && <FieldGuide initialArticle={guide === 'index' ? undefined : guide} position={explorer.at} onClose={() => setGuide(null)} />}
    </div>
  )
}
