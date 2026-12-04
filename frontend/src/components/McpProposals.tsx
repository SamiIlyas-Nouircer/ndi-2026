import { useState } from 'react'
import { api, type McpAction, type McpActionStatus } from '../api'
import { getPin, setPin as rememberPin } from '../pin'
import { usePoll } from '../usePoll'

const DONE: Record<Exclude<McpActionStatus, 'en_attente'>, string> = {
  validee: 'Approved',
  refusee: 'Declined',
  retiree: 'Withdrawn by the AI',
  expiree: 'Expired without an answer',
}

const minutesLeft = (iso: string) => Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 60_000))

function explain(error: unknown): string {
  const msg = (error as Error).message
  if (msg.startsWith('HTTP 403')) return 'Refused: wrong cockpit PIN.'
  if (msg.startsWith('HTTP 409')) return 'Already handled or expired.'
  if (msg.startsWith('HTTP 429')) return 'Too many wrong codes: controls locked for 5 minutes.'
  if (msg.startsWith('HTTP 503')) return 'Approval unavailable: set a separate PIN on the server.'
  return `Failed: ${msg}`
}

// What an assistant proposed through MCP. Only a person, here, can make it happen.
// `banner`: on every page, only while something waits. `page`: full list on the IA page.
export function McpProposals({ variant }: { variant: 'banner' | 'page' }) {
  const { data, refresh } = usePoll(api.mcpActions, 3000)
  const [pin, setPin] = useState(getPin)
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (!data) return variant === 'page' ? <p aria-busy="true">Looking for proposals…</p> : null
  const waiting = data.actions.filter((a) => a.status === 'en_attente')
  const history = data.actions.filter((a) => a.status !== 'en_attente')
  if (variant === 'banner' && waiting.length === 0) return null

  const decide = async (a: McpAction, decision: 'valider' | 'refuser') => {
    setBusy(a.id)
    try {
      const done = await api.decideMcpAction(a.id, decision, pin)
      setMessage(decision === 'valider' ? `${a.id} approved ${done.result_ref ?? ''}`.trim() : `${a.id} declined`)
    } catch (e) {
      setMessage(explain(e))
    } finally {
      setBusy(null)
      refresh()
    }
  }

  const pinField = data.pin_required && (
    <label className="inline">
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
  )

  const cards = waiting.map((a) => (
    <div key={a.id} className="proposal" role="group" aria-label={`Proposal ${a.id}`}>
      <p>
        <strong>The AI proposes:</strong> {a.summary}
        <br />
        <small>
          {a.id}, expires in {minutesLeft(a.expires_at)} min
        </small>
      </p>
      <div className="actions">
        <button type="button" disabled={busy === a.id} onClick={() => decide(a, 'valider')}>
          Approve
        </button>
        <button type="button" className="ghost" disabled={busy === a.id} onClick={() => decide(a, 'refuser')}>
          Decline
        </button>
      </div>
    </div>
  ))

  if (variant === 'banner') {
    return (
      <section className="proposals" lang="en" aria-label="AI proposals to approve" aria-live="assertive">
        {cards}
        {pinField}
        {message && <p role="status">{message}</p>}
      </section>
    )
  }

  return (
    <>
      <h2>To approve</h2>
      {waiting.length === 0 ? (
        <p className="muted">Nothing to approve: the AI has proposed nothing for now.</p>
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
