import s from './Nav.module.css'
import { ASSET } from './assets'

const LINKS: [string, string][] = [
  ['Mission', '#'],
  ['Copilote', '#'],
  ['Santé', '#/bodyhealth'],
  ['Check-list', '#/checklist'],
  ['QG', '#/hq'],
]

// Fixed header: logo, glass link pill (« Mission » active over the photo, « Copilote » on the
// second screen), the cockpit pill and the main call to action. White over the photo, ink on white.
export function Nav({ theme }: { theme: 'light' | 'dark' }) {
  const active = theme === 'dark' ? 1 : 0
  return (
    <header className={s.nav} data-theme={theme} data-intro="nav">
      <a className={s.logo} href="#" aria-label="Portale, accueil" />
      <nav className={s.links} aria-label="Sections">
        {LINKS.map(([label, href], i) => (
          <a key={label} href={href} className={s.link} aria-current={i === active ? 'true' : undefined}>
            <span className={`t ${s.label}`}>{label}</span>
            <span className={s.bar} aria-hidden="true" />
          </a>
        ))}
      </nav>
      <div className={s.right}>
        <a className={s.account} href="#/game">
          <span className={`t ${s.ui}`}>Pingu</span>
        </a>
        <a className={s.account} href="#/">
          <img className={s.icon} src={`${ASSET}/icon-account.svg`} alt="" />
          <span className={`t ${s.ui}`}>Cockpit</span>
        </a>
        <a className={s.cta} href="#/">
          <span className={`t ${s.ui}`}>Entrer</span>
        </a>
      </div>
    </header>
  )
}
