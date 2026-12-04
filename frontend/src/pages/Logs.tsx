import { Fragment, useEffect, useState } from 'react'
import { api, type LogEntry } from '../api'

// Admin log explorer (défi « Un café, deux sucres, trois erreurs dans les logs »).
export function Logs() {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [stats, setStats] = useState<Awaited<ReturnType<typeof api.logStats>> | null>(null)
  const [level, setLevel] = useState('WARN')
  const [component, setComponent] = useState('')
  const [q, setQ] = useState('')
  const [requestId, setRequestId] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [live, setLive] = useState(true)

  useEffect(() => {
    let alive = true
    const load = async () => {
      const params: Record<string, string> = { level, limit: '200' }
      if (component) params.component = component
      if (q) params.q = q
      if (requestId) params.request_id = requestId
      try {
        const [e, s] = await Promise.all([api.logs(params), api.logStats()])
        if (alive) {
          setEntries(e)
          setStats(s)
        }
      } catch {
        /* server down: keep last view */
      }
    }
    void load() // errors are handled inside load()
    const t = live ? setInterval(load, 3000) : undefined
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [level, component, q, requestId, live])

  return (
    <section>
      <h1>Journal d'erreurs</h1>

      {stats && (
        <div className="stats">
          <span>Total : {stats.total}</span>
          {Object.entries(stats.levels).map(([k, v]) => (
            <span key={k} className={`lvl lvl-${k}`}>
              {k} {v}
            </span>
          ))}
          {Object.entries(stats.error_components).map(([k, v]) => (
            <button key={k} className="ghost" onClick={() => setComponent(k)}>
              ⚠ {k}: {v}
            </button>
          ))}
        </div>
      )}

      <div className="filters card">
        <label>
          Niveau min.
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {['DEBUG', 'INFO', 'WARN', 'ERROR'].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label>
          Composant
          <input value={component} onChange={(e) => setComponent(e.target.value)} placeholder="api, http, db, mcp…" />
        </label>
        <label>
          Texte
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          Request ID
          <input value={requestId} onChange={(e) => setRequestId(e.target.value)} />
        </label>
        <label className="inline">
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live
        </label>
      </div>

      <div className="actions">
        <span className="muted">Démo :</span>
        <button className="ghost" onClick={() => api.fail('error').catch(() => {})}>Erreur API</button>
        <button className="ghost" onClick={() => api.fail('db').catch(() => {})}>Panne BDD</button>
        <button className="ghost" onClick={() => api.fail('panic').catch(() => {})}>Panic</button>
      </div>

      <table className="logs">
        <thead>
          <tr>
            <th>Heure</th>
            <th>Niveau</th>
            <th>Composant</th>
            <th>Message</th>
            <th>Request</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <Fragment key={e.id}>
              <tr className={`row lvl-${e.level}`} onClick={() => setOpen(open === e.id ? null : e.id)}>
                <td>{new Date(e.time).toLocaleTimeString()}</td>
                <td>{e.level}</td>
                <td>{e.component}</td>
                <td>{e.message}</td>
                <td>
                  {e.request_id && (
                    <button
                      className="link"
                      onClick={(ev) => {
                        ev.stopPropagation()
                        setRequestId(e.request_id!)
                        setLevel('DEBUG')
                      }}
                    >
                      {e.request_id}
                    </button>
                  )}
                </td>
              </tr>
              {open === e.id && (
                <tr>
                  <td colSpan={5}>
                    <pre>{JSON.stringify(e.attrs, null, 2)}</pre>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {entries.length === 0 && <p className="muted">Rien à signaler ☕</p>}
    </section>
  )
}
