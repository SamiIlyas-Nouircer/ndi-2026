import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { guideArticles, type GuideArticle, type GuideId } from './fieldGuideData'
import type { Coordinate } from './mission'
import './fieldGuide.css'

type Props = {
  initialArticle?: GuideId
  position: Coordinate
  onClose: () => void
}

export function FieldGuide({ initialArticle, position, onClose }: Props) {
  const [selected, setSelected] = useState<GuideId | undefined>(initialArticle)
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<string>()
  const [copyStatus, setCopyStatus] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const article: GuideArticle | undefined = guideArticles.find((entry) => entry.id === selected)
  const currentStep = article?.steps[step]

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement
    element?.showModal()
    return () => {
      if (element?.open) element.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0
    heading.current?.focus({ preventScroll: true })
  }, [selected])

  function select(id?: GuideId) {
    setSelected(id)
    setStep(0)
    setDraft(undefined)
    setCopyStatus('')
  }

  function prepareDraft() {
    const coordinates = position.map((value) => value.toFixed(5)).join(', ')
    setDraft(`NAMIB · Simulation\nContexte : ${article?.title ?? 'Demande d’assistance'}\nPosition de l’explorateur : ${coordinates}\nBrouillon préparé à ${new Date().toISOString()}`)
    setCopyStatus('')
  }

  async function copyDraft() {
    if (!draft) return
    try {
      await navigator.clipboard.writeText(draft)
      setCopyStatus('Brouillon copié.')
    } catch {
      setCopyStatus('Sélectionnez le texte pour le copier manuellement.')
    }
  }

  return (
    <dialog ref={dialog} className="namib-guide" lang="fr" aria-labelledby="namib-guide-title"
      onCancel={(event) => { event.preventDefault(); onClose() }}>
      <header className="namib-guide-top">
        {article ? <button type="button" className="namib-guide-index" onClick={() => select()}>
          <span className="namib-guide-back-icon"><Icon name="arrow" size={17} /></span> Toutes les fiches
        </button> : <Icon name="book" size={24} />}
        <button type="button" className="namib-guide-close" aria-label="Fermer le guide" onClick={onClose}><Icon name="close" /></button>
      </header>
      <div className="namib-guide-body">
        <h2 id="namib-guide-title" ref={heading} tabIndex={-1}>{article?.title ?? 'Guide de terrain'}</h2>
        {!article ? <>
          <p className="namib-guide-intro">Premiers gestes et repères pour la mission.</p>
          <ul className="namib-guide-list">
            {guideArticles.map((entry) => <li key={entry.id}><button type="button" aria-label={entry.title} aria-describedby={`namib-guide-category-${entry.id}`} onClick={() => select(entry.id)}>
              <span><strong>{entry.title}</strong><small id={`namib-guide-category-${entry.id}`}>{entry.category}</small></span><Icon name="chevron" size={17} />
            </button></li>)}
          </ul>
        </> : <>
          <p className="namib-guide-intro">{article.summary}</p>
          <p className="namib-guide-urgent"><Icon name="alert" size={18} /> <span>{article.urgent}</span></p>
          {currentStep && <section className="namib-guide-step" aria-labelledby="namib-guide-step-title">
            <p className="namib-guide-step-number">Étape {step + 1} sur {article.steps.length}</p>
            {currentStep.photo && <img src={currentStep.photo.src} alt={currentStep.photo.alt} width="720" height="480" />}
            <div aria-live="polite">
              <h3 id="namib-guide-step-title">{currentStep.title}</h3>
              <p>{currentStep.text}</p>
            </div>
            <div className="namib-guide-step-nav">
              <button type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>Précédent</button>
              <button type="button" disabled={step + 1 === article.steps.length} onClick={() => setStep(step + 1)}>Suivant <Icon name="arrow" size={16} /></button>
            </div>
          </section>}
          <div className="namib-guide-contact">
            <button type="button" className="namib-guide-report" onClick={prepareDraft}><Icon name="radio" size={18} />
              Préparer un message pour le QG
            </button>
            {draft && <div className="namib-guide-draft">
              <label htmlFor="namib-guide-draft">Brouillon local</label>
              <textarea id="namib-guide-draft" readOnly rows={4} value={draft} />
              <button type="button" onClick={copyDraft}>Copier le message</button>
              {copyStatus && <p role="status">{copyStatus}</p>}
            </div>}
          </div>
          <a className="namib-guide-source" href={article.source.url} target="_blank" rel="noreferrer">{article.source.name}</a>
        </>}
        <p className="namib-guide-note">Contenu de démonstration · À valider pour un usage sur le terrain.</p>
      </div>
    </dialog>
  )
}
