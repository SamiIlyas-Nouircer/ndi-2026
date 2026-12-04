import { useCallback, useEffect, useRef, useState } from 'react'
import { circle, divIcon, imageOverlay, latLngBounds, map, marker, polyline, tileLayer, type Map, type Marker, type Polyline } from 'leaflet'
import { camp, canyon, dune, imageryBounds, interpolate, observation, routeProgress, routes, timing, type ActorId, type Coordinate, type MissionTrack } from './mission'
import 'leaflet/dist/leaflet.css'
import { Icon } from './Icon'
import { GoogleSatelliteMap } from './GoogleSatelliteMap'
import { GoogleReliefMap, type GoogleReliefControls } from './GoogleReliefMap'
import type { GoogleMapControls } from './googleMapsLoader'
import { scoutHazards, type ScoutHazardId } from './scoutHazards'

import { actorElement, actorNames, actors } from './mapActors'
const earthUrl = 'https://earth.google.com/web/@-24.50145,15.7995,900a,7500d,35y,0h,0t,0r'
const googleKeyRequired = 'Clé Google Maps requise'

function actorIcon(id: ActorId) {
  return divIcon({ className: 'namib-leaflet-marker', html: actorElement(id), iconSize: [72, 72], iconAnchor: [36, 67] })
}

function placeIcon(label: string, kind: 'place' | 'warning' | 'camp' | 'destination' | 'picked') {
  const root = document.createElement('span')
  root.className = `namib-map-pin namib-map-pin--${kind}`
  const point = document.createElement('span')
  point.setAttribute('aria-hidden', 'true')
  point.textContent = kind === 'warning' ? '!' : ''
  const text = document.createElement('span')
  text.textContent = label
  root.append(point, text)
  return divIcon({ className: 'namib-leaflet-marker', html: root, iconSize: [20, 20], iconAnchor: [10, 10] })
}

export type MissionMapProps = {
  route: MissionTrack
  elapsed: number
  playing: boolean
  canFollow: boolean
  selectedActor: ActorId | null
  alternateVisible: boolean
  comparisonTrack?: Exclude<MissionTrack, string>
  reported: boolean
  positions: Record<ActorId, Coordinate>
  destinationPin?: Coordinate
  picker: 'track' | 'free' | 'rover' | null
  roverTarget?: Coordinate
  patrolRadius?: number
  destinationError: boolean
  discovered?: ScoutHazardId[]
  scoutTrail?: Coordinate[]
  onHazards?: () => void
  onPickDestination?: () => void
  onDestination: (position: Coordinate) => void
  onActor: (id: ActorId) => void
  onObservation: () => void
  onGuide?: () => void
}

