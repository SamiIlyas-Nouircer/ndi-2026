import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BodyWeather } from '../api'
import { bodyWeather } from '../test/fixtures'
import { WeatherWidget } from './WeatherWidget'

afterEach(cleanup)

const show = (weather: BodyWeather | null, error: string | null = null, onRefresh = vi.fn()) =>
  render(<WeatherWidget weather={weather} error={error} onRefresh={onRefresh} />)
const card = () => screen.getByRole('region', { name: 'Météo' })

describe('<WeatherWidget />', () => {
  it('waits for the first reading', () => {
    show(null)
    expect(screen.getByText('Chargement de la météo…').getAttribute('aria-busy')).toBe('true')
  })

  it('offers a retry when the weather cannot be read', () => {
    const onRefresh = vi.fn()
    show(null, 'HTTP 503', onRefresh)
    expect(screen.getByText('HTTP 503')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    expect(onRefresh).toHaveBeenCalled()
  })

  it('shows the conditions and a critical heat alert', () => {
    show(bodyWeather)
    expect(card().className).toContain('wx-critical')
    expect(screen.getByText('Danger').className).toContain('risk-critical')
    expect(screen.getByText('44.6°C')).toBeTruthy()
    expect(screen.getByText('Ressenti 39.1 °C')).toBeTruthy()
    expect(screen.getByText('Vent 22 km/h · 7 % HR')).toBeTruthy()
    expect(screen.getByText('Sesriem, désert du Namib')).toBeTruthy()
    expect(screen.getByText('Chaleur extrême').closest('li')?.className).toContain('sev-critical')
  })

  it('flags a warning, and a clear sky', () => {
    const storm = { type: 'storm', severity: 'warning', title: 'Fortes rafales', detail: 'Vent fort, vent 42 km/h.' } as const
    const { rerender } = show({ ...bodyWeather, alerts: [storm] })
    expect(screen.getByText('Vigilance')).toBeTruthy()
    expect(card().className).toContain('wx-warning')
    rerender(<WeatherWidget weather={{ ...bodyWeather, alerts: [] }} error={null} onRefresh={vi.fn()} />)
    expect(screen.getByText('Dégagé')).toBeTruthy()
    expect(screen.queryByRole('listitem')).toBeNull()
  })
})
