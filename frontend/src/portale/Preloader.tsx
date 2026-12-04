import { ASSET } from './assets'
import s from './Preloader.module.css'

// The white preloader: a giant pale wordmark and a counter to 100 %.
export function Preloader({ hidden }: { hidden: boolean }) {
  return (
    <div className={s.preloader} hidden={hidden}>
      <img className={s.wordmark} src={`${ASSET}/wordmark.svg`} alt="" data-intro="wordmark" />
      <p className={`t ${s.counter}`} role="progressbar" aria-label="Chargement" data-intro="counter">
        <span data-counter="">00</span>%
      </p>
    </div>
  )
}
