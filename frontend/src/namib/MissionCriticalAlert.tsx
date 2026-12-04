import { useEffect, useRef, useState } from 'react'
import { api, type MissionEvent } from '../api'
import { missionEventTitle } from './missionEvents'

export function MissionCriticalAlert({ event, sent, acknowledge, refresh }: {
  event: MissionEvent
  sent: boolean
  acknowledge: () => void
  refresh: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])

  async function send() {
    setBusy(true)
    setFailed(false)
    try {
      await api.sendMissionSOS(event.id)
      await refresh()
      setConfirm(false)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="namib-critical-mission" lang="fr" role="alertdialog"
      aria-labelledby="namib-critical-title" aria-describedby="namib-critical-reading"
      onCancel={(e) => e.preventDefault()}>
      <h2 id="namib-critical-title">{missionEventTitle(event)}</h2>
      <p id="namib-critical-reading">Bracelet simulé · {event.measurement_pct} %</p>
      {sent ? <p role="status">SOS simulé enregistré par Star Command.</p> : confirm ? (
        <>
          <p>Envoyer la dernière position à Star Command dans la simulation.</p>
          <button type="button" className="namib-primary" disabled={busy} onClick={() => void send()}>Confirmer le SOS simulé</button>
          <button type="button" className="namib-secondary" disabled={busy} onClick={() => setConfirm(false)}>Revenir à l’alerte</button>
        </>
      ) : (
        <button type="button" className="namib-primary" onClick={() => setConfirm(true)}>Préparer un SOS simulé</button>
      )}
      {failed && <p role="alert">SOS indisponible. Votre alerte est toujours active.</p>}
      {!confirm && <button type="button" className="namib-secondary" autoFocus onClick={acknowledge}>Acquitter et revenir à la carte</button>}
    </dialog>
  )
}
