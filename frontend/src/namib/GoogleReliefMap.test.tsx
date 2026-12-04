import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { createRef } from 'preact'
import { afterEach, expect, it, vi } from 'vitest'
import { GoogleReliefMap, type GoogleReliefControls } from './GoogleReliefMap'
import { reliefCamera } from './googleMapsLoader'
import { camp, canyon, dune, hazards, routes, type ActorId, type Coordinate } from './mission'

class ReliefScene extends HTMLElement {
  tilt: number | null = 58
  heading: number | null = 0
  range: number | null = 6800
}
class ReliefPin extends HTMLElement { position?: google.maps.LatLngLiteral }
class ReliefGlyph extends HTMLElement {}
class ReliefLine extends HTMLElement { path?: google.maps.LatLngLiteral[] }
customElements.define('test-relief-scene', ReliefScene)
customElements.define('test-relief-pin', ReliefPin)
customElements.define('test-relief-glyph', ReliefGlyph)
customElements.define('test-relief-line', ReliefLine)

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function mockLibraries() {
  return {
    PinElement: ReliefGlyph,
    Map3DElement: ReliefScene,
    Marker3DInteractiveElement: ReliefPin,
    Polyline3DElement: ReliefLine,
  }
}

const positions: Record<ActorId, Coordinate> = { explorer: camp, CH2019: dune, QrX16: camp }
const route = routes['access-road'].points

function testProps() {
  return {
    apiKey: 'test', traveled: [], remaining: route, alternate: [], known: [], positions, frame: route,
    onPick: vi.fn(), onActor: vi.fn(), onHazard: vi.fn(), onReady: vi.fn(), onUnavailable: vi.fn(),
  }
}

it('frames every point it is given, within sensible distances', () => {
  const camera = reliefCamera([camp, canyon])
  expect(camera.center.lat).toBeCloseTo((camp[0] + canyon[0]) / 2)
  expect(camera.range).toBeGreaterThanOrEqual(2500)
  expect(reliefCamera([]).range).toBe(2500)
  expect(reliefCamera([[-24, 15], [-26, 17]]).range).toBe(22000)
})

it('reveals a ready 3D scene with the routes, robots and spotted hazards', async () => {
  vi.stubGlobal('google', { maps: { importLibrary: async () => mockLibraries() } })
  const props = testProps()
  const camera = createRef<GoogleReliefControls>()
  const { container, rerender } = render(<GoogleReliefMap {...props} ref={camera} />)
  await waitFor(() => expect(container.querySelector('test-relief-scene')).toBeTruthy())
  const scene = container.querySelector<ReliefScene>('test-relief-scene')!
  expect(screen.queryByRole('region', { name: '3D relief of the mission' })).toBeNull()
  expect(scene.parentElement?.hasAttribute('inert')).toBe(true)

  fireEvent(scene, Object.assign(new Event('gmp-steadychange'), { isSteady: false }))
  expect(props.onReady).not.toHaveBeenCalled()
  act(() => { fireEvent(scene, Object.assign(new Event('gmp-steadychange'), { isSteady: true })) })
  expect(screen.getByRole('region', { name: '3D relief of the mission' })).toBeTruthy()
  expect(props.onReady).toHaveBeenCalledOnce()
  expect(scene.parentElement?.hasAttribute('inert')).toBe(false)

  const lines = () => [...scene.querySelectorAll<ReliefLine>('test-relief-line')]
  expect(lines()).toHaveLength(1)
  expect(lines()[0].path).toHaveLength(route.length)
  const pins = scene.querySelectorAll<ReliefPin>('test-relief-pin')
  expect(pins).toHaveLength(3)
  expect(pins[1].position).toEqual({ lat: dune[0], lng: dune[1] })
  fireEvent(pins[1], new Event('gmp-click'))
  expect(props.onActor).toHaveBeenCalledWith('CH2019')

  rerender(<GoogleReliefMap {...props} ref={camera} traveled={[camp, canyon]} alternate={routes['gravel-track'].points} known={[hazards[0]]} />)
  expect(lines()).toHaveLength(3)
  const hazardPin = scene.querySelectorAll<ReliefPin>('test-relief-pin')[3]
  expect(hazardPin.position).toEqual({ lat: hazards[0].at[0], lng: hazards[0].at[1] })
  fireEvent(hazardPin, new Event('gmp-click'))
  expect(props.onHazard).toHaveBeenCalledWith(hazards[0].id)
  rerender(<GoogleReliefMap {...props} ref={camera} known={[]} />)
  expect(scene.querySelectorAll('test-relief-pin')).toHaveLength(3)

  fireEvent(scene, Object.assign(new Event('gmp-click'), { position: { lat: canyon[0], lng: canyon[1], altitude: 0 } }))
  expect(props.onPick).toHaveBeenCalledWith(canyon)
  fireEvent(scene, Object.assign(new Event('gmp-click'), { position: null }))
  expect(props.onPick).toHaveBeenCalledOnce()

  fireEvent(scene, new Event('gmp-error'))
  expect(props.onUnavailable).toHaveBeenCalledOnce()
})

it('moves the 3D camera from the map controls', async () => {
  vi.stubGlobal('google', { maps: { importLibrary: async () => mockLibraries() } })
  const camera = createRef<GoogleReliefControls>()
  const { container } = render(<GoogleReliefMap {...testProps()} ref={camera} />)
  await waitFor(() => expect(container.querySelector('test-relief-scene')).toBeTruthy())
  const scene = container.querySelector<ReliefScene>('test-relief-scene')!

  camera.current?.tilt()
  expect(scene.tilt).toBe(70)
  camera.current?.tilt()
  expect(scene.tilt).toBe(0)
  camera.current?.rotate(false)
  expect(scene.heading).toBe(315)
  camera.current?.rotate(true)
  expect(scene.heading).toBe(0)
  scene.range = 6800
  camera.current?.zoom(true)
  expect(scene.range).toBe(5100)
  camera.current?.frame()
  expect(scene.range).toBe(reliefCamera(route).range)

  scene.tilt = null
  scene.heading = null
  scene.range = null
  camera.current?.tilt()
  camera.current?.rotate(true)
  camera.current?.zoom(true)
  expect([scene.tilt, scene.heading, scene.range]).toEqual([70, 45, reliefCamera(route).range * 0.75])
})

it('reports a loading timeout when the scene never settles', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('google', { maps: { importLibrary: async () => mockLibraries() } })
  const props = testProps()
  render(<GoogleReliefMap {...props} />)
  await act(async () => { await vi.advanceTimersByTimeAsync(32000) })
  expect(props.onReady).not.toHaveBeenCalled()
  expect(props.onUnavailable).toHaveBeenCalledOnce()
})

it('drops a late SDK answer once the relief view is closed', async () => {
  let finish!: (libraries: ReturnType<typeof mockLibraries>) => void
  const pending = new Promise<ReturnType<typeof mockLibraries>>((resolve) => { finish = resolve })
  const importLibrary = vi.fn().mockReturnValue(pending)
  vi.stubGlobal('google', { maps: { importLibrary } })
  const props = testProps()
  const { container, unmount } = render(<GoogleReliefMap {...props} />)
  await waitFor(() => expect(importLibrary).toHaveBeenCalledTimes(2))
  unmount()
  await act(async () => { finish(mockLibraries()); await pending })
  expect(container.querySelector('test-relief-scene')).toBeNull()
  expect(props.onReady).not.toHaveBeenCalled()
  expect(props.onUnavailable).not.toHaveBeenCalled()
})
