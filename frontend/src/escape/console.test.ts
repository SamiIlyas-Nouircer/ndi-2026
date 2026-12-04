import { afterEach, describe, expect, it, vi } from 'vitest'
import { escapeGame, fileServer, serveEscape } from '../test/escape'
import { asciiTable, bodyTemp, caesar, clock, complete, integrity, ping, run, threat } from './console'

const ctx = (game = escapeGame(), extra = {}) => ({ game, left: game.left_s, history: [] as string[], columns: 3, ...extra })
const text = async (line: string, c = ctx()) => (await run(line, c)).lines.map((l) => l.text).join('\n')

afterEach(() => vi.unstubAllGlobals())

describe('local tools', () => {
  it('shifts letters like Caesar, both ways', () => {
    expect(caesar('gxqh42', -3)).toBe('DUNE42')
    expect(caesar('XYZ', 3)).toBe('ABC')
    expect(caesar('abc', 27)).toBe('BCD')
  })

  it('prints the ASCII table in columns', () => {
    const table = asciiTable(2)
    expect(table.split('\n')).toHaveLength(13)
    expect(table).toContain('O  79 01001111')
  })

  it('pings the camp, outsiders and garbage', () => {
    expect(ping(undefined, 0).cls).toBe('err')
    expect(ping('nope', 0).text).toContain('Délai dépassé')
    expect(ping('10.0.0.2', 0).text).toContain('machine du camp')
    expect(ping('172.16.99.8', 0).text).toContain('HORS du réseau')
    expect(ping('172.16.99.8', 2).text).toContain('bloqué par le pare-feu')
  })

  it('completes commands then file names', () => {
    const game = escapeGame(1)
    expect(complete('ca', game)).toEqual({ value: 'cat ', options: [] })
    expect(complete('cat tr', game)).toEqual({ value: 'cat trafic.log', options: [] })
    expect(complete('cat noy', game).options).toEqual([]) // still locked
    expect(complete('s', game).options).toEqual(expect.arrayContaining(['scan', 'statut', 'source', 'sudo']))
    expect(complete('', game)).toEqual({ value: '', options: [] })
  })

  it('derives the HUD numbers', () => {
    const game = escapeGame(2)
    expect(clock(65)).toBe('1:05')
    expect(integrity(0)).toBe(8)
    expect(integrity(5)).toBe(100)
    expect(threat(game)).toBe('ÉLEVÉE')
    expect(threat(escapeGame(1, { status: 'failed' }))).toBe('TOTALE')
    expect(bodyTemp(game, 300)).toBeCloseTo(36.8)
    expect(bodyTemp(game, 0)).toBeCloseTo(40.2)
    expect(bodyTemp(escapeGame(5), 10)).toBe(37.1)
  })
})

describe('console commands', () => {
  it('answers the offline commands', async () => {
    expect(await text('')).toBe('')
    expect(await text('aide')).toContain('RESTAURER UN MODULE')
    expect(await text('HELP')).toContain('MISSION')
    expect(await text('objectif')).toContain('Objectif 1')
    expect(await text('scan', ctx(escapeGame(1)))).toMatch(/RESTAURÉ ✓[\s\S]*cible actuelle[\s\S]*Virus actifs : 8/)
    expect(await text('statut', ctx(escapeGame(2), { left: 125 }))).toMatch(/Temps : 2:05[\s\S]*■■□□□ 2\/5/)
    expect(await text('ls', ctx(escapeGame(1)))).toMatch(/📄 trafic.log[\s\S]*🔒/)
    expect(await text('cesar GXQH42 -3')).toBe('DUNE42')
    expect(await text('cesar GXQH42')).toContain('Usage')
    expect(await text('table')).toContain('A  65 01000001')
    expect(await text('ping 10.0.0.5')).toContain('machine du camp')
    expect(await text('ifconfig')).toContain('10.0.0.9')
    expect(await text('whoami')).toContain('invité')
    expect(await text('whoami', ctx(escapeGame(4)))).toContain('root')
    expect(await text('date')).toMatch(/\d/)
    expect(await text('camel')).toContain('chameau')
    expect(await text('history', ctx(undefined, { history: ['ls', 'scan'] }))).toContain('2  scan')
    expect(await text('rm -rf /')).toContain('virus')
    expect(await text('cat')).toContain('Usage : cat')
    expect(await text('source')).toContain('Usage : source')
    expect(await text('sudo')).toContain('Bien essayé')
    expect(await text('login')).toContain('Usage : login')
  })

  it('returns effects for the console itself', async () => {
    expect((await run('cls', ctx())).effect).toBe('clear')
    expect((await run('exit', ctx())).effect).toBe('quit')
    expect((await run('son off', ctx())).effect).toBe('mute')
    expect((await run('son on', ctx())).effect).toBe('unmute')
  })

  it('refuses game commands once the game is over', async () => {
    const over = ctx(escapeGame(5))
    for (const line of ['objectif', 'indice', 'login X']) expect(await text(line, over)).toContain('pas active')
    expect(await text('DUNE42', over)).toContain('n’est pas reconnu')
  })

  it('reads files from the server, and says when they are locked or missing', async () => {
    serveEscape({
      ...fileServer('message_qg.txt', 'Code = GXQH42'),
      ...fileServer('maintenance.html', '<!-- secret -->'),
      ...fileServer('trafic.log', '', 403),
      ...fileServer('nope.txt', '', 404),
      ...fileServer('boom.txt', '', 500),
    })
    expect(await run('cat MESSAGE_QG.TXT', ctx())).toMatchObject({ lines: [{ text: 'Code = GXQH42', cls: 'file' }] })
    expect(await run('source maintenance.html', ctx())).toMatchObject({ lines: [{ cls: 'hl' }] })
    expect(await text('type trafic.log')).toContain('Accès refusé')
    expect(await text('cat nope.txt')).toContain('introuvable')
    await expect(run('cat boom.txt', ctx())).rejects.toThrow('HTTP 500')
  })

  it('sends answers to the server and reports the outcome', async () => {
    const { state } = serveEscape()
    const wrong = await run('login GXQH42', ctx())
    expect(wrong.answer?.outcome).toBe('wrong')
    expect(wrong.lines[0].cls).toBe('err')

    const solved = await run('login dune42', ctx(state.game))
    expect(solved.game?.solved).toBe(1)
    expect(solved.lines.map((l) => l.text).join('\n')).toMatch(/intégrité 26 %[\s\S]*Nouveau fichier déverrouillé : trafic.log/)

    expect((await run('reboot OASIS', ctx(state.game))).lines[0]).toMatchObject({ cls: 'err' }) // locked
  })

  it('the last module wins without announcing a next one', async () => {
    const { state } = serveEscape()
    state.game = escapeGame(4)
    const res = await run('reboot oasis', ctx(state.game))
    expect(res.game?.status).toBe('won')
    expect(res.lines).toHaveLength(2)
  })

  it('spots an answer typed without its command', async () => {
    serveEscape()
    const res = await run('DUNE42', ctx())
    expect(res.lines[0]).toMatchObject({ cls: 'hl', text: expect.stringContaining('login') })
    expect(await text('bonjour')).toContain('n’est pas reconnu')
  })

  it('asks the server for a hint, charged once', async () => {
    serveEscape()
    const first = await run('indice', ctx())
    expect(first.lines.map((l) => l.text)).toEqual(['(−15 s)', '💡 Reculez de 3'])
    expect((await run('hint', ctx())).lines).toHaveLength(1)
  })
})
