// A tiny in-memory stand-in for backend/app/escape.py, for the Cyber Escape tests.
import type { EscapeAnswer, EscapeGame, EscapeOutcome } from '../api'
import { serveApi } from './fixtures'

const STAGES = [
  ['LOCOMOTION', '🦿', 'login', 'message_qg.txt', 'DUNE42'],
  ['BLINDAGE', '🛡️', 'bloquer', 'trafic.log', '172.16.99.8'],
  ['BRAS', '🦾', 'signaler', 'mail_urgent.txt', 'VERIF-COMPTE.XYZ'],
  ['CAPTEURS', '👁️', 'sudo', 'maintenance.html', 'SIROCCO'],
  ['NOYAU', '⚛️', 'reboot', 'noyau.bin', 'OASIS'],
] as const
export const SOLUTION = STAGES.map(([, , cmd, , answer]) => `${cmd} ${answer}`)

export function escapeGame(solved = 0, extra: Partial<EscapeGame> = {}): EscapeGame {
  const status = extra.status ?? (solved === STAGES.length ? 'won' : 'play')
  const cur = status === 'play' ? STAGES[solved] : null
  return {
    id: 'game-0000000000000001',
    status,
    solved,
    total: 5,
    left_s: 300,
    total_s: 300,
    hint_cost_s: 15,
    error_cost_s: 10,
    hints: 0,
    errors: 0,
    modules: STAGES.map(([name, icon], i) => ({
      name,
      icon,
      status: i < solved ? 'restored' : cur && i === solved ? 'current' : 'corrupted',
    })),
    stage_name: cur ? `Énigme ${solved + 1}` : null,
    objective: cur ? `Objectif ${solved + 1}` : null,
    command: cur?.[2] ?? null,
    file: cur?.[3] ?? null,
    files: [{ name: 'lisezmoi.txt', unlocked: true }, ...STAGES.map(([, , , file], i) => ({ name: file, unlocked: i <= solved }))],
    ending:
      status === 'won' || status === 'failed'
        ? {
            score: status === 'won' ? 3500 : solved * 100,
            stars: status === 'won' ? 3 : 0,
            new_record: status === 'won',
            lessons: STAGES.map(([name, icon], i) => ({ name, icon, reached: i < solved, text: i < solved ? `Leçon ${i}` : null })),
          }
        : null,
    record: null,
    ...extra,
  }
}

type Body = { command: string | null; answer: string }

/** Serves the escape API from a mutable game; `state.game` can be changed by the test. */
export function serveEscape(overrides: Parameters<typeof serveApi>[0] = {}) {
  const state = { game: escapeGame(), hints: 0 }
  const reply = (outcome: EscapeOutcome, message: string): { body: EscapeAnswer } => ({
    body: { outcome, message, penalty_s: outcome === 'wrong' ? 10 : 0, learn: null, game: state.game },
  })
  const spy = serveApi({
    'GET /api/escape/record': () => ({ body: null }),
    'POST /api/escape/games': () => {
      state.game = escapeGame()
      return { status: 201, body: state.game }
    },
    [`GET /api/escape/games/${state.game.id}`]: () => ({ body: state.game }),
    [`POST /api/escape/games/${state.game.id}/abandon`]: () => {
      state.game = { ...state.game, status: 'abandoned' }
      return { body: state.game }
    },
    [`POST /api/escape/games/${state.game.id}/hint`]: () => {
      state.hints++
      state.game = { ...state.game, hints: 1 }
      return { body: { hint: 'Reculez de 3', penalty_s: state.hints === 1 ? 15 : 0, game: state.game } }
    },
    [`POST /api/escape/games/${state.game.id}/answer`]: (init) => {
      const { command, answer } = JSON.parse(String(init?.body)) as Body
      const [, , cmd, , expected] = STAGES[state.game.solved]
      const right = answer.toUpperCase() === expected
      if (!command) return reply(right ? 'needs_command' : 'wrong', right ? `👍 tapez ${cmd} ${answer}` : 'non')
      if (command !== cmd) return reply('locked', '🔒 Module inaccessible')
      if (!right) {
        state.game = { ...state.game, errors: state.game.errors + 1, left_s: state.game.left_s - 10 }
        return reply('wrong', `✗ ACCÈS REFUSÉ · « ${answer} »`)
      }
      state.game = escapeGame(state.game.solved + 1, { left_s: state.game.left_s, errors: state.game.errors, hints: state.game.hints })
      return reply('solved', '✓ ACCÈS ACCORDÉ')
    },
    ...overrides,
  })
  return { spy, state }
}

export function fileServer(name: string, content: string, status = 200) {
  return { [`GET /api/escape/games/${escapeGame().id}/files/${name}`]: () => ({ status, body: { name, content } }) }
}
