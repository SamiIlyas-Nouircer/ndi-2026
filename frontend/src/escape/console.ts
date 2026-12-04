// The security console of QrX16: parses a command line and returns what to print.
// No DOM here (easy to test). The puzzles, answers and timer are on the server
// (backend/app/escape.py): this file only knows the local tools and the commands.
import { api, type EscapeAnswer, type EscapeGame, type EscapeOutcome } from '../api'

export type LineClass = 'err' | 'ok' | 'dim' | 'hl' | 'wh' | 'file' | 'cmd'
export type Line = { text: string; cls?: LineClass }
export type Effect = 'clear' | 'quit' | 'mute' | 'unmute'
export type Outcome = { lines: Line[]; game?: EscapeGame; answer?: EscapeAnswer; effect?: Effect }

export const BODY_START = 36.8
export const BODY_MAX = 40.2
const CAMP_NET = /^10\.0\.0\.\d{1,3}$/
const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/

export const STAGE_COMMANDS = ['login', 'bloquer', 'signaler', 'sudo', 'reboot'] as const
const ALIAS: Record<string, string> = {
  help: 'aide',
  '?': 'aide',
  status: 'statut',
  dir: 'ls',
  type: 'cat',
  cls: 'clear',
  exit: 'quitter',
  hint: 'indice',
  history: 'historique',
  ifconfig: 'ipconfig',
  camel: 'chameau',
  report: 'signaler',
  block: 'bloquer',
}

const HELP: Line[] = [
  { text: 'MISSION', cls: 'dim' },
  { text: '  objectif            ce qu’il faut faire maintenant' },
  { text: '  scan                état des modules et du virus' },
  { text: '  statut              temps, température, intégrité' },
  { text: '  indice              un indice (une seule pénalité par énigme)' },
  { text: 'FICHIERS', cls: 'dim' },
  { text: '  ls  | dir           lister les fichiers' },
  { text: '  cat | type <f>      afficher un fichier' },
  { text: '  source <f>          voir le code source d’une page' },
  { text: 'OUTILS', cls: 'dim' },
  { text: '  cesar <texte> <n>   décaler les lettres de n (ex : cesar ABC 1)' },
  { text: '  table               table ASCII des lettres' },
  { text: '  ping <ip> · ipconfig · whoami · date' },
  { text: 'RESTAURER UN MODULE', cls: 'dim' },
  { text: '  login <code> · bloquer <ip> · signaler <domaine> · sudo <mdp> · reboot <code>' },
  { text: 'CONSOLE', cls: 'dim' },
  { text: '  clear | cls · historique · son on|off · quitter' },
]

const CAMEL = String.raw`              ,,__
    ..  ..   / o._)     Le chameau du Namib vous salue.
   /--'/--\  \-'||      Pendant que vous lisez ceci,
  /        \_/ / |      le virus continue d'attaquer…
.'\  \__\  __.'.'
  )\ |  )\ |
 // \\ // \\
||_  \\|_  \\_`

const THREAT = ['CRITIQUE', 'TRÈS ÉLEVÉE', 'ÉLEVÉE', 'MODÉRÉE', 'FAIBLE', 'NEUTRALISÉE']

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
export const integrity = (solved: number) => Math.round(8 + solved * 18.4)
export const threat = (game: EscapeGame) => (game.status === 'failed' ? 'TOTALE' : THREAT[game.solved])
export const bodyTemp = (game: EscapeGame, left: number) =>
  game.status === 'won' ? 37.1 : BODY_START + ((BODY_MAX - BODY_START) * (game.total_s - left)) / game.total_s
const fr = (n: number) => n.toFixed(1).replace('.', ',')

export function caesar(text: string, shift: number) {
  const n = ((shift % 26) + 26) % 26
  return text.toUpperCase().replace(/[A-Z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 65 + n) % 26) + 65))
}

export function asciiTable(columns: number) {
  let s = ''
  for (let i = 0; i < 26; i++) {
    const code = 65 + i
    s += `${String.fromCharCode(code)} ${String(code).padStart(3)} ${code.toString(2).padStart(8, '0')}`
    s += i % columns === columns - 1 ? '\n' : '   '
  }
  return s.trimEnd()
}

