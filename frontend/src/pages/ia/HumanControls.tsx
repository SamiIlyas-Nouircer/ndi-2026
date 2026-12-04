import type { Audit } from './gates'
import { useState } from 'react'
import { api, type JuryKey, type SelfTest } from '../../api'
import { getPin, setPin as rememberPin } from '../../pin'
import { Icon } from './icons'
import { usePoll } from '../../usePoll'

function explain(error: unknown, conflict = 'Already 10 active jury keys: revoke them first.'): string {
  const msg = (error as Error).message
  if (msg.startsWith('HTTP 403')) return 'Refused: wrong cockpit PIN.'
  if (msg.startsWith('HTTP 409')) return conflict
  if (msg.startsWith('HTTP 429')) return 'Too many wrong codes: controls locked for 5 minutes.'
  if (msg.startsWith('HTTP 503')) return 'Unavailable: set a separate PIN on the server.'
  return `Failed: ${msg}`
}

const hour = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

// What only a person can do: cut every assistant off, hand a temporary key to a jury member,
// and check that nobody rewrote the log.
export function HumanControls({
  linkActive,
  juryKeys,
  endpoint,
  onChange,
  onAudit,
  onWatch,
}: {
  linkActive: boolean
  juryKeys: number
  endpoint: string
  onChange: () => void
  onAudit?: (audit: Audit | null) => void // told when the audit starts, ends or fails
  onWatch?: () => void // told when something worth watching on the model begins (audit, replay)
}) {
  const { data: seal } = usePoll(api.mcpSeal, 5000)
  const [pin, setPin] = useState(getPin)
  const [message, setMessage] = useState<string | null>(null)
  const [jury, setJury] = useState<JuryKey | null>(null)
  const [copied, setCopied] = useState(false)
  const [audit, setAudit] = useState<SelfTest | null>(null)

  const run = async (action: () => Promise<string>, conflict?: string) => {
    try {
      setMessage(await action())
    } catch (e) {
      setMessage(explain(e, conflict))
    } finally {
      onChange()
    }
  }

  const toggleLink = () =>
    run(async () => {
      await api.setMcpLink(!linkActive, pin)
      return linkActive ? 'Link cut: no AI can reach the site any more.' : 'Link restored.'
    })

  const createKey = () =>
    run(async () => {
      const created = await api.createJuryKey(pin)
      setJury(created)
      setCopied(false)
      return `Jury key created, valid until ${hour(created.expires_at)}. It will not be shown again.`
    })

  const revoke = () =>
    run(async () => {
      const { revoked } = await api.revokeJuryKeys(pin)
      setJury(null)
      return revoked === 1 ? '1 jury key revoked.' : `${revoked} jury keys revoked.`
    })

  const selfTest = () =>
    run(async () => {
      setAudit(null)
      onAudit?.({ running: true })
      onWatch?.()
      const result = await api.selfTest(pin).catch((failed: unknown) => {
        onAudit?.(null)
        throw failed
      })
      setAudit(result)
      onAudit?.({ running: false, held: result.held, total: result.total })
      return result.held === result.total
        ? `${result.held} attacks launched, ${result.held} repelled.`
        : `Warning: ${result.total - result.held} defence(s) did not hold.`
    })

  const replay = () =>
    run(async () => {
      onWatch?.()
      await api.replayDemo(pin)
      return 'Replay started: watch the line of checks. At the end, approve the AI’s proposal.'
    }, 'A replay is already running.')

  const config = jury
    ? JSON.stringify({ mcpServers: { namib: { url: endpoint, headers: { Authorization: `Bearer ${jury.key}` } } } }, null, 2)
    : ''

  return (
    <section className={`deck${linkActive ? '' : ' is-cut'}`} aria-labelledby="ia-controle">
      <header className="deck-head">
        <div>
          <h2 id="ia-controle">Human control</h2>
          <p className="muted">What only a person can do, with the cockpit’s PIN.</p>
        </div>
        <label className="deck-pin">
          Cockpit PIN
          <input
            type="password"
            autoComplete="off"
            value={pin}
            onInput={(e) => {
              rememberPin((e.target as HTMLInputElement).value)
              setPin(getPin())
            }}
          />
        </label>
      </header>

      <div className="deck-tiles">
        <article className="tile tile-link">
          <span className={`lever${linkActive ? '' : ' is-off'}`} aria-hidden="true">
            <span className="lever-knob" />
          </span>
          <h3>{linkActive ? 'AI link open' : 'AI link cut'}</h3>
          <p>
            {linkActive
              ? 'When in doubt, cut it: every AI request will be refused.'
              : 'No AI can reach the site until you restore the link.'}
          </p>
          <button type="button" className={linkActive ? 'danger-button' : ''} onClick={toggleLink}>
            {linkActive ? 'Cut the AI link' : 'Restore the link'}
          </button>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="cle" size={26} />
          </span>
          <h3>Jury keys</h3>
          <p>Read-only, valid for 30 minutes. {juryKeys === 1 ? '1 active key.' : `${juryKeys} active keys.`}</p>
          <div className="tile-actions">
            <button type="button" onClick={createKey}>
              Create a jury key
            </button>
            {juryKeys > 0 && (
              <button type="button" className="ghost" onClick={revoke}>
                Revoke all
              </button>
            )}
          </div>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="cible" size={26} />
          </span>
          <h3>Defence audit</h3>
          <p>The server launches 13 real attacks against itself and shows what holds.</p>
          <button type="button" onClick={selfTest}>
            Test the defences
          </button>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="rediffusion" size={26} />
          </span>
          <h3>Demo replay</h3>
          <p>The server replays the jury scenario in 20 seconds, through the real code, marked “replay”.</p>
          <button type="button" onClick={replay}>
            Replay the demo
          </button>
        </article>
      </div>

      {message && (
        <p role="status" className="deck-status">
          {message}
        </p>
      )}

      {jury && (
        <div className="jury-key">
          <p>
            <code>{jury.key}</code>
          </p>
          <pre>{config}</pre>
          <button
            type="button"
            className="ghost"
            onClick={() =>
              navigator.clipboard.writeText(config).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? 'Configuration copied' : 'Copy the configuration with this key'}
          </button>
        </div>
      )}

      {audit && (
        <div className="audit-wrap">
          <p className="audit-score" aria-hidden="true">
            {audit.held}
            <span>/{audit.total}</span>
          </p>
          <ol className="audit" aria-label="Result of the defence audit">
            {audit.checks.map((c, i) => (
              <li key={c.attack} className={c.held ? 'held' : 'failed'} style={{ animationDelay: `${i * 90}ms` }}>
                <span className="audit-mark" aria-hidden="true">
                  {c.held ? '✓' : '✗'}
                </span>
                <span>
                  <strong>{c.attack}</strong>
                  <br />
                  <small>{c.held ? c.defence : 'defence failed'}</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {seal && (
        <div className={`seal ${seal.intact ? 'is-intact' : 'is-broken'}`}>
          <WaxSeal intact={seal.intact} />
          <p>
            {seal.intact
              ? `Sealed log: ${seal.checked} events checked, none was altered (seal ${seal.head}).`
              : `Log altered: the chain is broken${seal.broken_at && seal.broken_at > 0 ? ` at event ${seal.broken_at}` : ''}.`}{' '}
            <a href="/api/mcp/activity/export" download>
              Download the sealed log
            </a>
          </p>
        </div>
      )}
    </section>
  )
}

// A wax seal: whole while the chain of SHA-256 holds, cracked when a line was rewritten.
const SCALLOPS = Array.from({ length: 32 }, (_, i) => {
  const angle = (i / 32) * 2 * Math.PI
  const radius = i % 2 ? 20.5 : 23.5
  return `${(24 + radius * Math.cos(angle)).toFixed(1)} ${(24 + radius * Math.sin(angle)).toFixed(1)}`
}).join(' ')

function WaxSeal({ intact }: { intact: boolean }) {
  return (
    <svg className="wax" viewBox="0 0 48 48" width="58" height="58" aria-hidden="true" focusable="false">
      <polygon points={SCALLOPS} />
      <circle cx="24" cy="24" r="14.5" />
      <path d={intact ? 'm17.5 24.5 4.5 4.5 9-10' : 'm18 18 12 12m0-12L18 30'} />
    </svg>
  )
}
