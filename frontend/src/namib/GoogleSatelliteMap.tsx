import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { camp, observation, routeProgress, routes, type ActorId } from './mission'
import type { MissionMapProps } from './MissionMap'
import { actorElement, actorNames, actors } from './mapActors'
import { scoutHazards } from './scoutHazards'

import { authFailureEvent, latLng, loadMaps, type GoogleMapControls } from './googleMapsLoader'

type Props = MissionMapProps & {
  apiKey: string
  following: boolean
  onManualCamera: () => void
  onReady: () => void
  onUnavailable: () => void
}

type Overlays = {
  traveled: google.maps.Polyline
  remaining: google.maps.Polyline
  alternate: google.maps.Polyline
  scanned: google.maps.Polyline
  tracks: google.maps.Polyline[]
  actors: Map<ActorId, google.maps.marker.AdvancedMarkerElement>
  destination: google.maps.marker.AdvancedMarkerElement
  roverTarget: google.maps.marker.AdvancedMarkerElement
  scout: google.maps.marker.AdvancedMarkerElement
  hazards: google.maps.marker.AdvancedMarkerElement[]
  patrol: google.maps.Circle
}

function frame(map: google.maps.Map, props: MissionMapProps) {
  const points = typeof props.route === 'string' ? routes[props.route].points : props.route.points
  const bounds = new google.maps.LatLngBounds()
  const alternate = props.alternateVisible ? routes['gravel-track'].points : props.comparisonTrack?.points ?? []
  for (const point of [...points, ...alternate, ...Object.values(props.positions)]) bounds.extend(latLng(point))
  if (props.reported) bounds.extend(latLng(observation.position))
  const wide = map.getDiv().clientWidth > 720
  map.fitBounds(bounds, { left: wide ? 350 : 32, right: 55, top: wide ? 125 : 85, bottom: 50 })
}

