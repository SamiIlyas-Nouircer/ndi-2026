import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveApi, snapshot } from '../../test/fixtures'
import { Assistant } from '../Assistant'
import { Desert } from './Desert'
import { localTime, namibHour, phase, skyBody, windSeconds } from './scene'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('scene clock and weather', () => {
  it('reads the hour in Sesriem (UTC+2)', () => {
    expect(namibHour('2026-12-03T12:00:00Z')).toBe(14)
    expect(namibHour('2026-12-03T23:30:00Z')).toBe(1.5)
    expect(localTime(namibHour('2026-12-03T04:45:00Z'))).toBe('06:45')
  })

  it('splits the day in four', () => {
    expect([5, 6, 12, 18, 21].map(phase)).toEqual(['nuit', 'aube', 'jour', 'crepuscule', 'nuit'])
  })

  it('moves the sun by day and the moon by night across the right of the sky', () => {
    expect(skyBody(6)).toEqual({ x: 640, y: 300, body: 'soleil' })
    expect(skyBody(12.5)).toMatchObject({ x: 880, y: 90, body: 'soleil' })
    expect(skyBody(1)).toMatchObject({ body: 'lune' })
    for (const h of [0, 3, 9, 15, 18.9, 23]) {
      const { x, y } = skyBody(h)
      expect(x).toBeGreaterThanOrEqual(640)
      expect(x).toBeLessThanOrEqual(1120)
      expect(y).toBeLessThanOrEqual(300)
    }
  })

  it('blows sand faster when the wind is stronger', () => {
    expect(windSeconds(15)).toBe(6)
    expect(windSeconds(75)).toBe(1.2)
    expect(windSeconds(0)).toBe(14)
  })
})

describe('<Desert />', () => {
  it('walks the explorer and his rover, and shows the snake CH2019 detected', () => {
    const { container } = render(<Desert hour={14} snap={snapshot} />)
    expect(container.querySelector('.caravan.is-walking')).toBeTruthy()
    expect(container.querySelector('.scout.is-alert')).toBeTruthy()
    expect(container.querySelector('.snake')).toBeTruthy()
    expect(container.querySelector('.sky-body.is-soleil')).toBeTruthy()
    expect(container.querySelector('.haze')).toBeNull()
  })

  it('rests at camp under the moon, and fills the sky with sand in a storm', () => {
    const night = { ...snapshot, vitals: { ...snapshot.vitals, activity: 'repos' as const } }
    const { container, rerender } = render(<Desert hour={1} snap={night} />)
    expect(container.querySelector('.caravan.is-walking')).toBeNull()
    expect(container.querySelectorAll('.crater')).toHaveLength(3)
    const storm = { ...snapshot, environment: { ...snapshot.environment, sandstorm: true } }
    rerender(<Desert hour={14} snap={storm} />)
    expect(container.querySelector('.wind.is-storm .haze')).toBeTruthy()
    expect(container.querySelectorAll('.wind path')).toHaveLength(16)
  })

  it('draws a calm scene before the sensors answer', () => {
    const { container } = render(<Desert hour={10} snap={null} />)
    expect(container.querySelector('.scout.is-alert')).toBeNull()
    expect(container.querySelectorAll('.wind path')).toHaveLength(8)
  })
})

