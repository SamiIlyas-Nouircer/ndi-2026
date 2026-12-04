import { useEffect, type MouseEvent } from 'react'
import { Game as Engine } from './vendor/game'
import './game.css'

// In-page anchors would change the hash route, so scroll instead.
const jump = (event: MouseEvent<HTMLAnchorElement>) => {
  event.preventDefault()
  document.querySelector(event.currentTarget.getAttribute('href')!)?.scrollIntoView()
}

// "Pingu takes the page": the engine turns this page's own elements into the level.
export function Game() {
  useEffect(() => {
    const engine = new Engine()
    engine.start()
    return () => engine.destroy()
  }, [])

  return (
    <div className="game-page">
      <a className="game-back" data-pingu-exit href="#/">← Cockpit</a>
      <header>
        <h1>Le pingouin prend la page !</h1>
        <p>Pingu is racing down a page made of HTML platforms. Keep moving before the page catches him.</p>
      </header>
      <nav>
        <a href="#story" onClick={jump}>Story</a><a href="#rules" onClick={jump}>Rules</a>
        <a href="#journal" onClick={jump}>Journal</a><a href="#oasis" onClick={jump}>Oasis</a>
      </nav>
      <main>
        <section id="story">
          <h2>Une page pas comme les autres</h2>
          <p>HTML tags become a new route each run. Descend across randomized moving platforms, avoid glowing magma ledges, collect cooling water globules, watch for an oasis, and reach the footer to unlock Level 2.</p>
          <p>Headings, forms, images, and links become tag-made hazards. Buttons spring Pingu back into the air.</p>
          <img className="challenge-image" src="/game/sprites/oasis.svg" alt="Desert oasis" /><span className="tag">sun</span><span className="tag">desert</span><span className="tag">runner</span>
        </section>
        <article id="rules">
          <h2>Survival rules</h2>
          <ul><li>Move left and right with the arrow keys or A and D.</li><li>Jump with Space, Up, or W to reach another ledge.</li><li>Press Down or S to drop through the current platform, or hold to fast-fall past hazards.</li><li>Land on a platform to reset your miss streak; missing three reachable platforms in a row ends the run.</li></ul>
          <button type="button">Spring platform</button>
        </article>
        <aside>
          <h2>Periodic oasis</h2>
          <p>Oases cool Pingu down. Follow the warning arrow, then stay inside the oasis while you keep descending.</p>
          <p>Water globules add bonus points and cool Pingu a little. Magma platforms glow, add heat on landing, and become dangerous if Pingu stands on them.</p>
        </aside>
        <div className="panel">
          <h2>Input station</h2>
          <form id="journal" onSubmit={(event) => event.preventDefault()}>
            <label htmlFor="explorer-name">Nom de l'explorateur</label>
            <input id="explorer-name" name="explorer-name" placeholder="Votre nom" />
            <button type="submit">Enregistrer</button>
          </form>
        </div>
      </main>
      <footer id="oasis"><h2>The finish line</h2><p>Reach this footer to escape the page and win.</p></footer>
    </div>
  )
}
