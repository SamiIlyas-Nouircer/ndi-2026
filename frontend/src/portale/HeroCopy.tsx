import s from './HeroCopy.module.css'
import { Words } from './Words'

const LINES = ['Seul dans le Namib', 'Jamais seul']
const HERO_TITLE = LINES.join(' ')

// Over the photo: badge and headline (bottom left), two buttons, the lead (bottom right).
export function HeroCopy() {
  return (
    <div className={s.hero} data-hero="">
      <div className={s.column}>
        <p className={s.badge} data-intro="badge">
          <span className={s.square} aria-hidden="true" />
          <span className={`t ${s.small}`}>
            Nuit de l'Info 2026 · 3–4 décembre · Équipe <bdi>Claude خليها على</bdi>
          </span>
        </p>
        <h1 className={`t ${s.headline}`} aria-label={HERO_TITLE} data-intro="headline">
          {LINES.map((line) => (
            <span key={line} className={s.line} aria-hidden="true">
              <Words text={line} className={s.word} />
            </span>
          ))}
        </h1>
      </div>
      <div className={s.buttons} data-intro="buttons">
        <a className={`${s.button} ${s.light}`} href="#/">
          <span className={`t ${s.small}`}>Entrer dans le cockpit</span>
        </a>
        <a className={`${s.button} ${s.outline}`} href="#/bodyhealth">
          <span className={`t ${s.strong}`}>Voir la démo</span>
        </a>
      </div>
      <p className={`t ${s.lead}`} data-intro="lead">
        Le copilote numérique de l'explorateur : cockpit, alertes, check-lists et santé, pour garder la tête sur la
        mission, même épuisé, même à 47 °C.
      </p>
    </div>
  )
}
