import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { api, ApiError, type EscapeGame as Game, type EscapeRecord } from '../api'
import { bodyTemp, clock, complete, integrity, objectiveLines, run, threat, type Line, type Outcome } from './console'
import { RobotView } from './RobotView'
import type { SceneMode } from './RobotScene'
import { isMuted, setMuted, sfx } from './sfx'

type Phase = 'intro' | 'boot' | 'play' | 'end' | 'unavailable'
type Shown = Line & { id: number }
type Props = { onClose: () => void; onRecord: (r: EscapeRecord | null) => void }

const BOOT: Line[] = [
  { text: 'sec-console v3.1 · connexion à QrX16 (10.0.0.9)…', cls: 'dim' },
  { text: '[ OK ] Liaison satellite chiffrée établie', cls: 'ok' },
  ...['LOCOMOTION ......', 'BLINDAGE ........', 'BRAS ............', 'CAPTEURS ........', 'NOYAU ...........'].map(
    (m): Line => ({ text: `[ !! ] ${m} CORROMPU`, cls: 'err' }),
  ),
  { text: '[ !! ] 10 virus actifs · le robot est sous attaque', cls: 'err' },
  { text: '' },
  { text: 'Ingénieur, vous avez la main. Chaque énigme résolue reconstruit un module.', cls: 'wh' },
  { text: 'Tapez  aide  pour les commandes. Le chrono démarre MAINTENANT.', cls: 'hl' },
]
const WIN: Line[] = [
  { text: '' },
  { text: '╔════════════════════════════════════════╗', cls: 'ok' },
  { text: '║  NOYAU REDÉMARRÉ · BOUCLIER ACTIVÉ  ✓   ║', cls: 'ok' },
  { text: '║  Tous les virus ont été éliminés.       ║', cls: 'ok' },
  { text: '╚════════════════════════════════════════╝', cls: 'ok' },
  { text: 'QrX16 : « Merci, ingénieur. Je ramène l’explorateur au camp. »', cls: 'wh' },
]
const END_DELAY_MS = 2600
const RESULT_RETRY_MS = 2000
const RESULT_TIMEOUT_MS = 5000

let lineId = 0
const shown = (lines: Line[]): Shown[] => lines.map((l) => ({ ...l, id: ++lineId }))

