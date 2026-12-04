import { useState } from 'react'
import { api, type McpAction, type McpActionStatus } from '../api'
import { getPin, setPin as rememberPin } from '../pin'
import { usePoll } from '../usePoll'

const DONE: Record<Exclude<McpActionStatus, 'en_attente'>, string> = {
  validee: '✅ validée',
  refusee: '✋ refusée',
  retiree: "↩ retirée par l'IA",
  expiree: '⌛ expirée sans réponse',
}

const minutesLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 60_000))

function explain(error: unknown): string {
  const msg = (error as Error).message
  if (msg.startsWith('HTTP 403')) return 'Refusé : code PIN du cockpit incorrect.'
  if (msg.startsWith('HTTP 409')) return 'Déjà traitée ou expirée.'
  if (msg.startsWith('HTTP 429')) return 'Trop de codes faux : contrôles bloqués 5 minutes.'
  if (msg.startsWith('HTTP 503')) return 'Validation indisponible : configurez un code PIN distinct sur le serveur.'
  return `Échec : ${msg}`
}

// What an assistant proposed through MCP. Only a person, here, can make it happen.
// `banner`: on every page, only while something waits. `page`: full list on the IA page.
export function McpProposals({ variant }: { variant: 'banner' | 'page' }) {
  const { data, refresh } = usePoll(api.mcpActions, 3000)
  const [pin, setPin] = useState(getPin)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (!data) return variant === 'page' ? <p aria-busy="true">Recherche des propositions…</p> : null
  const waiting = data.actions.filter((a) => a.status === 'en_attente')
  const history = data.actions.filter((a) => a.status !== 'en_attente')
  if (variant === 'banner' && waiting.length === 0) return null

  const decide = async (a: McpAction, decision: 'valider' | 'refuser') => {
    setBusy(a.id)
    try {
      const done = await api.decideMcpAction(a.id, decision, pin)
      setMessage(decision === 'valider' ? `${a.id} validée ${done.result_ref ?? ''}`.trim() : `${a.id} refusée`)
    } catch (e) {
      setMessage(explain(e))
    } finally {
      setBusy(null)
      refresh()
    }
  }

  const pinField = data.pin_required && (
    <label className="inline">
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
  )

  const cards = waiting.map((a) => (
    <div key={a.id} className="proposal" role="group" aria-label={`Proposition ${a.id}`}>
      <p>
        <span aria-hidden="true">🤖 </span>
        <strong>L'IA propose :</strong> {a.summary}
        <br />
        <small>
          {a.id} · expire dans {minutesLeft(a.expires_at)} min
        </small>
      </p>
      <div className="actions">
        <button type="button" disabled={busy === a.id} onClick={() => decide(a, 'valider')}>
          Valider
        </button>
        <button type="button" className="ghost" disabled={busy === a.id} onClick={() => decide(a, 'refuser')}>
          Refuser
        </button>
      </div>
    </div>
  ))

  if (variant === 'banner') {
    return (
      <section className="proposals" aria-label="Propositions de l'IA à valider" aria-live="assertive">
        {cards}
        {pinField}
        {message && <p role="status">{message}</p>}
      </section>
    )
  }

  return (
    <>
      <h2>À valider</h2>
      {waiting.length === 0 ? (
        <p className="muted">Rien à valider : l'IA n'a rien proposé pour le moment.</p>
      ) : (
        <div className="proposals inline-proposals">
          {cards}
          {pinField}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {history.length > 0 && (
        <ul className="list decided">
          {history.map((a) => (
            <li key={a.id} className="card">
              <strong>{DONE[a.status as keyof typeof DONE]}</strong> {a.result_ref ?? ''} · {a.summary}
              <br />
              <small className="muted">{a.id}</small>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