export function ping(ip: string | undefined, solved: number): Line {
  if (!ip) return { text: 'Usage : ping <ip>', cls: 'err' }
  if (!IPV4.test(ip)) return { text: `Délai dépassé pour ${ip}.`, cls: 'dim' }
  if (CAMP_NET.test(ip)) return { text: `Réponse de ${ip} : <1 ms · machine du camp`, cls: 'ok' }
  if (solved > 1) return { text: `Délai dépassé pour ${ip} : hôte hors du camp bloqué par le pare-feu ✓`, cls: 'ok' }
  return { text: `Réponse de ${ip} : 48 ms · hôte HORS du réseau du camp ⚠`, cls: 'err' }
}

const unlocked = (game: EscapeGame) => game.files.filter((f) => f.unlocked).map((f) => f.name)

/** Tab completion: a command first, then a file name. */
export function complete(value: string, game: EscapeGame): { value: string; options: string[] } {
  const parts = value.split(' ')
  const last = parts[parts.length - 1].toLowerCase()
  if (!last && parts.length === 1) return { value, options: [] }
  const pool = parts.length === 1 ? COMMANDS : unlocked(game)
  const found = pool.filter((x) => x.startsWith(last))
  if (found.length !== 1) return { value, options: found.length > 1 ? found : [] }
  parts[parts.length - 1] = found[0]
  return { value: parts.join(' ') + (parts.length === 1 ? ' ' : ''), options: [] }
}

type Ctx = { game: EscapeGame; left: number; history: string[]; columns: number }
type Handler = (args: string[], ctx: Ctx) => Outcome | Promise<Outcome>

const say = (text: string, cls?: LineClass): Outcome => ({ lines: [{ text, cls }] })
const inactive = (ctx: Ctx) => ctx.game.status !== 'play'
const NOT_ACTIVE = say('La console n’est pas active.', 'err')

async function readFile(args: string[], ctx: Ctx, source: boolean): Promise<Outcome> {
  const name = (args[0] ?? '').toLowerCase()
  if (!name) return say(`Usage : ${source ? 'source' : 'cat'} <fichier>   (tapez ls)`, 'err')
  try {
    const file = await api.escapeFile(ctx.game.id, name, source)
    return say(file.content, source ? 'hl' : 'file')
  } catch (e) {
    const status = (e as Error).message
    if (status.startsWith('HTTP 403')) return say('🔒 Accès refusé : restaurez d’abord le module précédent.', 'err')
    if (status.startsWith('HTTP 404')) return say(`Fichier introuvable : ${args[0]}`, 'err')
    throw e
  }
}

const ANSWER_CLASS: Partial<Record<EscapeOutcome, LineClass>> = {
  solved: 'ok',
  wrong: 'err',
  locked: 'err',
  unknown_command: 'err',
  already_solved: 'dim',
}

async function submit(command: string | null, args: string[], ctx: Ctx): Promise<Outcome> {
  if (command === 'sudo' && !args.length) return say('Bien essayé. 😏 Usage : sudo <motdepasse>', 'err')
  if (inactive(ctx)) return NOT_ACTIVE
  if (command && !args.length) return say(`Usage : ${command} <réponse>`, 'err')
  const res = await api.escapeAnswer(ctx.game.id, command, args.join(' '))
  const lines: Line[] = [{ text: res.message, cls: ANSWER_CLASS[res.outcome] ?? 'hl' }]
  if (res.outcome === 'solved') {
    const g = res.game
    lines.push({ text: `  Reconstruction en cours… intégrité ${integrity(g.solved)} % · 2 virus éliminés`, cls: 'ok' })
    if (g.status === 'play') {
      lines.push({ text: `📂 Nouveau fichier déverrouillé : ${g.file}`, cls: 'hl' })
      lines.push(...objectiveLines(g))
    }
  }
  return { lines, game: res.game, answer: res }
}

export function objectiveLines(g: EscapeGame): Line[] {
  const cur = g.modules[g.solved]
  return [
    { text: `Module ${g.solved + 1}/${g.total} · ${cur.icon} ${cur.name} · ${g.stage_name}`, cls: 'hl' },
    { text: `  ${g.objective}` },
  ]
}

