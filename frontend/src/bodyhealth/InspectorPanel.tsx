import type { AnatomySex } from 'open-anatomy-3d'
import { useMemo, useState } from 'react'
import { LAYER_LABEL, type Severity, searchCatalog, structureDetails, structureLabel } from '../components/anatomy/anatomyCatalog'
import { Icon } from './Icon'
import { STATUS_LABEL } from './labels'

type Props = {
  selectedKey: string | null
  structures: Record<string, Severity>
  sex: AnatomySex
  onSelect: (key: string | null) => void
  onReportHere: (key: string) => void
}

// Clickable 3D structure inspector + searchable 147-structure open-anatomy-3d catalog.
export function InspectorPanel({ selectedKey, structures, sex, onSelect, onReportHere }: Props) {
  const [query, setQuery] = useState('')
  const details = selectedKey ? structureDetails(selectedKey) : null
  const activeStatus = selectedKey ? structures[selectedKey] : undefined
  const results = useMemo(() => searchCatalog(query, sex), [query, sex])

  return (
    <div className="bh-stack">
      {details ? (
        <div className={`bh-inspector-card ${activeStatus ? `sev-${activeStatus}` : ''}`}>
          <div className="bh-row">
            <div>
              <h3 className="bh-strong">{details.label}</h3>
              <p className="bh-small bh-mono">
                {details.key} · {details.englishLabel}
              </p>
            </div>
            <button type="button" className="bh-chip" aria-label="Effacer la sélection" onClick={() => onSelect(null)}>
              <Icon name="close" size={12} />
            </button>
          </div>
          <div className="bh-row-tight">
            <span className="bh-zone-chip">{details.systemLabel}</span>
            <span className="bh-chip">{details.category}</span>
            {activeStatus && <span className={`bh-badge risk-${activeStatus}`}>{STATUS_LABEL[activeStatus]}</span>}
          </div>
          <button type="button" className="bh-btn-primary wide" onClick={() => onReportHere(details.key)}>
            <Icon name="plus" size={14} /> Signaler une blessure ici
          </button>
        </div>
      ) : (
        <p className="bh-empty">
          Cliquez sur une structure du modèle 3D ou recherchez parmi les 147 structures ci-dessous.
        </p>
      )}

      <div className="bh-search-box">
        <Icon name="search" size={14} />
        <input
          type="search"
          aria-label="Rechercher une structure anatomique"
          placeholder={`Rechercher (${results.length} structures)…`}
          value={query}
          onInput={(e) => setQuery(e.currentTarget.value)}
        />
      </div>

      <ul className="bh-scroll bh-stack-tight" aria-label="Catalogue anatomique">
        {results.map((item) => {
          const isSelected = item.key === selectedKey
          const sev = structures[item.key]
          return (
            <li key={item.key}>
              <button
                type="button"
                className={`bh-struct-item ${isSelected ? 'selected' : ''}`}
                aria-pressed={isSelected}
                onClick={() => onSelect(item.key)}
              >
                <span className="bh-row">
                  <span className="bh-scenario-name">
                    <span className="bh-dot" style={{ background: sev === 'critical' ? '#ef4444' : sev === 'warning' ? '#f59e0b' : item.color }} />
                    {structureLabel(item.key)}
                  </span>
                  <span className="bh-small">{LAYER_LABEL[item.system]}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
