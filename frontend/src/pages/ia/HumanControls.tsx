import { useState } from 'react'
import { api, type JuryKey, type SelfTest } from '../../api'
import { getPin, setPin as rememberPin } from '../../pin'
import { Icon } from './icons'
import { usePoll } from '../../usePoll'

function explain(error: unknown, conflict = 'Déjà 10 clés jury actives : révoquez-les d’abord.'): string {
  const msg = (error as Error).message
  if (msg.startsWith('HTTP 403')) return 'Refusé : code PIN du cockpit incorrect.'
  if (msg.startsWith('HTTP 409')) return conflict
  if (msg.startsWith('HTTP 429')) return 'Trop de codes faux : contrôles bloqués 5 minutes.'
  if (msg.startsWith('HTTP 503')) return 'Indisponible : configurez un code PIN distinct sur le serveur.'
  return `Échec : ${msg}`
}

const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

// What only a person can do: cut every assistant off, hand a temporary key to a jury member,
// and check that nobody rewrote the log.
export function HumanControls({
  linkActive,
  juryKeys,
  endpoint,
  onChange,
}: {
  linkActive: boolean
  juryKeys: number
  endpoint: string
  onChange: () => void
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
      return linkActive ? 'Liaison coupée : plus aucune IA ne peut joindre le site.' : 'Liaison rétablie.'
    })

  const createKey = () =>
    run(async () => {
      const created = await api.createJuryKey(pin)
      setJury(created)
      setCopied(false)
      return `Clé jury créée, valable jusqu’à ${hour(created.expires_at)}. Elle ne sera plus affichée ensuite.`
    })

  const revoke = () =>
    run(async () => {
      const { revoked } = await api.revokeJuryKeys(pin)
      setJury(null)
      return revoked === 1 ? '1 clé jury révoquée.' : `${revoked} clés jury révoquées.`
    })

  const selfTest = () =>
    run(async () => {
      setAudit(null)
      const result = await api.selfTest(pin)
      setAudit(result)
      return result.held === result.total
        ? `${result.held} attaques lancées, ${result.held} repoussées.`
        : `Attention : ${result.total - result.held} défense(s) n’ont pas tenu.`
    })

  const replay = () =>
    run(async () => {
      await api.replayDemo(pin)
      return 'Rediffusion lancée : suivez la piste. À la fin, validez la proposition de l’IA.'
    }, 'Une rediffusion est déjà en cours.')

  const config = jury
    ? JSON.stringify({ mcpServers: { namib: { url: endpoint, headers: { Authorization: `Bearer ${jury.key}` } } } }, null, 2)
    : ''

  return (
    <section className={`deck${linkActive ? '' : ' is-cut'}`} aria-labelledby="ia-controle">
      <header className="deck-head">
        <div>
          <h2 id="ia-controle">Contrôle humain</h2>
          <p className="muted">Ce que seule une personne peut faire, avec le code du cockpit.</p>
        </div>
        <label className="deck-pin">
          Code PIN du cockpit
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
          <h3>{linkActive ? 'Liaison IA ouverte' : 'Liaison IA coupée'}</h3>
          <p>
            {linkActive
              ? 'En cas de doute, coupez : toute demande d’IA sera refusée.'
              : 'Aucune IA ne peut joindre le site tant que vous ne rétablissez pas la liaison.'}
          </p>
          <button type="button" className={linkActive ? 'danger-button' : ''} onClick={toggleLink}>
            {linkActive ? 'Couper la liaison IA' : 'Rétablir la liaison'}
          </button>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="cle" size={26} />
          </span>
          <h3>Clés jury</h3>
          <p>Lecture seule, valables 30 minutes. {juryKeys === 1 ? '1 clé active.' : `${juryKeys} clés actives.`}</p>
          <div className="tile-actions">
            <button type="button" onClick={createKey}>
              Créer une clé jury
            </button>
            {juryKeys > 0 && (
              <button type="button" className="ghost" onClick={revoke}>
                Tout révoquer
              </button>
            )}
          </div>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="cible" size={26} />
          </span>
          <h3>Audit des défenses</h3>
          <p>Le serveur lance 13 attaques réelles contre lui-même et montre ce qui tient.</p>
          <button type="button" onClick={selfTest}>
            Tester les défenses
          </button>
        </article>

        <article className="tile">
          <span className="tile-icon">
            <Icon name="rediffusion" size={26} />
          </span>
          <h3>Rediffusion de la démo</h3>
          <p>Le serveur rejoue le scénario du jury en 20 secondes, par le vrai code, marqué « rediffusion ».</p>
          <button type="button" onClick={replay}>
            Rejouer la démo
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
            {copied ? 'Configuration copiée' : 'Copier la configuration avec cette clé'}
          </button>
        </div>
      )}

      {audit && (
        <div className="audit-wrap">
          <p className="audit-score" aria-hidden="true">
            {audit.held}
            <span>/{audit.total}</span>
          </p>
          <ol className="audit" aria-label="Résultat de l'audit des défenses">
            {audit.checks.map((c, i) => (
              <li key={c.attack} className={c.held ? 'held' : 'failed'} style={{ animationDelay: `${i * 90}ms` }}>
                <span className="audit-mark" aria-hidden="true">
                  {c.held ? '✓' : '✗'}
                </span>
                <span>
                  <strong>{c.attack}</strong>
                  <br />
                  <small>{c.held ? c.defence : 'défense en échec'}</small>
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
              ? `Journal scellé : ${seal.checked} événements vérifiés, aucun n’a été modifié (sceau ${seal.head}).`
              : `Journal altéré : la chaîne est rompue${seal.broken_at && seal.broken_at > 0 ? ` à l’événement ${seal.broken_at}` : ''}.`}{' '}
            <a href="/api/mcp/activity/export" download>
              Télécharger le journal scellé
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
