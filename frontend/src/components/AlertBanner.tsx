import { useEffect, useRef } from 'react'
import { api, type Alert } from '../api'
import { usePoll } from '../usePoll'
import { alarm } from './alarm'

const loadAlerts = () => api.alerts(true)

const ICON: Record<string, string> = {
  heat_stroke: '🌡️',
  dehydration: '💧',
  sandstorm: '🌪️',
  snake: '🐍',
  robot_battery: '🔋',
  vigilance: '😴',
}

// Always visible: active alerts, newest first. Each new alert rings and vibrates;
// a critical one also takes the whole screen until the explorer acknowledges it.
export function AlertBanner() {
  const { data: alerts, refresh } = usePoll(loadAlerts, 5000)
  const seen = useRef(new Set<number>())

  useEffect(() => {
    const fresh = (alerts ?? []).filter((a) => !seen.current.has(a.id))
    fresh.forEach((a) => seen.current.add(a.id))
    const worst = fresh.find((a) => a.severity === 'critical') ?? fresh.find((a) => a.severity === 'warning') ?? fresh[0]
    if (worst) alarm(worst.severity)
  }, [alerts])

  async function acknowledge(id: number) {
    try {
      await api.ackAlert(id)
    } catch {
      /* server unreachable: the alert stays visible, the explorer can retry */
    }
    await refresh()
  }

  if (!alerts || alerts.length === 0) return null
  const critical = alerts.find((a) => a.severity === 'critical')
  return (
    <>
      {critical && <CriticalScreen alert={critical} onAck={() => void acknowledge(critical.id)} />}
      <section className="alerts" aria-label="Alertes actives" aria-live="assertive">
        {alerts.map((a) => (
          <div key={a.id} role="alert" className={`alert alert-${a.severity}`}>
            <span>
              <strong>{a.severity === 'critical' ? '⚠ ' : ''}</strong>
              {a.message} <small>({a.source})</small>
            </span>
            <button className="ghost" onClick={() => void acknowledge(a.id)} aria-label={`Acquitter : ${a.message}`}>
              OK
            </button>
          </div>
        ))}
      </section>
    </>
  )
}

function CriticalScreen({ alert, onAck }: { alert: Alert; onAck: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const element = dialog.current
    const previousFocus = document.activeElement
    element?.showModal()
    return () => {
      if (element?.open) element.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [])

  useEffect(() => button.current?.focus(), [alert.id])

  return (
    <dialog
      ref={dialog}
      className="critical"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="critical-title"
      onCancel={(event) => event.preventDefault()}
    >
      <span className="critical-icon" aria-hidden="true">
        {ICON[alert.kind] ?? '⚠️'}
      </span>
      <p className="critical-kicker">Alerte critique · {alert.source}</p>
      <h2 id="critical-title">{alert.message}</h2>
      <button ref={button} type="button" onClick={onAck}>
        J'ai compris
      </button>
    </dialog>
  )
}
