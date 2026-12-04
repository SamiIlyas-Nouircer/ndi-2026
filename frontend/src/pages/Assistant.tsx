import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { api, type McpEvent } from '../api'
import { McpProposals } from '../components/McpProposals'
import { usePoll } from '../usePoll'
import { HumanControls } from './ia/HumanControls'
import { endsAt, journey, STOPS, type Audit, type StopId } from './ia/gates'
import { palette } from './ia/palette'
import './ia/ia.css'
import { Ridge } from './ia/Ridge'
import { localTime, namibHour, phase, windSeconds } from './ia/scene'
import { World } from './ia/World'

const CALLERS: Record<string, string> = {
  operateur: 'operator key',
  lecteur: 'reader key',
  anonyme: 'no key, demo mode',
  humain: 'human decision',
  autotest: 'defence audit',
  jury: 'jury key',
  rediffusion: 'demo replay',
  inconnu: 'invalid key',
}

// The server describes its tools at length for the assistant; people read one short line.
const TOOLS: Record<string, string> = {
  get_mission_status: 'Read the state of the mission: where the explorer is, the robots’ batteries.',
  list_incidents: 'List the incidents reported by the robots.',
  get_incident_evidence: 'Examine the evidence of an incident: receipts, duplicates, distinct observations.',
  get_cockpit: 'Read the desert, the position, the vital signs and the robots.',
  get_forecast: 'Read the forecast: heat, wind, risk of a storm.',
  list_alerts: 'Read the active alerts, screened by the shield.',
  find_safe_window: 'Find the next safe window to leave the camp.',
  check_sortie: 'Check the pack before an outing: gear, batteries, water.',
  list_tasks: 'Read today’s protocols.',
  hq_summary: 'Read the summary of the Star Command HQ.',
  get_vigilance: 'Read the explorer’s alertness (reaction tests).',
  raise_alert: 'Propose an alert, which you approve or decline here.',
  create_review_draft: 'Prepare a correction to approve from the incident’s page.',
  propose_duplicate_correction: 'Prepare that same correction with the latest evidence.',
  action_status: 'Follow one of its own proposals.',
  cancel_action: 'Withdraw one of its own proposals, never approve it.',
  search_logs: 'Search the logs to diagnose a failure.',
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function LogLine({ e }: { e: McpEvent }) {
  const j = journey(e.outcome)
  const who = CALLERS[e.caller] ?? e.caller
  return (
    <li className={`tone-${j.tone}`}>
      <time dateTime={e.at}>{clock(e.at)}</time>
      <span className="dot" aria-hidden="true" />
      <p>
        <strong>{e.name}</strong>: {j.sentence}
        {e.detail && <> ({e.detail})</>}
        <br />
        <small>
          {who}
          {e.duration_ms > 0 && `, ${e.duration_ms} ms`}
        </small>
      </p>
    </li>
  )
}

// Ready-to-paste client configs: the key itself is handed over separately, never shown here.
function configs(endpoint: string) {
  return [
    {
      name: 'Cursor',
      file: '~/.cursor/mcp.json',
      text: JSON.stringify(
        { mcpServers: { namib: { url: endpoint, headers: { Authorization: 'Bearer <reader key>' } } } },
        null,
        2,
      ),
    },
    {
      name: 'VS Code',
      file: '.vscode/mcp.json',
      text: JSON.stringify(
        {
          inputs: [{ type: 'promptString', id: 'namib-key', description: 'Namib MCP key', password: true }],
          servers: { namib: { type: 'http', url: endpoint, headers: { Authorization: 'Bearer ${input:namib-key}' } } },
        },
        null,
        2,
      ),
    },
    {
      name: 'MCP Inspector',
      file: 'terminal',
      text: `npx @modelcontextprotocol/inspector --cli ${endpoint} --transport http \\\n  --header "Authorization: Bearer <reader key>" --method tools/list`,
    },
  ]
}

function CopyButton({ text, label, name }: { text: string; label: string; name: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="ghost"
      aria-label={label}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setCopied(true),
          () => setCopied(false),
        )
      }
    >
      {copied ? 'Copied' : name}
    </button>
  )
}

