import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { McpEvent } from '../../api'
import { Ridge } from './Ridge'

afterEach(cleanup)

const event = (id: number, outcome: McpEvent['outcome']): McpEvent => ({ id, at: '', name: 'get_cockpit', caller: 'ia', outcome, duration_ms: 1, detail: null })
const texts = (container: Element, selector: string) => [...container.querySelectorAll(selector)].map((el) => el.textContent)

describe('the line of defense under the scene', () => {
  it('names the seven checkpoints and says what each has counted', () => {
    const { container } = render(<Ridge events={[]} byOutcome={{ ok: 3, refuse: 1, non_authentifie: 1 }} />)
    expect(texts(container, '.ridge-label')).toEqual(['AI', 'Key', 'Origin', 'Format', 'Shield', 'Human', 'Cockpit'])
    expect(texts(container, '.ridge-count')).toEqual(['5 sent', '2 blocked', '0 blocked', '0 rejected', '0 flagged', '0 proposals', '3 delivered'])
    expect(texts(container, '.ridge-count.has-some')).toEqual(['5 sent', '2 blocked', '3 delivered'])
    expect(container.querySelector('.ridge-packet')).toBeNull()
    expect(container.querySelector('figcaption')?.textContent).toContain("No request yet")
  })

  it('replays the latest request on arrival, then sends every new one down the track', () => {
    const first = [event(3, 'ok'), event(2, 'refuse'), event(1, 'ok')]
    const { container, rerender } = render(<Ridge events={first} byOutcome={{}} />)
    const packets = () => [...container.querySelectorAll<HTMLElement>('.ridge-packet')]
    const ends = () => packets().map((p) => Number(p.style.getPropertyValue('--to')).toFixed(2))
    expect(ends()).toEqual(['1.00'])
    expect(packets()[0].className).toContain('tone-ok')
    expect(container.querySelector('figcaption')?.textContent).toBe('Latest request, get_cockpit: done, data returned.')

    // Three more arrive together: they leave one behind the other, oldest first.
    const next = [event(6, 'liaison_coupee'), event(5, 'confirmation_requise'), event(4, 'non_authentifie'), ...first]
    rerender(<Ridge events={next} byOutcome={{}} />)
    expect(ends()).toEqual(['1.00', '0.17', '0.83', '0.00'])
    expect(packets().map((p) => p.style.getPropertyValue('--wait'))).toEqual(['0s', '0s', '0.22s', '0.44s'])
    expect(packets()[1].className).toContain('tone-blocked')
    expect(packets()[2].className).toContain('tone-waiting')
    expect(container.querySelector('.ridge-stop.is-blocked')?.textContent).toContain('AI') // where the latest one ended

    // The same feed read again sends nothing; a flood is kept to what the track can show.
    rerender(<Ridge events={[...next]} byOutcome={{}} />)
    expect(packets()).toHaveLength(4)
    rerender(<Ridge events={Array.from({ length: 30 }, (_, i) => event(60 - i, 'ok'))} byOutcome={{}} />)
    expect(packets()).toHaveLength(14)
  })

  it('shows that a proposal waits for a person, that the link is cut, and the audit', () => {
    const { container, rerender } = render(<Ridge events={[]} byOutcome={{}} waiting={2} />)
    const human = screen.getByRole('button', { name: /^Human check/ })
    expect(human.getAttribute('aria-label')).toContain('2 waiting')
    expect(human.querySelector('em')?.textContent).toBe('2')
    expect(container.querySelector('.ridge-stop.is-asked')?.textContent).toContain('Human')
    expect(container.querySelector('.ridge-barrier')).toBeNull()

    rerender(<Ridge events={[]} byOutcome={{}} cut />)
    expect(container.querySelector('.ridge-stop.is-asked')).toBeNull()
    expect(container.querySelector('.ridge.is-cut .ridge-barrier')).toBeTruthy()
    expect(container.querySelector('figcaption')?.textContent).toContain('Link cut.')

    rerender(<Ridge events={[]} byOutcome={{}} cut audit={{ running: true }} />)
    expect(container.querySelector('figcaption')?.textContent).toBe('Defence audit. The server is attacking itself…')
    rerender(<Ridge events={[]} byOutcome={{}} audit={{ running: false, held: 13, total: 13 }} />)
    expect(container.querySelector('figcaption')?.textContent).toBe('Defence audit. 13 attacks launched, 13 repelled.')
  })

  it('opens a checkpoint on a click, and closes it on the next', () => {
    const chosen = vi.fn()
    const { container, rerender } = render(<Ridge events={[]} byOutcome={{ refuse: 1 }} onSelect={chosen} />)
    fireEvent.click(screen.getByRole('button', { name: /^Key check/ }))
    expect(chosen).toHaveBeenLastCalledWith('cle')
    rerender(<Ridge events={[]} byOutcome={{ refuse: 1 }} onSelect={chosen} selected="cle" />)
    expect(container.querySelector('.ridge-stop.is-open')?.textContent).toContain('Key')
    expect(screen.getByRole('button', { name: /^Key check/ }).getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('figcaption')?.textContent).toContain('1 blocked. The logbook now shows this check only.')
    fireEvent.click(screen.getByRole('button', { name: /^Key check/ }))
    expect(chosen).toHaveBeenLastCalledWith(null)
  })

  it('works without being told what to do with a click', () => {
    render(<Ridge events={[]} byOutcome={{}} />)
    fireEvent.click(screen.getByRole('button', { name: /^Format check/ }))
    expect(screen.getByRole('button', { name: /^Format check/ }).getAttribute('aria-pressed')).toBe('false')
  })

  it('leans toward the pointer, and comes back level when it leaves', () => {
    const { container } = render(<Ridge events={[]} byOutcome={{}} />)
    const card = container.querySelector('.ridge') as HTMLElement
    fireEvent.pointerMove(card, { clientX: 750, clientY: 50 }) // jsdom lays nothing out: no size, no lean
    expect(card.style.getPropertyValue('--tx')).toBe('')
    card.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 200 }) as DOMRect
    fireEvent.pointerMove(card, { clientX: 750, clientY: 50 })
    expect([card.style.getPropertyValue('--tx'), card.style.getPropertyValue('--ty')]).toEqual(['0.50', '-0.50'])
    fireEvent.pointerLeave(card)
    expect([card.style.getPropertyValue('--tx'), card.style.getPropertyValue('--ty')]).toEqual(['', ''])
  })
})