describe('live facts on the Liaison IA page', () => {
  it('says where, when and what the scene shows', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    expect(await screen.findByText('Sesriem, 14:00')).toBeTruthy()
    expect(screen.getByText('47 °C')).toBeTruthy()
    expect(screen.getByText('Vent 22 km/h')).toBeTruthy()
    expect(screen.getByText("L'explorateur marche")).toBeTruthy()
    expect(container.querySelector('.ia-room')?.getAttribute('data-phase')).toBe('jour')
  })

  it('flags a sandstorm and an explorer at camp', async () => {
    serveApi({
      'GET /api/cockpit': () => ({
        body: {
          ...snapshot,
          time: '2026-12-03T20:00:00Z',
          environment: { ...snapshot.environment, sandstorm: true },
          vitals: { ...snapshot.vitals, activity: 'repos' },
        },
      }),
    })
    const { container } = render(<Assistant />)
    expect(await screen.findByText('Tempête de sable')).toBeTruthy()
    expect(screen.getByText("L'explorateur est au camp")).toBeTruthy()
    expect(container.querySelector('.ia-room')?.getAttribute('data-phase')).toBe('nuit')
  })

  it('runs a whole day in a time-lapse and comes back to the real hour', async () => {
    serveApi()
    render(<Assistant />)
    expect(await screen.findByText('Sesriem, 14:00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voir 24 h en 20 s' }))
    await vi.waitFor(() => expect(screen.queryByText('Sesriem, 14:00')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à l’heure réelle' }))
    expect(await screen.findByText('Sesriem, 14:00')).toBeTruthy()
  })

  it('shifts the dunes with the pointer', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    const hero = container.querySelector('.ia-hero') as HTMLElement
    hero.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    fireEvent.pointerMove(hero, { clientX: 750 })
    expect(hero.style.getPropertyValue('--px')).toBe('0.5')
  })

  it('lets a person choose the hour with the slider', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText('Sesriem, 14:00')
    fireEvent.input(screen.getByLabelText(/Faites glisser le soleil/), { target: { value: '6' } })
    expect(await screen.findByText('Aperçu à 06:00')).toBeTruthy()
    const room = container.querySelector('.ia-room') as HTMLElement
    expect(room.getAttribute('data-phase')).toBe('aube')
    expect(room.style.getPropertyValue('--sky-top')).toMatch(/^#/)
    fireEvent.input(screen.getByLabelText(/Faites glisser le soleil/), { target: { value: '23' } })
    await screen.findByText('Aperçu à 23:00')
    expect(room.getAttribute('data-sky')).toBe('sombre')
    expect(room.getAttribute('data-ground')).toBe('sombre')
  })

  it('lets a person drag the sun across the sky', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText('Sesriem, 14:00')
    const hero = container.querySelector('.ia-hero') as HTMLElement
    hero.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect
    fireEvent.pointerMove(hero, { clientX: 400 })
    expect(screen.getByText('Sesriem, 14:00')).toBeTruthy()
    fireEvent.pointerDown(container.querySelector('.sky-body .disc') as Element, { clientX: 500 })
    fireEvent.pointerMove(hero, { clientX: 600 })
    expect(await screen.findByText('Aperçu à 17:12')).toBeTruthy()
    fireEvent.pointerUp(hero)
    fireEvent.pointerMove(hero, { clientX: 900 })
    expect(screen.getByText('Aperçu à 17:12')).toBeTruthy()
    fireEvent.pointerDown(container.querySelector('h1') as Element, { clientX: 100 })
    fireEvent.pointerMove(hero, { clientX: 300 })
    expect(screen.getByText('Aperçu à 17:12')).toBeTruthy()
  })
})

describe('checkpoints of the trail', () => {
  it('opens a checkpoint and filters the logbook to it', async () => {
    serveApi()
    const { container } = render(<Assistant />)
    await screen.findByText(/il faut la clé opérateur\./)
    expect(container.querySelectorAll('.ia-log li')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle Clé/ }))
    expect(await screen.findByText(/Le journal de bord ne montre\s+plus que ce contrôle/)).toBeTruthy()
    expect(container.querySelectorAll('.ia-log li')).toHaveLength(1)
    expect(container.querySelector('.ridge-stop.is-open')?.textContent).toContain('Clé')
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle Bouclier/ }))
    await vi.waitFor(() => expect(container.querySelector('.ia-log li')?.className).toBe('tone-flagged'))
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle Origine/ }))
    expect(await screen.findByText('Aucune demande ne s’est arrêtée à ce contrôle.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tout afficher' }))
    await vi.waitFor(() => expect(container.querySelectorAll('.ia-log li')).toHaveLength(3))
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle IA/ }))
    await vi.waitFor(() => expect(container.querySelector('.ridge-stop.is-open')).toBeTruthy())
    expect(container.querySelectorAll('.ia-log li')).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: /^Contrôle IA/ }))
    await vi.waitFor(() => expect(container.querySelector('.ridge-stop.is-open')).toBeNull())
  })
})