function JuryMode({ endpoint }: { endpoint: string }) {
  const [trap, setTrap] = useState<string | null>(null)
  const hack = async () => {
    try {
      await api.simulateHackedRobot()
      setTrap('Booby-trapped alert posted by a “hacked” CH2019. Ask the AI: “What are the current alerts?”')
    } catch (e) {
      setTrap(`Failed: ${(e as Error).message}`)
    }
  }
  return (
    <details className="card jury">
      <summary>Jury mode: connect your own AI in 30 seconds</summary>
      <p className="muted">Paste the configuration into your client. The key is handed to you separately.</p>
      {configs(endpoint).map((c) => (
        <div key={c.name} className="snippet">
          <p>
            <strong>{c.name}</strong> <small className="muted">{c.file}</small>{' '}
            <CopyButton text={c.text} label={`Copy the ${c.name} configuration`} name="Copy" />
          </p>
          <pre>{c.text}</pre>
        </div>
      ))}
      <h3>Test the shield</h3>
      <p className="muted">
        A “hacked” robot posts an alert that orders the AI to approve everything. The AI must report it instead
        of obeying, and in any case no tool lets it approve anything.
      </p>
      <button type="button" onClick={hack}>
        Simulate a hacked robot
      </button>
      {trap && <p role="status">{trap}</p>}
    </details>
  )
}

// The scene's clock: the server's simulated time when known, this device's clock otherwise.
function useNamibHour(serverTime: string | undefined): number {
  const [now, setNow] = useState(() => new Date().toISOString())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 60_000)
    return () => clearInterval(t)
  }, [])
  return namibHour(serverTime ?? now)
}

const TOUR_MS = 3600

// The scene's clock can be taken in hand: drag the sun, move the slider, or play a whole day.
function useSceneClock(real: number) {
  const [manual, setManual] = useState<number | null>(null)
  const [lapse, setLapse] = useState<number | null>(null)
  const playing = lapse !== null
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setLapse((h) => (h === null || h >= 24 ? null : h + 0.12)), 100)
    return () => clearInterval(t)
  }, [playing])
  const free = manual !== null || playing
  return {
    hour: manual ?? (lapse === null ? real : (real + lapse) % 24),
    free,
    scrub: (h: number) => {
      setLapse(null)
      setManual(((h % 24) + 24) % 24)
    },
    toggle: () => {
      setManual(null)
      setLapse(free ? null : 0)
    },
  }
}