const HANDLERS: Record<string, Handler> = {
  aide: () => ({ lines: HELP }),
  objectif: (_, ctx) => (inactive(ctx) ? NOT_ACTIVE : { lines: objectiveLines(ctx.game) }),
  scan: (_, { game }) => ({
    lines: [
      { text: 'Analyse des modules de QrX16…', cls: 'dim' },
      ...game.modules.map((m, k) => {
        const tag = { restored: '[ RESTAURÉ ✓ ]', current: '[ CORROMPU ◄ cible actuelle ]', corrupted: '[ CORROMPU ]' }
        return { text: `  ${m.icon} ${m.name.padEnd(11)} ${tag[m.status]}`, cls: (k < game.solved ? 'ok' : 'err') as LineClass }
      }),
      { text: `  Virus actifs : ${Math.max(0, 10 - game.solved * 2)} · menace ${threat(game)}`, cls: 'dim' },
    ],
  }),
  statut: (_, { game, left }) => ({
    lines: [
      { text: `Temps : ${clock(left)} · Temp. explorateur : ${fr(bodyTemp(game, left))}° · Intégrité : ${integrity(game.solved)} %` },
      {
        text: `Modules : ${'■'.repeat(game.solved)}${'□'.repeat(game.total - game.solved)} ${game.solved}/${game.total} · Indices : ${game.hints} · Erreurs : ${game.errors}`,
      },
    ],
  }),
  indice: async (_, ctx) => {
    if (inactive(ctx)) return NOT_ACTIVE
    const res = await api.escapeHint(ctx.game.id)
    const lines: Line[] = res.penalty_s ? [{ text: `(−${res.penalty_s} s)`, cls: 'err' }] : []
    return { lines: [...lines, { text: `💡 ${res.hint}`, cls: 'hl' }], game: res.game }
  },
  ls: (_, { game }) => ({
    lines: game.files.map((f) =>
      f.unlocked ? { text: `  📄 ${f.name}` } : { text: '  🔒 ????????.???  (module précédent requis)', cls: 'dim' },
    ),
  }),
  cat: (args, ctx) => readFile(args, ctx, false),
  source: (args, ctx) => readFile(args, ctx, true),
  cesar: (args) => {
    const n = Number.parseInt(args[args.length - 1] ?? '', 10)
    const text = args.slice(0, -1).join(' ')
    if (!text || Number.isNaN(n)) return say('Usage : cesar <texte> <décalage>   ex : cesar ABC 1 → BCD', 'err')
    return say(caesar(text, n), 'ok')
  },
  table: (_, { columns }) => say(asciiTable(columns)),
  ping: (args, { game }) => ({ lines: [ping(args[0], game.solved)] }),
  ipconfig: () => say('QrX16 · eth0  10.0.0.9  masque 255.255.255.0  passerelle 10.0.0.1'),
  whoami: (_, { game }) => say(game.solved > 3 ? 'root (maintenance)' : 'ingé-sécurité (invité)'),
  date: () => say(new Date().toLocaleString('fr-FR')),
  chameau: () => say(CAMEL),
  historique: (_, { history }) => ({
    lines: history.map((h, i) => ({ text: `${String(i + 1).padStart(3)}  ${h}`, cls: 'dim' as LineClass })),
  }),
  son: (args) => {
    const off = (args[0] ?? '').toLowerCase() === 'off'
    return { lines: [{ text: `Son : ${off ? 'coupé' : 'activé'}`, cls: 'dim' }], effect: off ? 'mute' : 'unmute' }
  },
  clear: () => ({ lines: [], effect: 'clear' }),
  quitter: () => ({ lines: [], effect: 'quit' }),
  rm: () => say('Bien essayé… mais c’est le virus qui veut tout effacer, pas vous. 🦠', 'err'),
}
for (const cmd of STAGE_COMMANDS) HANDLERS[cmd] = (args, ctx) => submit(cmd, args, ctx)
export const COMMANDS = Object.keys(HANDLERS)

/** Run one line typed in the console. */
export async function run(raw: string, ctx: Ctx): Promise<Outcome> {
  const line = raw.trim()
  if (!line) return { lines: [] }
  const [first, ...args] = line.split(/\s+/)
  const name = first.toLowerCase()
  const handler = HANDLERS[ALIAS[name] ?? name]
  if (handler) return handler(args, ctx)
  // Not a command: maybe the player typed the answer alone. The server says so without penalty.
  if (!inactive(ctx)) {
    const res = await api.escapeAnswer(ctx.game.id, null, line)
    if (res.outcome === 'needs_command') return { lines: [{ text: res.message, cls: 'hl' }], game: res.game }
  }
  return say(`'${first}' n’est pas reconnu en tant que commande. Tapez  aide  ou  objectif.`, 'err')
}
