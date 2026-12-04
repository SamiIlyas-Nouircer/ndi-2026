import { Map as LeafletMap } from 'leaflet'
import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, expect, it, vi } from 'vitest'

const camera = vi.hoisted(() => ({ zoom: vi.fn(), frame: vi.fn(), tilt: vi.fn(), rotate: vi.fn() }))

vi.mock('./GoogleReliefMap', async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import('react')
  const GoogleReliefMap = forwardRef<typeof camera, { onReady: () => void; onUnavailable: () => void }>(
    function ReliefStub({ onReady, onUnavailable }, ref) {
      useImperativeHandle(ref, () => camera, [])
      useEffect(() => { onReady() }, [onReady])
      return <button type="button" onClick={onUnavailable}>Simuler une erreur 3D</button>
    },
  )
  return { GoogleReliefMap }
})

vi.mock('./GoogleSatelliteMap', async () => {
  const { forwardRef, useImperativeHandle } = await import('react')
  const GoogleSatelliteMap = forwardRef<typeof camera, { onReady: () => void; onUnavailable: () => void }>(
    function SatelliteStub({ onReady, onUnavailable }, ref) {
      useImperativeHandle(ref, () => camera, [])
      return <>
        <button type="button" onClick={onReady}>Simuler les tuiles visibles</button>
        <button type="button" onClick={onUnavailable}>Simuler une erreur satellite</button>
      </>
    },
  )
  return { GoogleSatelliteMap }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('connects the mission toolbar to relief camera controls and returns to the local map on error', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key')
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  const { Cockpit } = await import('./Cockpit')
  render(<Cockpit />)

  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('Relief 3D')
  click('Incliner')
  click('Tourner à gauche')
  click('Tourner à droite')
  click('Zoom in')
  click('Recenter on route')
  expect(camera.tilt).toHaveBeenCalledOnce()
  expect(camera.rotate.mock.calls).toEqual([[false], [true]])
  expect(camera.zoom).toHaveBeenCalledWith(true)
  expect(camera.frame).toHaveBeenCalledOnce()

  click('Choisir sur la carte')
  expect(screen.queryByRole('group', { name: 'Caméra 3D' })).toBeNull()
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
  click('Annuler la sélection')
  click('Simuler une erreur 3D')
  expect(screen.getByRole('alert').textContent).toContain('Relief 3D indisponible')
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
})

it('keeps Leaflet usable while Google loads and returns to it when Google fails', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key')
  let resize: VoidFunction | undefined
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: VoidFunction) { resize = callback }
    observe() {}
    disconnect() {}
  })
  const invalidateSize = vi.spyOn(LeafletMap.prototype, 'invalidateSize')
  const { Cockpit } = await import('./Cockpit')
  render(<Cockpit />)
  resize?.()
  expect(invalidateSize).toHaveBeenCalledWith({ pan: false })
  invalidateSize.mockRestore()

  fireEvent.click(screen.getByRole('button', { name: 'Google Satellite' }))
  expect(screen.getByText('Loading Google satellite…')).toBeTruthy()
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Simuler les tuiles visibles' }))
  expect(screen.queryByRole('region', { name: 'Interactive expedition map' })).toBeNull()

  const follow = screen.getByRole('button', { name: 'Follow explorer' })
  fireEvent.click(follow)
  expect(follow.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Google Satellite' }))
  expect(screen.queryByText('Loading Google satellite…')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
  expect(camera.zoom).toHaveBeenCalledWith(false)
  expect(follow.getAttribute('aria-pressed')).toBe('false')

  fireEvent.click(screen.getByRole('button', { name: 'Simuler une erreur satellite' }))
  expect(screen.getByRole('alert').textContent).toBe('Google satellite unavailable. Showing the local map.')
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
})

it('explains the missing key and keeps the local map and Earth link available', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  const { Cockpit } = await import('./Cockpit')
  render(<Cockpit />)

  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Relief 3D' }).disabled).toBe(true)
  expect(screen.getByRole<HTMLOptionElement>('option', { name: 'Relief 3D · clé requise' }).disabled).toBe(true)
  expect(screen.getByRole('link', { name: 'Google Earth' }).getAttribute('href')).toMatch(/^https:\/\/earth\.google\.com\//)
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
})
