import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  api,
  type DetectiveAnalysis,
  type DetectiveAudit,
  type DetectiveChoice,
  type DetectiveDecision,
  type DetectiveVerification,
  type Equipment,
  type SortieIn,
} from '../api'

// Data Detective: before trusting the check-list result, check the scans it was computed from.
// Everything is computed by the server; this page only shows it and sends the human decision.

const REASON_MIN = 5

/** The API client only reports `HTTP <status>`: turn the statuses a person can act on into a sentence. */
function explain(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const status = /^HTTP (\d{3})/.exec(message)?.[1]
  const known: Record<string, string> = {
    '403': 'Code PIN refusé.',
    '409': 'Le résultat a changé sur le serveur : relancez l’analyse avant de décider.',
    '422': 'Décision refusée par le serveur (motif trop court ou rien à décider).',
    '429': 'Trop de codes PIN faux : réessayez dans 5 minutes.',
    '503': 'Le code PIN du cockpit n’est pas configuré sur le serveur.',
  }
  return (status && known[status]) || message
}

const newKey = () => `dd-${crypto.randomUUID()}`

type Outing = Omit<SortieIn, 'packed'>
/** Numeric outing settings, described once and rendered by a single loop. */
const NUMBERS: { field: 'duration_h' | 'water_l'; label: string; min: number; max?: number }[] = [
  { field: 'duration_h', label: 'Durée (heures)', min: 0.5, max: 96 },
  { field: 'water_l', label: 'Eau emportée (litres)', min: 0 },
]
/** A scan as the reader sent it: `n` is its stable identity, even when the same tag is read twice. */
type ReadTag = { n: number; id: string }

export function Detective() {
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [form, setForm] = useState<Outing>({ duration_h: 12, mode: 'pied', water_l: 9 })
  const [scans, setScans] = useState<ReadTag[]>([])
  const counter = useRef(0)
  const analysisRevision = useRef(0)
  const [analysis, setAnalysis] = useState<DetectiveAnalysis | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .equipment()
      .then(setEquipment)
      .catch((e: Error) => setError(e.message))
  }, [])

  function invalidateAnalysis() {
    analysisRevision.current += 1
    setAnalysis(null)
  }

  function changeSetting<K extends keyof Outing>(field: K, value: Outing[K]) {
    setForm((settings) => ({ ...settings, [field]: value }))
    invalidateAnalysis()
  }

  const scan = (id: string) => {
    counter.current += 1
    const n = counter.current
    setScans((s) => [...s, { n, id }])
    invalidateAnalysis()
  }
  const unscan = (n: number) => {
    setScans((s) => s.filter((t) => t.n !== n))
    invalidateAnalysis()
  }

  async function onAnalyse(e: FormEvent) {
    e.preventDefault()
    invalidateAnalysis()
    const revision = analysisRevision.current
    setError('')
    try {
      const result = await api.detectiveAnalyse({ ...form, packed: scans.map((t) => t.id) })
      if (analysisRevision.current === revision) setAnalysis(result)
    } catch (err) {
      if (analysisRevision.current === revision) setError(explain(err))
    }
  }

  const names = Object.fromEntries(equipment.map((e) => [e.id, e.name]))
  return (
    <section className="detective">
      <h1>Data Detective</h1>
      <p className="muted">
        Peut-on faire confiance au résultat de la check-list ? Les scans du sac sont contrôlés avant le calcul, et vous
        décidez de la correction.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <form className="card form" onSubmit={onAnalyse} aria-labelledby="dd-scan-title">
        <h2 id="dd-scan-title">Scanner le sac</h2>
        <div className="filters">
          {NUMBERS.map(({ field, label, min, max }) => (
            <label key={field}>
              {label}
              <input
                type="number"
                min={min}
                max={max}
                step={0.5}
                value={form[field]}
                onChange={(e) => changeSetting(field, Number(e.currentTarget.value))}
              />
            </label>
          ))}
          <label>
            Mode de sortie
            <select value={form.mode} onChange={(e) => changeSetting('mode', e.currentTarget.value as Outing['mode'])}>
              <option value="pied">À pied</option>
              <option value="robot">Avec QrX16</option>
            </select>
          </label>
        </div>
        <div className="dd-scanner" role="group" aria-label="Lecteur d'étiquettes">
          {equipment.map((item) => (
            <button key={item.id} type="button" className="ghost" onClick={() => scan(item.id)}>
              Scanner : {item.name}
            </button>
          ))}
        </div>
        <ol className="dd-scans" aria-label="Scans reçus">
          {scans.map((t, i) => (
            <li key={t.n}>
              <span>
                <code>{t.id}</code> {names[t.id] ?? ''}
              </span>
              <button type="button" className="ghost" onClick={() => unscan(t.n)} aria-label={`Retirer le scan ${i + 1}`}>
                ×
              </button>
            </li>
          ))}
        </ol>
        <button type="submit" disabled={!scans.length}>
          Analyser les scans
        </button>
      </form>

      {analysis && <Analysis analysis={analysis} />}
      <Audit />
    </section>
  )
}

