import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { observation, routeProgress, routes, type ActorId, type Coordinate } from './mission'
import type { MissionMapProps } from './MissionMap'
import { actorNames, actors } from './mapActors'
import { scoutHazards } from './scoutHazards'
import { authFailureEvent, latLng, loadMaps, type GoogleMapControls } from './googleMapsLoader'

export type GoogleReliefControls = GoogleMapControls & {
  tilt: () => void
  rotate: (clockwise: boolean) => void
}

type Props = MissionMapProps & {
  apiKey: string
  suspended?: boolean
  onReady: () => void
  onUnavailable: () => void
}

type Scene = {
  map: google.maps.maps3d.Map3DElement
  traveled: google.maps.maps3d.Polyline3DElement
  remaining: google.maps.maps3d.Polyline3DElement
  alternate: google.maps.maps3d.Polyline3DElement
  scanned: google.maps.maps3d.Polyline3DElement
  pins: Map<ActorId, google.maps.maps3d.Marker3DInteractiveElement>
  sighting: google.maps.maps3d.Marker3DInteractiveElement
  hazards: google.maps.maps3d.Marker3DInteractiveElement[]
  destination: google.maps.maps3d.Marker3DElement
  roverTarget: google.maps.maps3d.Marker3DElement
}

const actorPins = {
  explorer: { text: 'E', color: '#1a5944' },
  CH2019: { text: 'C', color: '#2057ad' },
  QrX16: { text: 'Q', color: '#604591' },
}

function routeCamera(route: MissionMapProps['route']) {
  const points = typeof route === 'string' ? routes[route].points : route.points
  const [startLat, startLng] = points[0]
  const [endLat, endLng] = points[points.length - 1]
  return {
    center: { lat: (startLat + endLat) / 2, lng: (startLng + endLng) / 2, altitude: 800 },
    tilt: 58, heading: 0, range: 6800,
  }
}

export const GoogleReliefMap = forwardRef<GoogleReliefControls, Props>(function GoogleReliefMap(props, controls) {
  const node = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const latest = useRef(props)
  const [ready, setReady] = useState(false)

  useEffect(() => { latest.current = props }, [props])

  useImperativeHandle(controls, () => ({
    frame: () => {
      if (scene.current) Object.assign(scene.current.map, routeCamera(latest.current.route))
    },
    zoom: (inward) => {
      const map = scene.current?.map
      if (map) map.range = Math.min(22000, Math.max(250, (map.range ?? routeCamera(latest.current.route).range) * (inward ? 0.75 : 1.33)))
    },
    tilt: () => {
      const map = scene.current?.map
      if (map) map.tilt = (map.tilt ?? 0) >= 65 ? 0 : 70
    },
    rotate: (clockwise) => {
      const map = scene.current?.map
      if (map) map.heading = ((map.heading ?? 0) + (clockwise ? 45 : 315)) % 360
    },
  }), [])

  useEffect(() => {
    const container = node.current
    if (!container) return
    const lifecycle = new AbortController()
    const { signal } = lifecycle
    const unavailable = () => { if (!signal.aborted) latest.current.onUnavailable() }
    const timeout = window.setTimeout(unavailable, 32000)
    window.addEventListener(authFailureEvent, unavailable, { signal })

    loadMaps(latest.current.apiKey).then(async () => {
      const [{ Map3DElement, Marker3DInteractiveElement, Marker3DElement, Polyline3DElement }, { PinElement }] = await Promise.all([
        google.maps.importLibrary('maps3d') as Promise<google.maps.Maps3DLibrary>,
        google.maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
      ])
      if (signal.aborted) return

      const map = new Map3DElement({
        ...routeCamera(latest.current.route), mode: 'SATELLITE', maxTilt: 75, defaultUIHidden: true,
      })
      map.addEventListener('gmp-error', unavailable, { signal })
      map.addEventListener('gmp-steadychange', function markReady(event) {
        if (!event.isSteady) return
        map.removeEventListener('gmp-steadychange', markReady)
        window.clearTimeout(timeout)
        setReady(true)
        latest.current.onReady()
      }, { signal })

      const line = (strokeColor: string) => new Polyline3DElement({
        altitudeMode: 'CLAMP_TO_GROUND', strokeColor, strokeWidth: 5, outerColor: '#172e27', outerWidth: 0.45,
      })
      const styledPin = ({ text, color }: { text: string; color: string }) => new PinElement({
        background: color, borderColor: '#fff9ed', glyphColor: '#fff9ed', glyphText: text, scale: 0.9,
      })
      const marker = (label: string, style: Parameters<typeof styledPin>[0], onClick: () => void) => {
        const pin = new Marker3DInteractiveElement({ label, title: label, drawsWhenOccluded: true })
        pin.append(styledPin(style))
        pin.addEventListener('gmp-click', onClick, { signal })
        return pin
      }
      const pins = new Map(actors.map((id) => [id, marker(actorNames[id], actorPins[id], () => latest.current.onActor(id))]))
      const traveled = line('#5baa83')
      const remaining = line('#4687ff')
      const alternate = line('#ffce85')
      const scanned = line('#56e0b1')
      const sighting = marker('Observation CH2019', { text: '!', color: '#995100' }, () => latest.current.onObservation())
      const hazards = scoutHazards.map(({ title }) => marker(title, { text: '!', color: '#995100' }, () => latest.current.onHazards?.()))
      const destination = new Marker3DElement({ label: 'Destination' })
      const roverTarget = new Marker3DElement({ label: 'Objectif robot' })
      scene.current = { map, traveled, remaining, alternate, scanned, pins, sighting, hazards, destination, roverTarget }
      container.append(map)
    }).catch(unavailable)

    return () => {
      lifecycle.abort()
      window.clearTimeout(timeout)
      container.replaceChildren()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    const active = scene.current
    if (!ready || !active) return
    const { traveled, remaining } = routeProgress(props.route, props.elapsed)
    const updateLine = (line: google.maps.maps3d.Polyline3DElement, points: Coordinate[]) => {
      if (points.length < 2) {
        line.remove()
        return
      }
      line.path = points.map(latLng)
      if (!line.isConnected) active.map.append(line)
    }
    const placePin = (pin: google.maps.maps3d.Marker3DElement, position?: Coordinate) => {
      if (!position) {
        pin.remove()
        return
      }
      pin.position = latLng(position)
      if (!pin.isConnected) active.map.append(pin)
    }
    updateLine(active.traveled, traveled)
    updateLine(active.remaining, remaining)
    const comparison = props.alternateVisible ? routes['gravel-track'].points : props.comparisonTrack?.points
    updateLine(active.alternate, comparison ?? [])
    updateLine(active.scanned, props.scoutTrail ?? [])
    for (const [id, pin] of active.pins) placePin(pin, props.positions[id])
    placePin(active.sighting, props.reported ? observation.position : undefined)
    scoutHazards.forEach(({ id, position }, index) => placePin(active.hazards[index], props.discovered?.includes(id) ? position : undefined))
    placePin(active.destination, props.destinationPin)
    placePin(active.roverTarget, props.roverTarget)
  }, [ready, props])

  const visible = ready && !props.suspended
  return <div ref={node} className={`namib-google-map namib-relief-map${visible ? ' is-ready' : ''}`}
    role="region" inert={!visible} aria-hidden={!visible} aria-label="Relief 3D de la mission" lang="fr" />
})