export const GoogleSatelliteMap = forwardRef<GoogleMapControls, Props>(function GoogleSatelliteMap(props, controls) {
  const node = useRef<HTMLDivElement>(null)
  const mapRef = useRef<google.maps.Map | null>(null)
  const overlays = useRef<Overlays | null>(null)
  const latest = useRef(props)
  const [ready, setReady] = useState(false)
  const manuallyMoved = useRef(false)

  useEffect(() => { latest.current = props }, [props])

  useImperativeHandle(controls, () => ({
    frame: () => {
      manuallyMoved.current = false
      if (mapRef.current) frame(mapRef.current, latest.current)
    },
    zoom: (inward) => {
      const map = mapRef.current
      if (map) {
        manuallyMoved.current = true
        map.setZoom((map.getZoom() ?? 13) + (inward ? 1 : -1))
      }
    },
  }), [])

  useEffect(() => {
    const container = node.current
    if (!container) return
    const listeners: google.maps.MapsEventListener[] = []
    let active = true
    let loaded = false
    const unavailable = () => { if (active) latest.current.onUnavailable() }
    const timeout = window.setTimeout(unavailable, 18000)
    const manualCamera = () => {
      manuallyMoved.current = true
      latest.current.onManualCamera()
    }
    const touch = (event: TouchEvent) => { if (event.touches.length > 1) manualCamera() }
    window.addEventListener(authFailureEvent, unavailable)
    container.addEventListener('wheel', manualCamera, { passive: true })
    container.addEventListener('touchstart', touch, { passive: true })

    loadMaps(latest.current.apiKey).then(async () => {
      const [{ Map: GoogleMap }, { AdvancedMarkerElement }] = await Promise.all([
        google.maps.importLibrary('maps') as Promise<google.maps.MapsLibrary>,
        google.maps.importLibrary('marker') as Promise<google.maps.MarkerLibrary>,
      ])
      if (!active) return
      const map = new GoogleMap(container, {
        center: latLng(camp), zoom: 13, mapTypeId: 'satellite', mapId: 'DEMO_MAP_ID',
        disableDefaultUI: true, clickableIcons: false, gestureHandling: 'greedy',
      })
      mapRef.current = map

      const marker = (title: string, className: string, onClick?: () => void) => {
        const content = document.createElement('span')
        content.className = 'namib-google-marker '+className
        content.textContent = title
        const item = new AdvancedMarkerElement({ title, content, gmpClickable: Boolean(onClick) })
        if (onClick) listeners.push(item.addListener('click', onClick))
        return item
      }

      overlays.current = {
        traveled: new google.maps.Polyline({ map, strokeColor: '#28533c', strokeWeight: 5, clickable: false }),
        remaining: new google.maps.Polyline({ map, strokeColor: '#216dff', strokeWeight: 6, clickable: false }),
        alternate: new google.maps.Polyline({
          map, strokeOpacity: 0, clickable: false,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: '#ffce85', strokeOpacity: 1, scale: 3 }, repeat: '14px' }],
        }),
        tracks: Object.values(routes).map((route) => new google.maps.Polyline({
          map, path: route.points.map(latLng), visible: false, clickable: false, strokeOpacity: 0, zIndex: -1,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: '#fffdf3', strokeOpacity: 0.85, scale: 2 }, repeat: '11px' }],
        })),
        scanned: new google.maps.Polyline({
          map, strokeOpacity: 0, clickable: false,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeColor: '#56e0b1', strokeOpacity: 1, scale: 3 }, repeat: '12px' }],
        }),
        actors: new Map(actors.map((id) => {
          const content = document.createElement('span')
          content.className = 'namib-google-actor'
          content.append(actorElement(id))
          const item = new AdvancedMarkerElement({ title: actorNames[id], content, anchorTop: '-93%', gmpClickable: true })
          listeners.push(item.addListener('click', () => latest.current.onActor(id)))
          return [id, item]
        })),
        destination: marker('Destination', 'namib-google-destination'),
        roverTarget: marker('Objectif robot', 'namib-google-destination'),
        scout: marker('Scout observation', 'namib-google-scout', () => latest.current.onObservation()),
        hazards: scoutHazards.map(({ title }) => marker(title, 'namib-google-scout', () => latest.current.onHazards?.())),
        patrol: new google.maps.Circle({ map, visible: false, clickable: false, strokeColor: '#654a91', strokeWeight: 3, fillOpacity: 0.15 }),
      }
      listeners.push(
        map.addListener('dragstart', manualCamera),
        map.addListener('click', ({ latLng: position }: google.maps.MapMouseEvent) => {
          if (position && latest.current.picker) latest.current.onDestination([position.lat(), position.lng()])
        }),
        map.addListener('tilesloaded', () => {
          if (!active || loaded) return
          loaded = true
          window.clearTimeout(timeout)
          setReady(true)
          latest.current.onReady()
        }),
      )
      frame(map, latest.current)
    }).catch(unavailable)

    return () => {
      active = false
      window.clearTimeout(timeout)
      window.removeEventListener(authFailureEvent, unavailable)
      container.removeEventListener('wheel', manualCamera)
      container.removeEventListener('touchstart', touch)
      for (const listener of listeners) listener.remove()
      const map = mapRef.current
      const items = overlays.current
      if (items) {
        const { traveled, remaining, alternate, scanned, tracks, patrol, actors, destination, roverTarget, scout, hazards } = items
        for (const layer of [traveled, remaining, alternate, scanned, patrol, ...tracks]) layer.setMap(null)
        for (const pin of [...actors.values(), destination, roverTarget, scout, ...hazards]) pin.map = null
      }
      if (map) google.maps.event.clearInstanceListeners(map)
      container.replaceChildren()
      overlays.current = null
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    const items = overlays.current
    if (!ready || !map || !items) return
    const { traveled, remaining } = routeProgress(props.route, props.elapsed)
    const alternate = props.alternateVisible ? routeProgress('gravel-track', props.elapsed).remaining : props.comparisonTrack?.points ?? []
    items.traveled.setPath(traveled.map(latLng))
    items.remaining.setPath(remaining.map(latLng))
    items.alternate.setPath(alternate.map(latLng))
    items.scanned.setPath((props.scoutTrail ?? []).map(latLng))
    for (const track of items.tracks) track.setVisible(props.picker === 'track')
    for (const [id, marker] of items.actors) {
      marker.position = latLng(props.positions[id])
      if (marker.map !== map) marker.map = map
      marker.classList.toggle('namib-actor-selected', props.selectedActor === id)
    }
    for (const [marker, position] of [
      [items.destination, props.destinationPin],
      [items.roverTarget, props.roverTarget],
      [items.scout, props.reported ? observation.position : undefined],
      ...scoutHazards.map(({ id, position }, index) => [
        items.hazards[index], props.discovered?.includes(id) ? position : undefined,
      ] as const),
    ] as const) {
      if (position) marker.position = latLng(position)
      marker.map = position ? map : null
    }
    items.patrol.setCenter(latLng(props.positions.explorer))
    items.patrol.setRadius(props.patrolRadius ?? 0)
    items.patrol.setVisible(Boolean(props.patrolRadius))
    if (props.following && props.canFollow) {
      const position = latLng(props.positions.explorer)
      const center = map.getCenter()
      if (!center?.equals(position)) map.setCenter(position)
    }
  }, [ready, props])

  useEffect(() => {
    const map = mapRef.current
    if (ready && map && !manuallyMoved.current) frame(map, latest.current)
  }, [ready, props.route, props.comparisonTrack, props.alternateVisible, props.reported])

  return <div ref={node} className={`namib-google-map${ready ? ' is-ready' : ''}`} role="region" aria-hidden={!ready} aria-label="Google satellite expedition map" />
})