// Full-screen security console: the robot on the left, the terminal on the right.
export function EscapeGame({ onClose, onRecord }: Props) {
  const [phase, setPhase] = useState<Phase>('intro')
  const [game, setGame] = useState<Game | null>(null)
  const deadline = useRef(0)
  const leftRef = useRef(300)
  const [left, setLeft] = useState(300)
  const [lines, setLines] = useState<Shown[]>([])
  const [input, setInput] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [cursor, setCursor] = useState(0)
  const [busy, setBusy] = useState(false)
  const [muted, setMute] = useState(isMuted)
  const [attacks, setAttacks] = useState(0)
  const [fx, setFx] = useState<{ toast: string; tone: 'ok' | 'err'; n: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const out = useRef<HTMLDivElement>(null)
  const cmd = useRef<HTMLInputElement>(null)
  const gameRef = useRef<Game | null>(null)
  const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const startButton = useRef<HTMLButtonElement>(null)

  const print = useCallback((more: Line[]) => setLines((l) => [...l, ...shown(more)].slice(-400)), [])
  const signal = (toast: string, tone: 'ok' | 'err') => setFx((f) => ({ toast, tone, n: (f?.n ?? 0) + 1 }))

  useEffect(() => {
    document.body.classList.add('esc-locked')
    sfx.siren()
    return () => {
      document.body.classList.remove('esc-locked')
      clearTimeout(endTimer.current)
    }
  }, [])

  useEffect(() => {
    out.current?.scrollTo?.({ top: out.current.scrollHeight })
  }, [lines])

  useEffect(() => {
    if (phase === 'intro' || phase === 'unavailable') startButton.current?.focus({ preventScroll: true })
  }, [phase])

  /** Every server answer goes through here: the server's game state is the truth. */
  const apply = useCallback(
    (next: Game) => {
      const before = gameRef.current
      if (before && (before.id !== next.id || before.status !== 'play')) return
      gameRef.current = next
      setGame(next)
      deadline.current = Date.now() + next.left_s * 1000
      leftRef.current = next.left_s
      setLeft(next.left_s)
      onRecord(next.record)
      if (before && next.solved > before.solved && next.status !== 'failed') {
        sfx.ok()
        signal(`✓ ${next.modules[next.solved - 1].name} RESTAURÉ`, 'ok')
      }
      if (before?.status !== 'play' || next.status === 'play') return
      if (next.status === 'won') {
        sfx.win()
        print(WIN)
      } else if (next.status === 'failed') {
        sfx.fail()
        signal('✖ SYSTÈME PERDU', 'err')
        print([{ text: '' }, { text: '██ TEMPS ÉCOULÉ · le virus a repris le contrôle de QrX16 ██', cls: 'err' }])
      }
      endTimer.current = setTimeout(() => setPhase('end'), END_DELAY_MS)
    },
    [onRecord, print],
  )

  const playing = phase === 'play' && game?.status === 'play'
  const awaitingResult = playing && left === 0

  useEffect(() => {
    if (!playing) return
    function updateCountdown() {
      const previous = leftRef.current
      const remaining = Math.max(0, Math.min(previous, Math.ceil((deadline.current - Date.now()) / 1000)))
      if (remaining === previous) return
      leftRef.current = remaining
      setLeft(remaining)
      if (previous > 60 && remaining > 0 && remaining <= 60) {
        print([{ text: '⚠ L’explorateur est en hyperthermie : dernière minute !', cls: 'err' }])
        sfx.siren()
      }
    }
    const id = setInterval(updateCountdown, 1000)
    document.addEventListener('visibilitychange', updateCountdown)
    window.addEventListener('pageshow', updateCountdown)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', updateCountdown)
      window.removeEventListener('pageshow', updateCountdown)
    }
  }, [playing, print])

  // At zero, retry the read-only state check until the server can confirm the result.
  useEffect(() => {
    if (!awaitingResult || !game) return
    const current = game
    let retry: ReturnType<typeof setTimeout> | undefined
    let request: AbortController | undefined
    let warned = false
    let stopped = false

    async function checkResult() {
      const controller = new AbortController()
      request = controller
      const timeout = setTimeout(() => controller.abort(), RESULT_TIMEOUT_MS)
      try {
        const next = await api.escapeGame(current.id, controller.signal)
        if (!stopped && gameRef.current === current) apply(next)
      } catch (error) {
        if (stopped || gameRef.current !== current) return
        if (error instanceof ApiError && error.status === 404) {
          gameRef.current = null
          setGame(null)
          setBusy(false)
          setPhase('unavailable')
          return
        }
        if (!warned) {
          print([{ text: 'Liaison perdue. Nouvelle tentative pour vérifier le résultat…', cls: 'err' }])
          warned = true
        }
        retry = setTimeout(checkResult, RESULT_RETRY_MS)
      } finally {
        clearTimeout(timeout)
      }
    }

    void checkResult()
    return () => {
      stopped = true
      clearTimeout(retry)
      request?.abort()
    }
  }, [apply, awaitingResult, game, print])

  async function takeControl() {
    setPhase('boot')
    setError(null)
    try {
      const g = await api.escapeStart()
      gameRef.current = null
      apply(g)
      setLines(shown([...BOOT, { text: '' }, ...objectiveLines(g), { text: '  (commencez par :  cat message_qg.txt)', cls: 'dim' }]))
      setPhase('play')
      setTimeout(() => cmd.current?.focus({ preventScroll: true }), 0)
    } catch (e) {
      setError((e as Error).message)
      setPhase('intro')
    }
  }

  function react(res: Outcome) {
    if (res.effect === 'clear') setLines([])
    if (res.effect === 'mute' || res.effect === 'unmute') {
      setMuted(res.effect === 'mute')
      setMute(res.effect === 'mute')
    }
    if (res.answer?.outcome === 'wrong') {
      sfx.err()
      signal('✗ ACCÈS REFUSÉ', 'err')
      setAttacks((n) => n + 1)
    }
    if (res.game) apply(res.game)
    if (res.effect === 'quit') void quit()
  }

  async function submit(raw: string) {
    if (busy || !game) return
    const line = raw.trim()
    print([{ text: line, cls: 'cmd' }])
    setInput('')
    if (!line) return
    const nextHistory = [...history, line].slice(-50)
    setHistory(nextHistory)
    setCursor(nextHistory.length)
    setBusy(true)
    try {
      const res = await run(line, { game, left, history: nextHistory, columns: (out.current?.clientWidth ?? 600) < 520 ? 2 : 3 })
      if (gameRef.current?.id !== game.id || gameRef.current.status !== 'play') return
      // A command sent before zero can still return a snapshot of active play.
      if (leftRef.current === 0 && res.game?.status === 'play') return
      print(res.lines)
      react(res)
    } catch (e) {
      if (gameRef.current?.id === game.id) print([{ text: `Liaison perdue : ${(e as Error).message}. Réessayez.`, cls: 'err' }])
    } finally {
      if (gameRef.current?.id === game.id) setBusy(false)
    }
  }

  async function quit() {
    if (phase === 'boot') return
    const g = gameRef.current
    if (g?.status === 'play' && phase === 'play') {
      if (!window.confirm('Quitter la console ? La mission sera abandonnée.')) return
      await api.escapeAbandon(g.id).catch(() => undefined)
    }
    onClose()
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submit(input)
    } else if (e.key === 'ArrowUp' && cursor > 0) {
      e.preventDefault()
      setCursor(cursor - 1)
      setInput(history[cursor - 1])
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(history.length, cursor + 1)
      setCursor(next)
      setInput(history[next] ?? '')
    } else if (e.key === 'Tab' && !e.shiftKey && game) {
      const c = complete(input, game)
      if (c.value === input && c.options.length === 0) return
      e.preventDefault()
      setInput(c.value)
      if (c.options.length) print([{ text: input, cls: 'cmd' }, { text: c.options.join('   '), cls: 'dim' }])
    } else if (e.key.length === 1) {
      sfx.key()
    }
  }

  const solved = game?.solved ?? 0
  const status = game?.status ?? 'play'
  const mode: SceneMode = phase === 'intro' ? 'intro' : status
  const chips: [string, boolean][] = game?.command
    ? [
        ['objectif', true],
        ['ls', true],
        [`cat ${game.file}`, true],
        ...(game.command === 'sudo' ? [['source maintenance.html', true] as [string, boolean]] : []),
        ...(game.command === 'reboot' ? [['table', true] as [string, boolean]] : []),
        [`${game.command} `, false],
        ['indice', true],
        ['scan', true],
      ]
    : []

  return (
    <div
      className={`esc-game lvl-${status === 'failed' ? 0 : solved}${fx?.tone === 'err' ? ' gfx' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Cyber Escape : console de sécurité QrX16"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.repeat) void quit()
      }}
      style={{ '--alarm': status === 'failed' ? 1 : ((game?.total ?? 5) - solved) / (game?.total ?? 5) * 0.9 } as CSSProperties}
    >
      <div className="esc-view">
        <RobotView solved={solved} mode={mode} attacks={attacks} />
        <div className={`esc-banner${status === 'won' ? ' safe' : ''}`}>
          {status === 'won' ? '✓ MENACE NEUTRALISÉE' : status === 'failed' ? '✖ SYSTÈME PERDU' : '⚠ INTRUSION EN COURS'}
        </div>
        {game && (
          <div className="esc-hud">
            <div className="esc-row">
              <div className="esc-box">
                <span className="k">INTÉGRITÉ QrX16</span>
                <b>{integrity(solved)} %</b>
                <div className="esc-seg">
                  {game.modules.map((m) => (
                    <i key={m.name} className={m.status === 'restored' ? 'on' : ''} />
                  ))}
                </div>
              </div>
              <div className={`esc-box esc-time${playing && left <= 30 ? ' crit' : ''}`}>
                <span className="k">AVANT COUP DE CHALEUR</span>
                <b role="timer" aria-label="Temps restant">
                  {clock(left)}
                </b>
                <small>explorateur {bodyTemp(game, left).toFixed(1).replace('.', ',')}°</small>
              </div>
            </div>
            <div className="esc-row esc-bottom">
              <ul className="esc-mods">
                {game.modules.map((m) => (
                  <li key={m.name} className={m.status}>
                    <span>
                      {m.icon} {m.name}
                    </span>
                    <em>{{ restored: 'RESTAURÉ', current: 'EN COURS', corrupted: 'CORROMPU' }[m.status]}</em>
                  </li>
                ))}
              </ul>
              <div className="esc-box esc-threat">
                <span className="k">NIVEAU DE MENACE</span>
                <b>{threat(game)}</b>
              </div>
            </div>
          </div>
        )}
        {fx && (
          <div key={fx.n} className={`esc-toast ${fx.tone}`} aria-hidden="true">
            {fx.toast}
          </div>
        )}
      </div>

      <div className={`esc-term${fx?.tone === 'err' ? ' shake' : ''}`} key={`term-${fx?.tone === 'err' ? fx.n : 0}`}>
        <div className="esc-bar">
          <span className="dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="title">sec-console@qrx16 — liaison satellite chiffrée</span>
          <button
            type="button"
            aria-label={muted ? 'Activer le son' : 'Couper le son'}
            onClick={() => {
              setMuted(!muted)
              setMute(!muted)
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button type="button" aria-label="Quitter le mini-jeu" disabled={phase === 'boot'} onClick={() => void quit()}>
            ✕
          </button>
        </div>
        <div className="esc-out" ref={out} aria-live="polite">
          {lines.map((l) =>
            l.cls === 'cmd' ? (
              <div key={l.id} className="cmd">
                <b>ingé@qrx16:~$ </b>
                {l.text}
              </div>
            ) : (
              <div key={l.id} className={l.cls}>
                {l.text}
              </div>
            ),
          )}
        </div>
        <form
          className="esc-in"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(input)
          }}
        >
          <label htmlFor="esc-cmd">ingé@qrx16:~$</label>
          <input
            id="esc-cmd"
            ref={cmd}
            value={input}
            disabled={!playing}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            onInput={(e) => setInput((e.target as HTMLInputElement).value)}
            onKeyDown={onKey}
          />
          <button type="submit" aria-label="Exécuter la commande" disabled={!playing}>
            ⏎
          </button>
        </form>
        {playing && (
          <div className="esc-chips">
            {chips.map(([text, auto]) => (
              <button
                key={text}
                type="button"
                onClick={() => {
                  if (auto) void submit(text)
                  else {
                    setInput(text)
                    cmd.current?.focus()
                  }
                }}
              >
                {auto ? text : `${text.trim()} …`}
              </button>
            ))}
          </div>
        )}
      </div>

      {(phase === 'intro' || phase === 'boot') && (
        <div className="esc-over">
          <div className="esc-card">
            <div className="k">{'// LIAISON SATELLITE · BASE NAMIB · PRIORITÉ ABSOLUE'}</div>
            <div className="esc-glitch" data-t="QrX16 SOUS ATTAQUE">
              QrX16 SOUS ATTAQUE
            </div>
            <p>
              Un virus a pris le contrôle du robot mule <b>QrX16</b> en plein désert. Ses modules tombent un par un, et
              l’explorateur qu’il transporte est en plein soleil.
            </p>
            <p>
              Vous êtes le seul ingénieur sécurité en ligne. Résolvez <b>5 énigmes</b> dans la console pour{' '}
              <b>reconstruire le robot pièce par pièce</b> et repousser l’attaque.
            </p>
            <div className="esc-rules">
              <div>
                <b>5:00</b>avant le coup de chaleur
              </div>
              <div>
                <b>5</b>modules à restaurer
              </div>
              <div>
                <b>−15 s</b>par indice
              </div>
              <div>
                <b>−10 s</b>par erreur
              </div>
            </div>
            {error && (
              <p role="alert" className="esc-error">
                Connexion impossible ({error}). Réessayez.
              </p>
            )}
            <button type="button" className="main" disabled={phase === 'boot'} onClick={() => void takeControl()} ref={startButton}>
              ▶ PRENDRE LE CONTRÔLE
            </button>
            <button type="button" className="ghost" disabled={phase === 'boot'} onClick={onClose}>
              ⟵ Fermer la console
            </button>
          </div>
        </div>
      )}

      {phase === 'unavailable' && (
        <div className="esc-over">
          <div className="esc-card">
            <h3>Résultat indisponible</h3>
            <p role="alert">Le serveur ne retrouve plus cette partie. Vous pouvez relancer le défi.</p>
            <button type="button" className="main" onClick={() => setPhase('intro')} ref={startButton}>
              ↻ REJOUER
            </button>
            <button type="button" className="ghost" onClick={onClose}>
              ⟵ Fermer la console
            </button>
          </div>
        </div>
      )}

      {phase === 'end' && game && <Ending game={game} onReplay={() => setPhase('intro')} onClose={onClose} />}
    </div>
  )
}

function Ending({ game, onReplay, onClose }: { game: Game; onReplay: () => void; onClose: () => void }) {
  const replay = useRef<HTMLButtonElement>(null)
  useEffect(() => replay.current?.focus({ preventScroll: true }), [])
  const won = game.status === 'won'
  const end = game.ending
  const stars = end?.stars ?? 0
  const message = won
    ? stars === 3
      ? 'Sans faute : vous êtes un vrai expert en cybersécurité !'
      : stars === 2
        ? 'Très bon travail ! Pour 3 étoiles : aucun indice et plus de 2:30 de marge.'
        : 'Robot sauvé ! Rejouez pour améliorer votre score.'
    : `${game.solved} module${game.solved > 1 ? 's' : ''} restauré${game.solved > 1 ? 's' : ''} sur ${game.total}. Rejouez : vos commandes restent dans l’historique (↑).`
  return (
    <div className="esc-over">
      <div className="esc-card esc-end">
        <div className="k">{won ? '// MISSION ACCOMPLIE' : '// ÉCHEC DE LA MISSION'}</div>
        <h3 className={won ? 'ok-t' : 'err-t'}>{won ? 'QrX16 est reconstruit !' : 'Le virus a gagné…'}</h3>
        <div className="esc-stars" aria-label={`${stars} étoile${stars > 1 ? 's' : ''} sur 3`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < stars ? '' : 'off'}>
              ★
            </span>
          ))}
        </div>
        <p>{message}</p>
        {end?.new_record && <span className="esc-newbest">🏆 Nouveau record !</span>}
        <div className="esc-res">
          <div>
            <b>{clock(game.left_s)}</b>
            <small>marge</small>
          </div>
          <div>
            <b>{game.hints}</b>
            <small>indices</small>
          </div>
          <div>
            <b>{game.errors}</b>
            <small>erreurs</small>
          </div>
          <div>
            <b>{end?.score ?? 0}</b>
            <small>score</small>
          </div>
        </div>
        <button type="button" className="main" onClick={onReplay} ref={replay}>
          ↻ REJOUER
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          ⟵ Fermer la console
        </button>
        <div className="esc-learn">
          <div className="k">{'// CE QUE VOUS AVEZ APPRIS'}</div>
          {end?.lessons.map((l, i) => (
            <details key={l.name} open={i === 0 && l.reached}>
              <summary>
                {l.reached ? '✅' : '🔒'} {l.icon} {l.name}
              </summary>
              <p>{l.text ?? 'Module non atteint : rejouez pour le découvrir.'}</p>
            </details>
          ))}
        </div>
      </div>
    </div>
  )
}
