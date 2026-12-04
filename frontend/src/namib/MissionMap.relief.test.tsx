import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, expect, it, vi } from 'vitest'

const camera = vi.hoisted(() => ({ zoom: vi.fn(), frame: vi.fn(), tilt: vi.fn(), rotate: vi.fn() }))
const relief = vi.hoisted(() => ({ ready: true }))

vi.mock('./GoogleReliefMap', async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import('react')
  const GoogleReliefMap = forwardRef<typeof camera, { onReady: () => void; onUnavailable: () => void }>(
    function ReliefStub({ onReady, onUnavailable }, ref) {
      useImperativeHandle(ref, () => camera, [])
      useEffect(() => { if (relief.ready) onReady() }, [onReady])
      return <button type="button" onClick={onUnavailable}>Simulate a 3D error</button>
    },
  )
  return { GoogleReliefMap }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  window.localStorage.clear()
  relief.ready = true
})

async function renderCockpit() {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  const { Cockpit } = await import('./Cockpit')
  return render(<Cockpit />)
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

it('drives the 3D camera from the map toolbar and falls back to the 2D map on error', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key')
  const { container } = await renderCockpit()

  click('3D relief')
  expect(container.querySelector('.namib-map-shell.is-google')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Follow explorer' })).toBeNull()
  click('Tilt')
  click('Rotate left')
  click('Rotate right')
  click('Zoom in')
  click('Recenter on route')
  expect(camera.tilt).toHaveBeenCalledOnce()
  expect(camera.rotate.mock.calls).toEqual([[false], [true]])
  expect(camera.zoom).toHaveBeenCalledWith(true)
  expect(camera.frame).toHaveBeenCalledOnce()

  click('Simulate a 3D error')
  expect(screen.getByRole('alert').textContent).toBe('3D relief unavailable. Showing the 2D map.')
  expect(container.querySelector('.namib-map-shell.is-google')).toBeNull()
  expect(screen.getByRole('button', { name: 'Follow explorer' })).toBeTruthy()

  click('3D relief')
  click('Streets')
  expect(container.querySelector('.namib-map-shell.is-google')).toBeNull()
  expect(screen.getByRole('button', { name: 'Streets' }).getAttribute('aria-pressed')).toBe('true')
})

it('keeps the 2D map in use while the relief loads, and picks layers from the phone menu', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key')
  relief.ready = false
  const { container } = await renderCockpit()
  const layer = screen.getByRole('combobox', { name: 'Map layer' }) as HTMLSelectElement

  fireEvent.change(layer, { target: { value: 'relief' } })
  expect(screen.getByText('Loading 3D relief…').getAttribute('role')).toBe('status')
  expect(container.querySelector('.namib-map-shell.is-google')).toBeNull()
  click('Zoom out')
  expect(camera.zoom).not.toHaveBeenCalled()

  fireEvent.change(layer, { target: { value: 'streets' } })
  expect(screen.queryByText('Loading 3D relief…')).toBeNull()
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeTruthy()
})

it('asks for a Google key before showing the relief', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  await renderCockpit()
  click('3D relief')
  expect(screen.getByRole('form', { name: 'Google Earth imagery' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Simulate a 3D error' })).toBeNull()
})