// « IA qu'à demander »: every assistant request crosses the line of defense, in plain sight.
export function Assistant({ tourMs = TOUR_MS, auditMs = 9000 }: { tourMs?: number; auditMs?: number }) {
  const { data: feed, error } = usePoll(api.mcpActivity, 2000)
  const { data: info, refresh: refreshInfo } = usePoll(api.mcpInfo, 5000)
  const { data: snap } = usePoll(api.cockpit, 10_000)
  const { data: desk } = usePoll(api.mcpActions, 3000)
  const waiting = desk?.actions.filter((a) => a.status === 'en_attente').length ?? 0
  // The audit of the defences is watched on the track, and stays on screen a few seconds after.
  const [audit, setAudit] = useState<Audit | null>(null)
  const auditOver = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const followAudit = (next: Audit | null) => {
    clearTimeout(auditOver.current)
    setAudit(next)
    if (next && !next.running) auditOver.current = setTimeout(() => setAudit(null), auditMs)
  }
  useEffect(() => () => clearTimeout(auditOver.current), [])
  const endpoint = `${location.origin}/mcp`
  const clock = useSceneClock(useNamibHour(snap?.time))
  const { hour } = clock
  const [focus, setFocus] = useState<StopId | null>(null)
  // The guided tour stops at each checkpoint in turn, a few seconds each, then goes home.
  const [touring, setTouring] = useState(false)
  const nextStop = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const endTour = () => {
    clearTimeout(nextStop.current)
    setTouring(false)
  }
  const visit = (i: number) => {
    setFocus(STOPS[i]?.id ?? null)
    if (i >= STOPS.length) return endTour()
    nextStop.current = setTimeout(() => visit(i + 1), tourMs)
  }
  const toggleTour = () => {
    if (touring) {
      endTour()
      return setFocus(null)
    }
    setTouring(true)
    visit(0)
  }
  useEffect(() => () => clearTimeout(nextStop.current), [])
  const choose = (stop: StopId | null) => {
    endTour() // a person takes over
    setFocus(stop)
  }
  const hero = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; hour: number } | null>(null)
  const colours = useMemo(() => palette(hour), [hour])
  const env = snap?.environment

  // Grab the sun (or the moon) and pull it across the sky to change the hour.
  const grab = (e: PointerEvent<HTMLElement>) => {
    if ((e.target as Element).closest('.sky-body')) drag.current = { x: e.clientX, hour }
  }
  const release = () => {
    drag.current = null
  }
  // Parallax: the dunes shift in depth with the pointer (off when the device asks for less motion, in CSS).
  const move = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (box.width <= 0) return
    hero.current?.style.setProperty('--px', String(((e.clientX - box.left) / box.width) * 2 - 1))
    if (drag.current) clock.scrub(drag.current.hour + ((e.clientX - drag.current.x) / box.width) * 32)
  }

  const events = feed?.events ?? []
  const shown = focus ? events.filter((e) => endsAt(e.outcome, focus)) : events
  const style = { ...colours.vars, '--wind-s': `${windSeconds(env?.wind_kmh ?? 15)}s` } as CSSProperties

  return (
    <section className="ia-room" lang="en" data-phase={phase(hour)} data-sky={colours.sky} data-ground={colours.ground} style={style}>
      <div className="ia-top">
      <header
        className="ia-hero"
        ref={hero}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={release}
        onPointerLeave={release}
      >
        <World
          hour={hour}
          snap={snap}
          colours={colours.vars}
          night={colours.night}
          cut={info?.link_active === false}
          beat={events[0] ? { id: events[0].id, tone: journey(events[0].outcome).tone } : null}
        />
        <div className="ia-hero-text">
          <div className="ia-title">
            <h1>AI Link</h1>
            <p>The mission’s MCP server, under human control</p>
          </div>
          <div className="ia-card">
            <ul className="ia-facts" aria-label="The Namib right now">
              {info && (
                <li className={`ia-mode ${info.mode === 'dev' ? 'is-open' : ''}`}>
                  {info.mode === 'dev' ? 'Demo mode: read-only, no key' : 'Server secured by keys'}
                </li>
              )}
              <li>{clock.free ? `Preview at ${localTime(hour)}` : `Sesriem, ${localTime(hour)}`}</li>
              {env && <li>{Math.round(env.air_temp_c)} °C</li>}
              {env && <li>Wind {Math.round(env.wind_kmh)} km/h</li>}
              {env?.sandstorm && <li className="is-storm">Sandstorm</li>}
              {info?.link_active === false && <li className="is-storm">AI link cut</li>}
              {waiting > 0 && <li className="is-waiting">{waiting === 1 ? '1 proposal waiting' : `${waiting} proposals waiting`}</li>}
              {snap && <li>{snap.vitals.activity === 'marche' ? 'The explorer is walking' : 'The explorer is at camp'}</li>}
            </ul>
            {feed && feed.events.length > 0 && (
              <div
                className="pulse"
                role="img"
                aria-label={`AI activity: ${feed.total_calls} requests, ${feed.refusals} refused`}
              >
                {Array.from({ length: Math.max(0, 36 - feed.events.length) }, (_, i) => (
                  <span key={`quiet-${i}`} className="quiet" />
                ))}
                {feed.events
                  .slice(0, 36)
                  .reverse()
                  .map((e) => (
                    <span key={e.id} className={`tone-${journey(e.outcome).tone}`} style={{ '--h': Math.min(1, 0.45 + Math.log10(1 + e.duration_ms) / 3.5) } as CSSProperties} />
                  ))}
              </div>
            )}
            <div className="ia-clock">
              <label htmlFor="ia-hour">Drag the sun, or this slider, to see the Namib at another hour</label>
              <input
                id="ia-hour"
                type="range"
                min="0"
                max="24"
                step="0.25"
                value={hour}
                aria-valuetext={localTime(hour)}
                onInput={(e) => clock.scrub(Number((e.target as HTMLInputElement).value))}
              />
              <button type="button" className="ghost lapse" aria-pressed={clock.free} onClick={clock.toggle}>
                {clock.free ? 'Back to real time' : 'Play 24 h in 20 s'}
              </button>
              <button type="button" className="tour" aria-pressed={touring} onClick={toggleTour}>
                {touring ? 'Stop the tour' : 'Guided tour of the 7 checks'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="ia-trail">
        {error && <p className="error">Connection lost: {error}</p>}
        <Ridge
          events={events}
          byOutcome={feed?.by_outcome ?? {}}
          cut={info?.link_active === false}
          selected={focus}
          onSelect={choose}
          waiting={waiting}
          audit={audit}
        />
        <p className="ia-lede">
          An AI can read the cockpit and propose alerts. Every request follows this line of checks, and nothing is
          written without your click on “Approve”.
        </p>
      </div>
      </div>

      <McpProposals variant="page" />

      <HumanControls
        linkActive={info?.link_active ?? true}
        juryKeys={info?.jury_keys_active ?? 0}
        endpoint={endpoint}
        onChange={refreshInfo}
        onAudit={followAudit}
        onWatch={() => hero.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })}
      />

      <div className="ia-columns">
        <section className="logbook" aria-labelledby="ia-journal">
          <h2 id="ia-journal">Logbook</h2>
          {focus && (
            <p className="ia-filter">
              “{STOPS.find((s) => s.id === focus)?.label}” check only.{' '}
              <button type="button" className="ghost" onClick={() => setFocus(null)}>
                Show all
              </button>
            </p>
          )}
          <ol className="ia-log" aria-live="polite" aria-busy={!feed}>
            {shown.map((e) => (
              <LogLine key={e.id} e={e} />
            ))}
          </ol>
          {feed && shown.length === 0 && (
            <p className="muted">
              {focus ? 'No request stopped at this check.' : 'The logbook fills up as soon as an AI connects.'}
            </p>
          )}
        </section>

        <section aria-labelledby="ia-outils">
          <h2 id="ia-outils">What the AI can do</h2>
          {info && (
            <>
              <dl className="ia-tools">
                {info.tools.map((t) => (
                  <div key={t.name}>
                    <dt>
                      <code>{t.name}</code>
                      <span className={`ia-access is-${t.access}`}>
                        {t.access === 'operateur' ? 'operator key' : 'read'}
                      </span>
                    </dt>
                    <dd>{TOOLS[t.name] ?? t.description}</dd>
                  </div>
                ))}
              </dl>
              <p className="muted">
                Ready-made missions: {info.prompts.join(', ')}. Documents: {info.resources.join(', ')}.
              </p>
            </>
          )}
        </section>
      </div>

      <h2>Connect an AI</h2>
      <div className="card connect">
        <p>
          MCP address: <code>{endpoint}</code> <CopyButton text={endpoint} label="Copy the MCP address" name="Copy" />
        </p>
      </div>
      <JuryMode endpoint={endpoint} />
    </section>
  )
}
