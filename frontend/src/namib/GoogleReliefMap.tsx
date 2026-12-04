import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { ActorId, Coordinate, Hazard, HazardId } from './mission'
import { authFailureEvent, latLng, loadMaps, reliefCamera, type GoogleMapControls } from './googleMapsLoader'

export type GoogleReliefControls = GoogleMapControls & {
  tilt: () => void
  rotate: (clockwise: boolean) => void
}

type Props = {
  apiKey: string
  traveled: Coordinate[]
  remaining: Coordinate[]
  alternate: Coordinate[]
  known: Hazard[]
  positions: Record<ActorId, Coordinate>
  /** Points to keep in view when framing. */
  frame: Coordinate[]
  onPick?: (point: Coordinate) => void
  onActor: (id: ActorId) => void
  onHazard: (id: HazardId) => void
  onReady: () => void
  onUnavailable: () => void
}

type Scene = {
  map: google.maps.maps3d.Map3DElement
  traveled: google.maps.maps3d.Polyline3DElement
  remaining: google.maps.maps3d.Polyline3DElement
  alternate: google.maps.maps3d.Polyline3DElement
  pins: Map<ActorId, google.maps.maps3d.Marker3DInteractiveElement>
  hazards: google.maps.maps3d.Marker3DInteractiveElement[]
  marker: (label: string, text: string, color: string, onClick: () => void) => google.maps.maps3d.Marker3DInteractiveElement
}

const actorPins: Record<ActorId, { label: string; text: string; color: string }> = {
  explorer: { label: 'Explorer', text: 'E', color: '#1a5944' },
  CH2019: { label: 'CH2019', text: 'C', color: '#2057ad' },
  QrX16: { label: 'QrX16', text: 'Q', color: '#604591' },
}

export const GoogleReliefMap = forwardRef<GoogleReliefControls, Props>(function GoogleReliefMap(props, controls) {
  const node = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const latest = useRef(props)
  const [ready, setReady] = useState(false)

  useEffect(() => { latest.current = props }, [props])

  useImperativeHandle(controls, () => ({
    frame: () => {
      if (scene.current) Object.assign(scene.current.map, reliefCamera(latest.current.frame))
    },
    zoom: (inward) => {
      const map = scene.current?.map
      if (map) map.range = Math.min(22000, Math.max(250, (map.range ?? reliefCamera(latest.current.frame).range) * (inward ? 0.75 : 1.33)))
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
      const [{ Map3DElement, Marker3DInteractiveElement, Polyline3DElement }, { PinElement }] = await Promise.all([
        google.maps.importLibrary('maps3d') as Promise<google.maps.Maps3DLibrary>,
        google.maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
      ])
      if (signal.aborted) return

      const map = new Map3DElement({
        ...reliefCamera(latest.current.frame), mode: 'SATELLITE', maxTilt: 75, defaultUIHidden: true,
      })
      map.addEventListener('gmp-error', unavailable, { signal })
      map.addEventListener('gmp-steadychange', function markReady(event) {
        if (!event.isSteady) return
        map.removeEventListener('gmp-steadychange', markReady)
        window.clearTimeout(timeout)
        setReady(true)
        latest.current.onReady()
      }, { signal })
      map.addEventListener('gmp-click', (event) => {
        const position = event.position
        if (position) latest.current.onPick?.([position.lat, position.lng])
      }, { signal })

      const line = (strokeColor: string) => new Polyline3DElement({
        altitudeMode: 'CLAMP_TO_GROUND', strokeColor, strokeWidth: 5, outerColor: '#172e27', outerWidth: 0.45,
      })
      const marker = (label: string, text: string, color: string, onClick: () => void) => {
        const pin = new Marker3DInteractiveElement({ label, title: label, drawsWhenOccluded: true })
        pin.append(new PinElement({ background: color, borderColor: '#fff9ed', glyphColor: '#fff9ed', glyphText: text, scale: 0.9 }))
        pin.addEventListener('gmp-click', (event) => {
          event.stopPropagation()
          onClick()
        }, { signal })
        return pin
      }
      const pins = new Map((Object.keys(actorPins) as ActorId[]).map((id) => {
        const { label, text, color } = actorPins[id]
        return [id, marker(label, text, color, () => latest.current.onActor(id))]
      }))
      scene.current = {
        map, pins, hazards: [], marker,
        traveled: line('#5baa83'), remaining: line('#4687ff'), alternate: line('#ffce85'),
      }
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
    const updateLine = (line: google.maps.maps3d.Polyline3DElement, points: Coordinate[]) => {
      if (points.length < 2) {
        line.remove()
        return
      }
      line.path = points.map(latLng)
      if (!line.isConnected) active.map.append(line)
    }
    updateLine(active.traveled, props.traveled)
    updateLine(active.remaining, props.remaining)
    updateLine(active.alternate, props.alternate)
    for (const [id, pin] of active.pins) {
      pin.position = latLng(props.positions[id])
      if (!pin.isConnected) active.map.append(pin)
    }
  }, [ready, props.traveled, props.remaining, props.alternate, props.positions])

  // Spotted hazards stay marked, as on the 2D map.
  useEffect(() => {
    const active = scene.current
    if (!ready || !active) return
    for (const pin of active.hazards) pin.remove()
    active.hazards = props.known.map((hazard) => {
      const pin = active.marker(hazard.title, '!', hazard.severity === 'avoid' ? '#b33a00' : '#a77a00', () => latest.current.onHazard(hazard.id))
      pin.position = latLng(hazard.at)
      active.map.append(pin)
      return pin
    })
  }, [ready, props.known])

  return <div ref={node} className={`namib-google-map namib-relief-map${ready ? ' is-ready' : ''}`}
    role="region" inert={!ready} aria-hidden={!ready} aria-label="3D relief of the mission" />
})