type RouteLayers = Record<'remaining' | 'remainingCasing' | 'traveled' | 'alternate' | 'alternateCasing' | 'scanned', Polyline>

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function MissionMap(props: MissionMapProps) {
  const googleKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  const container = useRef<HTMLDivElement>(null)
  const leaflet = useRef<Map | null>(null)
  const markers = useRef<Partial<Record<ActorId, Marker>>>({})
  const lines = useRef<RouteLayers | null>(null)
  const cameraMoved = useRef(false)
  const current = useRef(props)
  const [following, setFollowing] = useState(false)
  const [basemap, setBasemap] = useState<'satellite' | 'streets'>('satellite')
  const [expanded, setExpanded] = useState(false)
  const [mapToolsOpen, setMapToolsOpen] = useState(false)
  const [googleMode, setGoogleMode] = useState<'satellite' | 'relief' | null>(null)
  const [googleReady, setGoogleReady] = useState(false)
  const [googleError, setGoogleError] = useState<'satellite' | 'relief' | null>(null)
  const googleControls = useRef<GoogleMapControls>(null)
  const reliefControls = useRef<GoogleReliefControls>(null)

  const pauseFollow = useCallback(() => {
    cameraMoved.current = true
    setFollowing(false)
  }, [])

  useEffect(() => {
    current.current = props
  }, [props])

  useEffect(() => {
    const element = container.current
    if (!element) return
    const instance = map(element, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.75,
      minZoom: 2,
      maxZoom: 19,
      scrollWheelZoom: true,
      touchZoom: true,
      preferCanvas: false,
    })
    leaflet.current = instance
    lines.current = {
      alternateCasing: polyline([], { color: '#fff8e5', weight: 8, opacity: 0.8, interactive: false }).addTo(instance),
      alternate: polyline([], { color: '#865019', weight: 4.5, dashArray: '8 8', interactive: false }).addTo(instance),
      traveled: polyline([], { color: '#28533c', weight: 5, opacity: 0.9, interactive: false }).addTo(instance),
      remainingCasing: polyline([], { color: '#fffdf3', weight: 9, opacity: 0.96, interactive: false }).addTo(instance),
      remaining: polyline([], { color: '#145ee8', weight: 5.5, interactive: false }).addTo(instance),
      scanned: polyline([], { color: '#56e0b1', weight: 4, dashArray: '4 7', interactive: false }).addTo(instance),
    }
    marker(camp, { icon: placeIcon('Sesriem Campsite', 'camp'), interactive: false, keyboard: false, zIndexOffset: -200 }).addTo(instance)
    marker(canyon, { icon: placeIcon('Sesriem Canyon', 'destination'), interactive: false, keyboard: false }).addTo(instance)
    marker(dune, { icon: placeIcon('Elim Dune', 'place'), interactive: false, keyboard: false }).addTo(instance)

    for (const id of actors) {
      const label = actorNames[id]
      markers.current[id] = marker(current.current.positions[id], { icon: actorIcon(id), title: label, alt: label, zIndexOffset: 400 })
        .addTo(instance)
        .on('click', () => current.current.onActor(id))
    }

    const resize = new ResizeObserver(() => {
      instance.invalidateSize({ pan: false })
    })
    resize.observe(element)
    instance.on('dragstart dblclick', pauseFollow)
    instance.on('click', ({ latlng }) => {
      if (current.current.picker) current.current.onDestination([latlng.lat, latlng.lng])
    })
    const handleTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) pauseFollow()
    }
    const handleKey = (event: KeyboardEvent) => {
      if (['+', '-', '=', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) pauseFollow()
    }
    element.addEventListener('wheel', pauseFollow, { passive: true })
    element.addEventListener('touchstart', handleTouch, { passive: true })
    element.addEventListener('keydown', handleKey)
    instance.setView([-24.498, 15.773], 12)
    return () => {
      resize.disconnect()
      element.removeEventListener('wheel', pauseFollow)
      element.removeEventListener('touchstart', handleTouch)
      element.removeEventListener('keydown', handleKey)
      instance.remove()
      leaflet.current = null
      markers.current = {}
      lines.current = null
    }
  }, [pauseFollow])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const satellite = basemap === 'satellite'
    const fallback = satellite && imageOverlay('/namib/sesriem-satellite.jpg', imageryBounds, {
      alt: '', className: 'namib-satellite', pane: 'tilePane', zIndex: 0,
    }).addTo(instance)
    const tiles = tileLayer(satellite
      ? 'https://a.tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg'
      : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxNativeZoom: satellite ? 14 : 19,
      maxZoom: 19,
      zIndex: 1,
      opacity: satellite ? 0 : 1,
      keepBuffer: 1,
      className: satellite ? 'namib-satellite' : '',
    })
    // Reveal the first set of satellite tiles together to avoid flashing
    // mismatched imagery from the locally bundled map between tiles.
    if (satellite) tiles.once('load', () => tiles.setOpacity(1))
    tiles.addTo(instance)
    return () => { tiles.remove(); if (fallback) fallback.remove() }
  }, [basemap])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || props.picker !== 'track') return
    const tracks = polyline(Object.values(routes).map((route) => route.points), {
      color: '#fffdf3', weight: 3, opacity: 0.85, dashArray: '5 6', interactive: false,
    }).addTo(instance)
    return () => { tracks.remove() }
  }, [props.picker])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || !props.roverTarget) return
    const target = marker(props.roverTarget, {
      icon: placeIcon('Objectif robot', 'picked'), interactive: false, keyboard: false, zIndexOffset: 220,
    }).addTo(instance)
    return () => { target.remove() }
  }, [props.roverTarget])

  const [explorerLat, explorerLng] = props.positions.explorer
  useEffect(() => {
    const instance = leaflet.current
    if (!instance || !props.patrolRadius) return
    const area = circle([explorerLat, explorerLng], {
      radius: props.patrolRadius, color: '#654a91', weight: 3, dashArray: '6 5', fillOpacity: 0.15, interactive: false,
    }).addTo(instance)
    return () => { area.remove() }
  }, [explorerLat, explorerLng, props.patrolRadius])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || !props.destinationPin) return
    const pin = marker(props.destinationPin, {
      icon: placeIcon('Destination', 'picked'), interactive: false, keyboard: false, zIndexOffset: 200,
    }).addTo(instance)
    return () => { pin.remove() }
  }, [props.destinationPin])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const prefersInstant = !props.playing || prefersReducedMotion()
    const origins: Partial<Record<ActorId, Coordinate>> = {}
    const priority = props.selectedActor ?? 'explorer'
    const focusPoint = instance.latLngToContainerPoint(props.positions[priority])
    const hazardPoint = props.reported ? instance.latLngToContainerPoint(observation.position) : null
    for (const id of actors) {
      const item = markers.current[id]
      const from = item?.getLatLng()
      if (!item || !from) continue
      const target = props.positions[id]
      origins[id] = [from.lat, from.lng]
      const element = item.getElement()
      if (!element) continue
      const point = instance.latLngToContainerPoint(target)
      const crowded = point.distanceTo(focusPoint) < 72 || (hazardPoint && point.distanceTo(hazardPoint) < 58)
      const lowerPriority = id !== priority && id !== 'explorer'
      element.classList.toggle('namib-label-hidden', Boolean(lowerPriority && crowded))
      element.classList.toggle('namib-actor-selected', props.selectedActor === id)
      item.setZIndexOffset(id === priority ? 490 : 390)
      if (!prefersInstant && (target[0] !== from.lat || target[1] !== from.lng)) {
        const radians = Math.atan2((target[1] - from.lng) * Math.cos(target[0] * Math.PI / 180), target[0] - from.lat)
        element.style.setProperty('--actor-heading', `${radians * 180 / Math.PI}deg`)
        element.classList.add('namib-heading-visible')
      }
    }

    function draw(progress: number) {
      for (const id of actors) {
        const from = origins[id]
        if (from) markers.current[id]?.setLatLng(interpolate(from, props.positions[id], progress))
      }
      if (following && props.canFollow && instance) {
        const { x, y } = instance.getSize()
        const explorer = markers.current.explorer?.getLatLng()
        if (explorer) instance.panInside(explorer, { padding: [Math.round(x * 0.24), Math.round(y * 0.25)], animate: false })
      }
    }

    if (prefersInstant) {
      draw(1)
      return
    }

    const started = performance.now()
    let frame: number
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - started) / timing.tick))
      draw(progress)
      if (progress < 1) frame = window.requestAnimationFrame(step)
    }
    frame = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(frame)
  }, [props.positions, props.playing, props.reported, props.selectedActor, props.canFollow, following])

  useEffect(() => {
    const paths = lines.current
    if (!paths) return
    const { traveled, remaining } = routeProgress(props.route, props.elapsed)
    const alternate = props.alternateVisible ? routeProgress('gravel-track', props.elapsed).remaining : props.comparisonTrack?.points ?? []
    paths.remainingCasing.setLatLngs(remaining)
    paths.remaining.setLatLngs(remaining)
    paths.traveled.setLatLngs(traveled)
    paths.alternateCasing.setLatLngs(alternate)
    paths.alternate.setLatLngs(alternate)
    paths.scanned.setLatLngs(props.scoutTrail ?? [])
  }, [props.route, props.elapsed, props.alternateVisible, props.comparisonTrack, props.scoutTrail])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || !props.reported) return
    const area = circle(observation.position, {
      radius: 180, color: '#b66900', weight: 2, dashArray: '5 5',
      fillColor: '#ffb73a', fillOpacity: 0.23, interactive: false,
    }).addTo(instance)
    const pin = marker(observation.position, {
      icon: placeIcon('Scout observation', 'warning'), title: 'Open scout observation', zIndexOffset: 650,
    }).addTo(instance).on('click', () => current.current.onObservation())
    return () => { area.remove(); pin.remove() }
  }, [props.reported])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || !props.discovered?.length) return
    const found = scoutHazards.filter(({ id }) => props.discovered?.includes(id))
    const pins = found.map(({ title, position }) => marker(position, {
      icon: placeIcon(title, 'warning'), title, alt: title, zIndexOffset: 620,
    }).addTo(instance).on('click', () => current.current.onHazards?.()))
    return () => { pins.forEach((pin) => pin.remove()) }
  }, [props.discovered])

  const frameRoute = useCallback(() => {
    const instance = leaflet.current
    if (!instance || !container.current) return
    const width = container.current.clientWidth
    const alternate = props.alternateVisible ? routes['gravel-track'].points : props.comparisonTrack?.points ?? []
    const report = props.reported ? [observation.position] : []
    const routePoints = typeof props.route === 'string' ? routes[props.route].points : props.route.points
    const points = [...routePoints, ...alternate, ...report, ...Object.values(current.current.positions)]
    const view = latLngBounds(points)
    instance.fitBounds(view, {
      paddingTopLeft: width > 720 ? [345, 110] : [24, 100],
      paddingBottomRight: width > 720 ? [120, 75] : [45, 52],
      maxZoom: width > 720 ? 14 : 13.5,
      animate: false,
    })
  }, [props.route, props.alternateVisible, props.reported, props.comparisonTrack])

  useEffect(() => {
    if (!cameraMoved.current) frameRoute()
  }, [frameRoute])

  const reliefPicking = Boolean(props.picker && googleMode === 'relief')
  const remoteVisible = googleReady && !reliefPicking

  function selectGoogle(mode: typeof googleMode) {
    if (googleMode === mode) return
    setGoogleMode(mode)
    setGoogleReady(false)
    setGoogleError(null)
    setFollowing(false)
  }

  function showLocal(layer: typeof basemap) {
    selectGoogle(null)
    setGoogleError(null)
    setBasemap(layer)
  }

  function googleUnavailable() {
    setGoogleError(googleMode)
    setGoogleMode(null)
    setGoogleReady(false)
  }

  function toggleFollow() {
    if (following) {
      pauseFollow()
      return
    }
    cameraMoved.current = false
    setFollowing(true)
    if (!remoteVisible) leaflet.current?.panTo(props.positions.explorer, { animate: !prefersReducedMotion() })
  }

  function activeGoogleControls() {
    return googleMode === 'relief' ? reliefControls.current : googleControls.current
  }

  function zoom(inward: boolean) {
    pauseFollow()
    if (remoteVisible) activeGoogleControls()?.zoom(inward)
    else if (inward) leaflet.current?.zoomIn()
    else leaflet.current?.zoomOut()
  }

  return <>
    <div id="namib-expedition-map" className={`namib-map-shell${expanded ? ' is-expanded' : ''}${props.picker ? ' is-picking' : ''}${remoteVisible ? ' is-google' : ''}`}>
      <div ref={container} className="namib-map" role="region" aria-hidden={remoteVisible} aria-label="Interactive expedition map" />
      {googleMode === 'satellite' && googleKey && <GoogleSatelliteMap {...props} apiKey={googleKey} ref={googleControls}
        following={following} onManualCamera={pauseFollow} onReady={() => setGoogleReady(true)} onUnavailable={googleUnavailable} />}
      {googleMode === 'relief' && googleKey && <GoogleReliefMap {...props} apiKey={googleKey} ref={reliefControls} suspended={reliefPicking}
        onReady={() => setGoogleReady(true)} onUnavailable={googleUnavailable} />}
      {googleMode && !googleReady && !reliefPicking && <p className="namib-pick-hint" role="status">
        {googleMode === 'relief' ? 'Chargement du relief 3D…' : 'Loading Google satellite…'}
      </p>}
      {googleError && <p className="namib-pick-hint" role="alert">
        {googleError === 'relief' ? 'Relief 3D indisponible. La carte reste accessible.' : 'Google satellite unavailable. Showing the local map.'}
      </p>}
      {props.picker && <p className="namib-pick-hint" lang="fr" role={props.destinationError ? 'alert' : 'status'}>
        {props.destinationError ? 'Aucun trajet ici. Touchez une piste ou activez l’exploration libre.'
          : props.picker === 'rover' ? 'Touchez la carte pour choisir l’objectif du robot.'
            : props.picker === 'free' ? 'Touchez la carte pour choisir un point à explorer.' : 'Touchez une piste pour choisir la destination.'}
      </p>}
      <div className="namib-basemaps namib-layer-controls" role="group" aria-label="Basemap">
        <div className="namib-basemaps-desktop">
          <button type="button" aria-pressed={(!googleMode || reliefPicking) && basemap === 'satellite'} onClick={() => showLocal('satellite')}>Satellite</button>
          <button type="button" aria-pressed={(!googleMode || reliefPicking) && basemap === 'streets'} onClick={() => showLocal('streets')}>Streets</button>
          <button type="button" aria-label="Google Satellite" aria-pressed={googleMode === 'satellite'}
            disabled={!googleKey} title={googleKey ? undefined : googleKeyRequired}
            onClick={() => selectGoogle('satellite')}>Google</button>
          <button type="button" aria-label="Relief 3D" aria-pressed={googleMode === 'relief' && !reliefPicking}
            disabled={!googleKey || Boolean(props.picker)} title={googleKey ? undefined : googleKeyRequired}
            onClick={() => selectGoogle('relief')} lang="fr">Relief 3D</button>
        </div>
        <label className="namib-basemaps-phone" lang="fr">
          <Icon name="layers" size={17} />
          <select aria-label="Fond de carte" value={googleMode ? `google-${googleMode}` : basemap} onChange={(event) => {
            const layer = event.currentTarget.value
            if (layer === 'google-relief') selectGoogle('relief')
            else if (layer === 'google-satellite') selectGoogle('satellite')
            else showLocal(layer === 'streets' ? 'streets' : 'satellite')
          }}>
            <option value="satellite">Satellite</option>
            <option value="streets">Pistes</option>
            <option value="google-satellite" disabled={!googleKey}>{googleKey ? 'Google Satellite' : 'Google Satellite · clé requise'}</option>
            <option value="google-relief" disabled={!googleKey || Boolean(props.picker)}>{googleKey ? 'Relief 3D' : 'Relief 3D · clé requise'}</option>
          </select>
        </label>
        <a href={earthUrl} target="_blank" rel="noreferrer" aria-label="Google Earth">Earth ↗</a>
      </div>
      {googleMode === 'relief' && remoteVisible && <div className="namib-basemaps namib-relief-tools" role="group" aria-label="Caméra 3D" lang="fr">
        <button type="button" onClick={() => reliefControls.current?.tilt()}>Incliner</button>
        <button type="button" title="Tourner à gauche" aria-label="Tourner à gauche" onClick={() => reliefControls.current?.rotate(false)}>
          <Icon name="reset" size={17} />
        </button>
        <button type="button" title="Tourner à droite" aria-label="Tourner à droite" onClick={() => reliefControls.current?.rotate(true)}>
          <span className="namib-rotate-right"><Icon name="reset" size={17} /></span>
        </button>
      </div>}
      <div className="namib-map-tools" aria-label="Map controls">
        {props.onGuide && <button type="button" className="namib-guide-launch" onClick={props.onGuide}
          aria-label="Ouvrir le guide de terrain" lang="fr"><Icon name="book" size={18} /> Guide</button>}
        <button type="button" className="namib-map-tool-toggle" aria-label="Réglages de la carte" aria-expanded={mapToolsOpen}
          aria-controls="namib-map-secondary-tools" onClick={() => setMapToolsOpen(!mapToolsOpen)}><Icon name="plus" /></button>
        <div className={`namib-map-secondary-tools${mapToolsOpen ? ' is-open' : ''}`} id="namib-map-secondary-tools">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(true)}><Icon name="plus" /></button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(false)}><Icon name="minus" /></button>
          {props.canFollow && (googleMode !== 'relief' || reliefPicking) && (
            <button type="button" title="Follow explorer" aria-label="Follow explorer" aria-pressed={following} onClick={toggleFollow}><Icon name="locate" /></button>
          )}
        </div>
        <button type="button" title="Recenter on route" aria-label="Recenter on route" onClick={() => {
          cameraMoved.current = false
          setFollowing(false)
          if (remoteVisible) activeGoogleControls()?.frame()
          else frameRoute()
        }}><Icon name="map" /></button>
        <button type="button" className="namib-map-expand" aria-label={expanded ? 'Shrink map' : 'Expand map'} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
          <Icon name={expanded ? 'collapse' : 'expand'} />
        </button>
      </div>
      {Boolean(props.discovered?.length) && (
        <button type="button" className="namib-scout-reports" lang="fr" onClick={props.onHazards}>
          <Icon name="alert" size={17} /> {props.discovered?.length} {props.discovered?.length === 1 ? 'signalement' : 'signalements'}
        </button>
      )}
      <div className="namib-map-legend" aria-label="Route legend">
        {props.scoutTrail && props.scoutTrail.length > 1 && <span><i className="namib-line-sample is-scanned" />Scanné par CH2019</span>}
        {props.elapsed > 0 && <span><i className="namib-line-sample is-traveled" />Traveled</span>}
        {props.elapsed < timing.arrival && <span><i className="namib-line-sample" />Remaining</span>}
        {(props.alternateVisible || props.comparisonTrack) && <span><i className={`namib-line-sample ${googleMode === 'relief' && remoteVisible ? 'is-relief-alternate' : 'is-dashed'}`} />Alternate</span>}
      </div>
      {!remoteVisible && <div className="namib-map-credit">
        {basemap === 'satellite' ? <>
          <a href="https://maps.eox.at/" target="_blank" rel="noreferrer">EOxCloudless</a>
          {' by EOX IT Services GmbH · Modified Copernicus Sentinel data 2016–2017, 2025'}
        </> : <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}
      </div>}
    </div>
    {props.onPickDestination && <button type="button" className="namib-map-destination" lang="fr"
      aria-label={props.picker ? 'Annuler le point sur la carte' : 'Choisir une destination sur la carte'}
      aria-pressed={Boolean(props.picker)} onClick={props.onPickDestination}>
      <Icon name={props.picker ? 'close' : 'pin'} size={17} /> {props.picker ? 'Annuler' : 'Choisir une destination'}
    </button>}
  </>
}
