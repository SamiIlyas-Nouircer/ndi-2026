import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Game } from './Game'

afterEach(cleanup)

describe('Pingu game route', () => {
  it('boots the engine on the page and tears it down on unmount', () => {
    const { unmount } = render(<Game />)
    expect(document.querySelector('.pingu-root')).not.toBeNull()
    expect(screen.getByRole('link', { name: '← Cockpit' }).getAttribute('href')).toBe('#/')
    expect(document.querySelector('.game-page footer')).not.toBeNull()
    unmount()
    expect(document.querySelector('.pingu-root')).toBeNull()
  })

  it('scrolls in-page anchors instead of changing the hash route', () => {
    render(<Game />)
    const scroll = vi.fn()
    document.getElementById('rules')!.scrollIntoView = scroll
    location.hash = '#/game'
    fireEvent.click(screen.getByRole('link', { name: 'Rules' }))
    expect(scroll).toHaveBeenCalled()
    expect(location.hash).toBe('#/game')
  })

  it('keeps the demo form from submitting', () => {
    render(<Game />)
    const submit = new Event('submit', { cancelable: true })
    document.getElementById('journal')!.dispatchEvent(submit)
    expect(submit.defaultPrevented).toBe(true)
  })

  it('allows the cockpit link to work during a run', () => {
    render(<Game />)
    fireEvent.click(screen.getByRole('button', { name: 'Start descending' }))
    const exit = screen.getByRole('link', { name: '← Cockpit' })
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    exit.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(false)
  })
})
