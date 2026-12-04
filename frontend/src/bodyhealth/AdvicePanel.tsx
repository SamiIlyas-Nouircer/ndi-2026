import type { Incident } from '../api'
import { Icon } from './Icon'

// First aid for each incident: numbered steps, what NEVER to do, and when to escalate.
export function AdvicePanel({ incidents }: { incidents: Incident[] }) {
  if (incidents.length === 0) return null
  return (
    <section className="bh-stack" aria-label="Conduite à tenir">
      {incidents.map(({ id, title, advice }) => (
        <article key={id} className="bh-advice">
          <div className="bh-row">
            <h2 className="bh-caps bh-accent">Comment surmonter cette blessure</h2>
            <span className="bh-tag">{title}</span>
          </div>
          <p className="bh-strong bh-text">{advice.summary}</p>
          <ol className="bh-steps">
            {advice.steps.map((step, n) => (
              <li key={step}>
                <span className="bh-step-n bh-mono">{n + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <div className="bh-donot">
            <p className="bh-caps">
              <Icon name="alert" size={14} /> À éviter / Ne pas faire
            </p>
            <ul>
              {advice.do_not.map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
          <p className="bh-escalate">
            <strong>Alerter si : </strong>
            {advice.escalate_if}
          </p>
          <p className="bh-small bh-muted">{advice.disclaimer}</p>
        </article>
      ))}
    </section>
  )
}
