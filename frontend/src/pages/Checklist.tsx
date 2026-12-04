import { useEffect, useState, type FormEvent } from 'react'
import { api, type Equipment, type SortieCheck, type SortieIn, type Task } from '../api'

const CATEGORY: Record<Task['category'], string> = {
  sante: 'Santé',
  materiel: 'Matériel',
  survie: 'Survie',
  camp: 'Camp',
}

// Check-list, planification, suivi: mission protocols + "can I leave camp with this pack?"
export function Checklist() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [equipment, setEquipment] = useState<Equipment[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.tasks(), api.equipment()])
      .then(([t, e]) => {
        setTasks(t)
        setEquipment(e)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  async function complete(id: string) {
    try {
      const done = await api.completeTask(id)
      setTasks((all) => all.map((t) => (t.id === id ? done : t)))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const due = tasks.filter((t) => t.due).length
  return (
    <section>
      <h1>Check-list</h1>
      <p><a href="#/detective">Vérifier les scans du sac avec Data Detective</a></p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      <h2>
        Protocoles du jour <span className="muted">({due} à faire)</span>
      </h2>
      <ul className="list">
        {tasks.map((t) => (
          <li key={t.id} className={`card task ${t.due ? '' : 'done'}`}>
            <span>
              <small className="muted">{CATEGORY[t.category]}</small>
              <br />
              {t.title}
            </span>
            {t.due ? (
              <button onClick={() => complete(t.id)} aria-label={`Fait : ${t.title}`}>
                Fait
              </button>
            ) : (
              <span aria-label="terminé">✔</span>
            )}
          </li>
        ))}
      </ul>

      <SortieForm equipment={equipment} />
    </section>
  )
}

function SortieForm({ equipment }: { equipment: Equipment[] }) {
  const [form, setForm] = useState<SortieIn>({ duration_h: 4, mode: 'pied', packed: [], water_l: 3 })
  const [result, setResult] = useState<SortieCheck | null>(null)
  const [error, setError] = useState<string | null>(null)

  const toggle = (id: string) =>
    setForm((f) => ({ ...f, packed: f.packed.includes(id) ? f.packed.filter((p) => p !== id) : [...f.packed, id] }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      setResult(await api.checkSortie(form))
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <form className="card form" onSubmit={onSubmit} aria-labelledby="sortie-title">
      <h2 id="sortie-title">Préparer une sortie</h2>
      <label>
        Durée (heures)
        <input
          type="number"
          min={0.5}
          max={96}
          step={0.5}
          value={form.duration_h}
          onChange={(e) => setForm({ ...form, duration_h: Number(e.target.value) })}
        />
      </label>
      <label>
        Mode
        <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as SortieIn['mode'] })}>
          <option value="pied">À pied</option>
          <option value="robot">Avec QrX16</option>
        </select>
      </label>
      <label>
        Eau emportée (litres)
        <input
          type="number"
          min={0}
          step={0.5}
          value={form.water_l}
          onChange={(e) => setForm({ ...form, water_l: Number(e.target.value) })}
        />
      </label>
      <fieldset>
        <legend>Dans le sac</legend>
        {equipment.map((item) => (
          <label key={item.id} className="inline">
            <input type="checkbox" checked={form.packed.includes(item.id)} onChange={() => toggle(item.id)} />
            {item.name}
            {item.battery_pct !== null && <small className="muted"> ({item.battery_pct} %)</small>}
          </label>
        ))}
      </fieldset>
      <button type="submit">Vérifier</button>

      {error && <p className="error">{error}</p>}
      {result && (
        <div className={`card verdict ${result.ready ? 'ok' : 'danger'}`} aria-live="polite">
          <p className="big">{result.ready ? 'Prêt à partir' : 'Pas prêt'}</p>
          <p>
            Eau : {result.water_packed_l} / {result.water_needed_l} L · Charge : {result.total_weight_kg} /{' '}
            {result.max_weight_kg} kg
          </p>
          <ul>
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
    </form>
  )
}
