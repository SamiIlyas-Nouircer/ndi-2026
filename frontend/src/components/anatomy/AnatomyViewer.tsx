import { ATTRIBUTION, type AnatomySex } from 'open-anatomy-3d'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BodyRisk, BodyZone, MetricStatus } from '../../api'
import { BodyMap, ZoneLegend } from '../../bodyhealth/BodyMap'
import { DEFAULT_LAYERS, LAYER_LABEL, SYSTEMS, type Severity, hasWebGL, highlightsFor } from './anatomyCatalog'
import type { CalloutPin } from './AnatomyModel'
import type { AnatomyScene } from './AnatomyScene'
import { CalloutOverlay } from './CalloutOverlay'

type Props = {
  zones: Partial<Record<BodyZone, MetricStatus>>
  risk: BodyRisk
  structures?: Record<string, Severity>
  systemicAlert?: Severity | null
  systemicTypes?: string[]
  selectedKey?: string | null
  sex?: AnatomySex
  onSelect?: (key: string | null) => void
  onChangeSex?: (sex: AnatomySex) => void
}

const WHOLE_BODY = {
  warning: { title: 'Alerte corps entier', detail: 'Chaleur ou hydratation hors des plages de référence.' },
  critical: { title: 'Alerte corps entier critique', detail: 'Agir maintenant : voir la conduite à tenir.' },
}

// Borderless 3D hero viewer: renders directly on #020617 with ONLY the 7 anatomical system toggles above.
export function AnatomyViewer({
  zones,
  risk,
  structures,
  systemicAlert,
  systemicTypes,
  selectedKey = null,
  sex = 'male',
  onSelect,
  onChangeSex,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<AnatomyScene | null>(null)
  const [webgl] = useState(hasWebGL)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState(0)
  const [hovered, setHovered] = useState<string | null>(null)
  const [callouts, setCallouts] = useState<CalloutPin[]>([])
  const [canvasWidth, setCanvasWidth] = useState(0)
  const [layers, setLayers] = useState(DEFAULT_LAYERS)

  const selectRef = useRef(onSelect)
  useEffect(() => {
    selectRef.current = onSelect
  }, [onSelect])

  const sig = JSON.stringify({ zones, structures, systemicAlert, selectedKey, systemicTypes })
  const highlight = useMemo(
    () => highlightsFor(zones, structures, systemicAlert, selectedKey, systemicTypes),
    [sig], // eslint-disable-line react-hooks/exhaustive-deps
  )

  useEffect(() => {
    if (!webgl || !host.current) return
    const el = host.current
    let alive = true
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => setCanvasWidth(el.clientWidth))
        : null
    ro?.observe(el)
    setCanvasWidth(el.clientWidth)

    import('./AnatomyScene').then(
      ({ AnatomyScene }) => {
        if (!alive) return
        scene.current = new AnatomyScene(
          el,
          {
            onProgress: setProgress,
            onReady: () => setPhase('ready'),
            onError: () => setPhase('error'),
            onHover: setHovered,
            onSelect: (k) => selectRef.current?.(k),
            onCallouts: setCallouts,
          },
          sex,
        )
        setPhase('loading')
      },
      () => alive && setPhase('error'),
    )
    return () => {
      alive = false
      ro?.disconnect()
      scene.current?.dispose()
      scene.current = null
    }
  }, [webgl]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (scene.current) {
      setPhase('loading')
      scene.current.setSex(sex)
    }
  }, [sex])

  useEffect(() => {
    scene.current?.update(layers, highlight)
  }, [layers, highlight, phase])

  if (!webgl || phase === 'error') return <BodyMap zones={zones} risk={risk} />

  return (
    <div className={`bh-hero risk-${risk}`}>
      <div className="bh-layers" role="group" aria-label="Systèmes anatomiques">
        {SYSTEMS.map((s) => (
          <button
            key={s}
            type="button"
            className={`bh-layer sys-${s}`}
            aria-pressed={layers[s]}
            onClick={() => setLayers({ ...layers, [s]: !layers[s] })}
          >
            <span className="bh-dot" />
            {LAYER_LABEL[s]}
          </button>
        ))}
      </div>

      <div className="oa3d-canvas">
        <div className="bh-canvas" ref={host} />
        <CalloutOverlay pins={callouts} width={canvasWidth} onSelect={(k) => onSelect?.(k)} />
        {highlight.wholeBody && (
          <div className={`bh-systemic risk-${highlight.wholeBody}`}>
            <span className="bh-dot" />
            <span>
              <strong className="bh-caps">{WHOLE_BODY[highlight.wholeBody].title}</strong>
              <span className="bh-block">{WHOLE_BODY[highlight.wholeBody].detail}</span>
            </span>
          </div>
        )}
        {phase === 'loading' && (
          <div className="bh-3d-loading" role="status">
            <span className="bh-bar">
              <span style={{ width: `${progress}%` }} />
            </span>
            Chargement de l'anatomie 3D… {progress} %
          </div>
        )}
        {hovered && (
          <div className="bh-hover-tag" aria-live="polite">
            {hovered}
          </div>
        )}
        <div className="oa3d-hud-actions">
          {onChangeSex && (
            <button
              type="button"
              className="bh-chip"
              aria-label="Modèle anatomique"
              onClick={() => onChangeSex(sex === 'male' ? 'female' : 'male')}
            >
              {sex === 'male' ? 'Homme' : 'Femme'}
            </button>
          )}
          <button type="button" className="bh-chip" onClick={() => scene.current?.resetView()}>
            Recentrer
          </button>
        </div>
      </div>

      <ZoneLegend zones={zones} />
      <p className="bh-credit">{ATTRIBUTION}</p>
    </div>
  )
}
