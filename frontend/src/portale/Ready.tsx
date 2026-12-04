import { ASSET, BRAND } from './assets'
import s from './Ready.module.css'
import { Words } from './Words'

const READY_TITLE = 'Tout est prêt avant de partir'

// The second screen, behind the portal: a bank-card render floating between two headlines.
export function Ready({ card }: { card: string | null }) {
  return (
    <section className={s.ready} data-ready="screen" aria-label="Tout est prêt">
      <div className={s.wordmark} data-ready="wordmark">
        <img src={`${BRAND}/wordmark.svg`} alt="" />
      </div>
      <div className={s.cardBox} data-ready="card" aria-hidden="true">
        <div className={s.float} data-ready="float">
          {card && <img src={card} alt="" data-ready="img" />}
        </div>
      </div>
      <h2 className={s.title} aria-label={READY_TITLE}>
        <span className={`t ${s.display} ${s.first}`} aria-hidden="true" data-ready="h1">
          <Words text="Tout est prêt" className={s.word} />
        </span>
        <span className={`t ${s.display} ${s.second}`} aria-hidden="true" data-ready="h2">
          <Words text="avant de partir" className={s.word} />
        </span>
      </h2>
      <a className={s.more} href="#/checklist" data-ready="more">
        <img className={s.icon} src={`${ASSET}/icon-plus.svg`} alt="" />
        <span className={`t ${s.ui}`}>Check-list</span>
      </a>
      <p className={`t ${s.text}`} data-ready="text">
        Paquetage, eau, batteries, météo et constantes : tout est vérifié avant de quitter le camp, et le QG est
        prévenu sans appel radio.
      </p>
      <a className={s.button} href="#/" data-ready="button">
        <span className={`t ${s.small}`}>Entrer dans le cockpit</span>
      </a>
      <p className={`t ${s.scroll}`} data-ready="scroll">
        Défilez pour revenir ↑
      </p>
    </section>
  )
}
