import type { AnatomySex } from 'open-anatomy-3d'
import { useMemo, useState } from 'react'
import type { ManualReportIn } from '../api'
import { searchCatalog, structureLabel } from '../components/anatomy/anatomyCatalog'
import { Icon } from './Icon'

type Props = {
  initialStructure?: string | null
  sex: AnatomySex
  busy: boolean
  onSubmit: (payload: ManualReportIn) => void
  onClose: () => void
}

const INCIDENT_CHOICES = [
  { value: '', label: 'Détection automatique (d’après le symptôme)' },
  { value: 'snakebite', label: 'Morsure de serpent' },
  { value: 'fall_fracture', label: 'Chute / Fracture / Entorse' },
  { value: 'severe_bleeding', label: 'Hémorragie / Plaie' },
  { value: 'cardiovascular_emergency', label: 'Douleur thoracique / Cardiaque' },
  { value: 'respiratory_distress', label: 'Gêne respiratoire' },
  { value: 'anaphylaxis', label: 'Réaction allergique (Anaphylaxie)' },
  { value: 'heat_exhaustion', label: 'Épuisement par la chaleur' },
  { value: 'heatstroke', label: 'Coup de chaleur' },
  { value: 'dehydration', label: 'Déshydratation' },
  { value: 'seizure', label: 'Crise convulsive' },
  { value: 'manual_injury', label: 'Autre blessure / douleur localisée' },
]

// Manual symptom & 3D anatomical structure report modal (validated against all 147 open-anatomy-3d keys).
export function ReportModal({ initialStructure, sex, busy, onSubmit, onClose }: Props) {
  const [symptom, setSymptom] = useState('')
  const [severity, setSeverity] = useState<'warning' | 'critical'>('warning')
  const [incidentType, setIncidentType] = useState('')
  const [notes, setNotes] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string[]>(initialStructure ? [initialStructure] : [])

  const matches = useMemo(() => searchCatalog(query, sex).slice(0, 24), [query, sex])

  function toggleKey(key: string) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  }

  function handleSubmit() {
    if (!symptom.trim() || selected.length === 0) return
    onSubmit({
      symptom: symptom.trim(),
      structure_keys: selected,
      severity,
      incident_type: incidentType || null,
      notes: notes.trim(),
    })
  }

  return (
    <div className="bh-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="bh-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bh-report-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bh-modal-head">
          <h2 id="bh-report-title">Signaler un symptôme ou une blessure</h2>
          <button type="button" className="bh-chip" aria-label="Fermer" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <form
          className="bh-modal-form"
          onSubmit={(e) => {
            e.preventDefault()
            handleSubmit()
          }}
        >
          <label>
            Symptôme ressenti
            <input
              type="text"
              placeholder="Ex. douleur au genou droit, morsure, vertiges…"
              value={symptom}
              onInput={(e) => setSymptom(e.currentTarget.value)}
              required
              minLength={2}
            />
          </label>

          <div className="bh-form-grid">
            <label>
              Type d'incident
              <select value={incidentType} onChange={(e) => setIncidentType(e.currentTarget.value)}>
                {INCIDENT_CHOICES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Gravité
              <select value={severity} onChange={(e) => setSeverity(e.currentTarget.value as 'warning' | 'critical')}>
                <option value="warning">Attention (modéré)</option>
                <option value="critical">Critique (urgence)</option>
              </select>
            </label>
          </div>

          <div className="bh-picker-box">
            <label>
              Structures anatomiques touchées ({selected.length} sélectionnée{selected.length > 1 ? 's' : ''})
              <input
                type="search"
                placeholder="Rechercher parmi les 147 structures…"
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
            </label>
            {selected.length > 0 && (
              <div className="bh-row-tight">
                {selected.map((k) => (
                  <button key={k} type="button" className="bh-zone-chip" onClick={() => toggleKey(k)}>
                    {structureLabel(k)} ×
                  </button>
                ))}
              </div>
            )}
            <ul className="bh-picker-list">
              {matches.map((item) => {
                const picked = selected.includes(item.key)
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      className={`bh-picker-item ${picked ? 'picked' : ''}`}
                      onClick={() => toggleKey(item.key)}
                    >
                      <span>{structureLabel(item.key)}</span>
                      <span className="bh-mono bh-small">{item.key}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          <label>
            Notes complémentaires (optionnel)
            <input
              type="text"
              placeholder="Circonstances, heure approximative…"
              value={notes}
              onInput={(e) => setNotes(e.currentTarget.value)}
            />
          </label>

          <div className="bh-modal-actions">
            <button type="button" className="bh-chip" onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className="bh-btn-primary" disabled={busy || !symptom.trim() || selected.length === 0}>
              Enregistrer le signalement
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