function Analysis({ analysis }: Readonly<{ analysis: DetectiveAnalysis }>) {
  const { initial, corrected, anomalies } = analysis
  const found = anomalies.length > 0
  return (
    <>
      <div className={`card verdict ${found ? 'warn' : 'ok'}`} aria-live="polite">
        <p className="big">{found ? `${anomalies.length} anomalie(s) dans les scans` : 'Aucune anomalie dans les scans'}</p>
        {!found && <p className="muted">Les règles n’ont rien trouvé : cela ne prouve pas que le sac est complet.</p>}
      </div>

      {found && (
        <div className="grid dd-compare">
          <div className="card metric">
            <h2>Affiché par la check-list</h2>
            <p className="big">{initial.total_weight_kg} kg</p>
            <p>{initial.ready ? 'Prêt à partir' : 'Pas prêt'}</p>
          </div>
          <div className="card metric">
            <h2>Après correction</h2>
            <p className="big">{corrected.total_weight_kg} kg</p>
            <p>
              {corrected.ready ? 'Prêt à partir' : 'Pas prêt'} · écart {analysis.effect.weight_delta_kg} kg
            </p>
          </div>
        </div>
      )}

      {found && (
        <ul className="list" aria-label="Anomalies">
          {anomalies.map((a) => (
            <li key={`${a.rule_id}-${a.scans.join('-')}`} className="card warn">
              <p>
                <strong>{a.message}</strong>
              </p>
              <p className="muted">{a.explanation}</p>
              <p>Correction proposée : {a.fix}</p>
              <p className="muted">
                Règle <code>{a.rule_id}</code> {a.rule_version} · {a.type} · certitude {a.certainty}
              </p>
            </li>
          ))}
        </ul>
      )}

      <table className="forecast" aria-label="Données sources">
        <thead>
          <tr>
            <th>Scan</th>
            <th>Étiquette</th>
            <th>Objet</th>
            <th>Poids</th>
          </tr>
        </thead>
        <tbody>
          {analysis.scans.map((s) => (
            <tr key={s.position} className={`${s.flagged ? 'warn' : ''} ${s.excluded ? 'dd-excluded' : ''}`.trim()}>
              <td>{s.position}</td>
              <td>
                <code>{s.item_id}</code>
              </td>
              <td>{s.name ?? 'inconnu'}</td>
              <td>{s.weight_kg === null ? '—' : `${s.weight_kg} kg`}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {found && <Decision analysis={analysis} />}
    </>
  )
}

function Decision({ analysis }: Readonly<{ analysis: DetectiveAnalysis }>) {
  const [author, setAuthor] = useState('')
  const [reason, setReason] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<DetectiveDecision | null>(null)
  // One key per intended decision: a double click or a retry is recognised by the server, not recorded twice.
  const key = useRef({ payload: '', value: newKey() })

  async function decide(choice: DetectiveChoice) {
    const body = {
      input: analysis.input,
      choice,
      reason,
      author,
      displayed_weight_kg: analysis.initial.total_weight_kg,
    }
    const payload = JSON.stringify(body)
    if (key.current.payload !== payload) key.current = { payload, value: newKey() }
    setBusy(true)
    setError('')
    try {
      setSaved((await api.detectiveDecide(body, pin, key.current.value)).decision)
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }

  if (saved) {
    return (
      <div className="card ok" role="status">
        <p className="big">Décision enregistrée par le serveur</p>
        <p>
          {saved.request.choice === 'accept' ? 'Correction acceptée' : 'Laissé à vérifier'} · résultat retenu{' '}
          {saved.retained.total_weight_kg} kg · motif « {saved.request.reason} »
        </p>
        <p className="muted">
          Empreinte <code>{saved.hash.slice(0, 16)}</code>
        </p>
        <Journal key={saved.id} />
      </div>
    )
  }

  const ready = reason.trim().length >= REASON_MIN && author.trim() && pin && !busy
  return (
    <div className="card form" aria-labelledby="dd-decision-title">
      <h2 id="dd-decision-title">Votre décision</h2>
      <label>
        Votre nom
        <input value={author} onChange={(e) => setAuthor(e.currentTarget.value)} />
      </label>
      <label>
        Motif (obligatoire)
        <textarea value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
      </label>
      <label>
        Code PIN du cockpit
        <input type="password" autoComplete="off" value={pin} onChange={(e) => setPin(e.currentTarget.value)} />
      </label>
      <div className="actions">
        <button disabled={!ready} onClick={() => void decide('accept')}>
          Accepter la correction
        </button>
        <button className="ghost" disabled={!ready} onClick={() => void decide('defer')}>
          Laisser à vérifier
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}

function Journal() {
  const [decisions, setDecisions] = useState<DetectiveDecision[]>([])
  const [check, setCheck] = useState<DetectiveVerification | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    Promise.all([api.detectiveDecisions(), api.detectiveVerify()])
      .then(([d, v]) => {
        setDecisions(d)
        setCheck(v)
      })
      .catch((e: Error) => setError(e.message))
  }, [])
  // The decision above is confirmed; only the journal could not be re-read: say so rather than hide it.
  if (error) return <p className="error">Journal illisible pour l’instant ({error}).</p>
  if (!check) return null
  return (
    <>
      <p className={check.valid ? 'muted' : 'error'}>
        {check.valid
          ? `Journal intact : ${check.count} décision(s), chaîne d’empreintes vérifiée par le serveur.`
          : `Journal altéré à la décision ${check.broken_at}.`}
      </p>
      <ul className="list" aria-label="Journal des décisions">
        {decisions.map((d) => (
          <li key={d.id}>
            {new Date(d.created_at).toLocaleString('fr-FR')} · {d.request.author} ·{' '}
            {d.request.choice === 'accept' ? 'acceptée' : 'à vérifier'} · {d.retained.total_weight_kg} kg
          </li>
        ))}
      </ul>
    </>
  )
}

function Audit() {
  const [audit, setAudit] = useState<DetectiveAudit | null>(null)
  const [error, setError] = useState('')
  const load = () =>
    api
      .detectiveAudit()
      .then((a) => {
        setAudit(a)
        setError('')
      })
      .catch((e: Error) => {
        setAudit(null) // never show an old audit as if it were current
        setError(e.message)
      })

  return (
    <section className="card" aria-labelledby="dd-audit-title">
      <h2 id="dd-audit-title">Données du cockpit en direct</h2>
      <p className="muted">Chaque valeur est recalculée ou confrontée à une règle. Lecture seule.</p>
      <button type="button" onClick={() => void load()}>
        {audit ? 'Relire' : 'Contrôler les données du cockpit'}
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {audit && (
        <>
          <p className={audit.anomalies ? 'warn-text' : 'muted'}>
            {audit.anomalies ? `${audit.anomalies} anomalie(s)` : 'Aucune anomalie'} · lu à{' '}
            {new Date(audit.read_at).toLocaleTimeString('fr-FR')}
          </p>
          <ul className="list" aria-label="Contrôles du cockpit">
            {audit.results.map((r) => (
              <li key={r.rule_id} className={`card ${r.status === 'anomalie' ? 'warn' : ''}`.trim()}>
                <span aria-label={r.status === 'ok' ? 'conforme' : 'anomalie'}>{r.status === 'ok' ? '✔' : '⚠'}</span>{' '}
                <code>{r.rule_id}</code> <span className="muted">{r.field}</span>
                <br />
                {r.expected !== null && <>Attendu {r.expected} · </>}reçu {r.observed}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
