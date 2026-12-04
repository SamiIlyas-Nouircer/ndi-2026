import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  circle, divIcon, imageOverlay, latLngBounds, map, marker, polyline, tileLayer,
  type Circle, type Map, type Marker, type Polyline,
} from 'leaflet'
import {
  camp, destinationIds, edges, imageryBounds, interpolate, places, surfaceLabel, timing,
  type ActorId, type Coordinate, type Hazard, type HazardId,
} from './mission'
import { cameraRange, type ScoutActivity } from './scout'
import { attribution, configuredKey, forgetKey, openSession, saveKey, tileTemplate, type GoogleSession } from './googleTiles'
import { GoogleReliefMap, type GoogleReliefControls } from './GoogleReliefMap'
import 'leaflet/dist/leaflet.css'
import { Icon } from './Icon'
import { isTyping } from './keys'

const actors: ActorId[] = ['explorer', 'CH2019', 'QrX16']
type Basemap = 'satellite' | 'streets' | 'google'
const basemapStorage = 'namib.basemap'

function actorIcon(id: ActorId) {
  const root = document.createElement('span')
  root.className = `namib-actor namib-actor--${id}`
  const art = document.createElement('span')
  art.className = 'namib-actor-art'
  const heading = document.createElement('span')
  heading.className = 'namib-actor-heading'
  heading.setAttribute('aria-hidden', 'true')
  const label = document.createElement('span')
  label.className = 'namib-actor-label'
  label.textContent = id === 'explorer' ? 'Explorer' : id
  root.append(heading, art, label)
  return divIcon({ className: 'namib-leaflet-marker', html: root, iconSize: [72, 72], iconAnchor: [36, 67] })
}

function placeIcon(label: string, kind: 'place' | 'warning' | 'caution' | 'camp' | 'destination' | 'flag' | 'via') {
  const root = document.createElement('span')
  root.className = `namib-map-pin namib-map-pin--${kind}`
  const point = document.createElement('span')
  point.setAttribute('aria-hidden', 'true')
  point.textContent = kind === 'warning' || kind === 'caution' ? '!' : ''
  const text = document.createElement('span')
  text.textContent = label
  root.append(point, text)
  return divIcon({ className: 'namib-leaflet-marker', html: root, iconSize: [20, 20], iconAnchor: [10, 10] })
}

type Props = {
  /** Path walked so far, path still planned, and the safer alternative being suggested. */
  traveled: Coordinate[]
  remaining: Coordinate[]
  alternate: Coordinate[]
  /** Hazards spotted so far: they stay on the map. */
  known: Hazard[]
  /** Where the explorer is heading, a point they route through, and a point picked off the places list. */
  target: string | null
  via: Coordinate | null
  point: Coordinate | null
  /** Points to keep in view, and a key that changes when the view should be reframed. */
  frame: Coordinate[]
  frameKey: string
  playing: boolean
  canFollow: boolean
  selectedActor: ActorId | null
  positions: Record<ActorId, Coordinate>
  scoutTrail: Coordinate[][]
  scoutActivity: ScoutActivity
  /** What clicking the map does, or null when clicks do nothing. */
  pickHint: string | null
  onPick: (point: Coordinate) => void
  onHazard: (id: HazardId) => void
  onActor: (id: ActorId) => void
  /** Opens the field guide, when there is one. */
  onGuide?: () => void
}

type RouteLayers = Record<'remaining' | 'remainingCasing' | 'traveled' | 'alternate' | 'alternateCasing' | 'trail', Polyline>

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function storedBasemap(): Basemap {
  try {
    const saved = window.localStorage.getItem(basemapStorage)
    if (saved === 'streets' || (saved === 'google' && configuredKey())) return saved
  } catch { /* storage unavailable */ }
  return 'satellite'
}

export function MissionMap(props: Props) {
  const container = useRef<HTMLDivElement>(null)
  const leaflet = useRef<Map | null>(null)
  const markers = useRef<Partial<Record<ActorId, Marker>>>({})
  const lines = useRef<RouteLayers | null>(null)
  const destinationPins = useRef<Partial<Record<string, Marker>>>({})
  const range = useRef<Circle | null>(null)
  const cameraMoved = useRef(false)
  const current = useRef(props)
  const [following, setFollowing] = useState(false)
  const [basemap, setBasemap] = useState<Basemap>(storedBasemap)
  const [expanded, setExpanded] = useState(false)
  const [googleKey, setGoogleKey] = useState(configuredKey)
  const [session, setSession] = useState<GoogleSession | null>(null)
  const [keyForm, setKeyForm] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [googleError, setGoogleError] = useState('')
  const [copyright, setCopyright] = useState('')
  // The 3D relief (Google Maps JavaScript API) is drawn over the 2D map once it is ready.
  const [relief, setRelief] = useState(false)
  const [reliefReady, setReliefReady] = useState(false)
  const [reliefError, setReliefError] = useState(false)
  const reliefControls = useRef<GoogleReliefControls>(null)
  const showingRelief = relief && reliefReady

  const pauseFollow = useCallback(() => {
    cameraMoved.current = true
    setFollowing(false)
  }, [])

  // Map clicks must always see the latest settings, even right after a change.
  useLayoutEffect(() => {
    current.current = props
  }, [props])

  useEffect(() => {
    try { window.localStorage.setItem(basemapStorage, basemap) } catch { /* storage unavailable */ }
  }, [basemap])

  useEffect(() => {
    const element = container.current
    if (!element) return
    const instance = map(element, {
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.25,
      zoomDelta: 0.75,
      minZoom: 2,
      maxZoom: 20,
      scrollWheelZoom: true,
      touchZoom: true,
      preferCanvas: false,
    })
    leaflet.current = instance

    // The whole track network, faint, with each track named on hover.
    for (const edge of edges) {
      polyline(edge.points, {
        color: '#fffaf0', weight: 3, opacity: 0.65, dashArray: edge.surface === 'road' ? undefined : '2 7', interactive: false,
      }).addTo(instance)
      polyline(edge.points, { color: '#ffffff', weight: 24, opacity: 0, className: `namib-route-hit namib-route-hit--${edge.id}` })
        .addTo(instance)
        .bindTooltip(() => `<strong>${edge.name}</strong> · ${surfaceLabel[edge.surface]}<br>${current.current.pickHint ?? ''}`,
          { sticky: true, direction: 'top', className: 'namib-route-tip', offset: [0, -8] })
        .on('mouseover', (event) => event.target.setStyle({ opacity: 0.22 }))
        .on('mouseout', (event) => event.target.setStyle({ opacity: 0 }))
    }
    instance.on('click', (event) => {
      if (current.current.pickHint) current.current.onPick([event.latlng.lat, event.latlng.lng])
    })

    lines.current = {
      alternateCasing: polyline([], { color: '#fff8e5', weight: 8, opacity: 0.8, interactive: false }).addTo(instance),
      alternate: polyline([], { color: '#865019', weight: 4.5, dashArray: '8 8', interactive: false }).addTo(instance),
      traveled: polyline([], { color: '#28533c', weight: 5, opacity: 0.9, interactive: false }).addTo(instance),
      remainingCasing: polyline([], { color: '#fffdf3', weight: 9, opacity: 0.96, interactive: false }).addTo(instance),
      remaining: polyline([], { color: '#145ee8', weight: 5.5, interactive: false }).addTo(instance),
      trail: polyline([], { color: '#3ee6f0', weight: 4, opacity: 0.95, interactive: false, className: 'namib-scan-trail', lineCap: 'round' }).addTo(instance),
    }
    range.current = circle(current.current.positions.CH2019, {
      radius: cameraRange, color: '#13a7b8', weight: 1.5, dashArray: '4 5',
      fillColor: '#5ee9f2', fillOpacity: 0.16, interactive: false, className: 'namib-scan-range',
    })
    marker(camp, { icon: placeIcon(places.camp.name, 'camp'), interactive: false, keyboard: false, zIndexOffset: -200 }).addTo(instance)
    for (const id of destinationIds) {
      destinationPins.current[id] = marker(places[id].at, { icon: placeIcon(places[id].name, 'place'), interactive: false, keyboard: false })
        .addTo(instance)
    }

    for (const id of actors) {
      const label = id === 'explorer' ? 'Explorer' : id
      markers.current[id] = marker(current.current.positions[id], { icon: actorIcon(id), title: label, alt: label, zIndexOffset: 400 })
        .addTo(instance)
        .on('click', () => current.current.onActor(id))
    }

    const resize = new ResizeObserver(() => {
      instance.invalidateSize({ pan: false })
    })
    resize.observe(element)
    instance.on('dragstart dblclick', pauseFollow)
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
      destinationPins.current = {}
      lines.current = null
      range.current = null
    }
  }, [pauseFollow])

  // Google imagery needs a session opened with the key before tiles can load.
  useEffect(() => {
    if (basemap !== 'google' || !googleKey || session?.key === googleKey) return
    let cancelled = false
    openSession(googleKey).then((opened) => {
      if (!cancelled) { setSession(opened); setGoogleError('') }
    }).catch((error: Error) => {
      if (cancelled) return
      setGoogleError(error.message)
      setBasemap('satellite')
      setKeyForm(true)
    })
    return () => { cancelled = true }
  }, [basemap, googleKey, session])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const google = basemap === 'google'
    const satellite = basemap === 'satellite' || google
    const fallback = satellite && imageOverlay('/namib/sesriem-satellite.jpg', imageryBounds, {
      alt: '', className: 'namib-satellite', pane: 'tilePane', zIndex: 0,
    }).addTo(instance)
    if (google && !session) return () => { if (fallback) fallback.remove() }
    const url = google && session ? tileTemplate(session)
      : satellite ? 'https://a.tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg'
        : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
    const tiles = tileLayer(url, {
      maxNativeZoom: google ? 19 : satellite ? 14 : 19,
      maxZoom: 20,
      zIndex: 1,
      opacity: satellite ? 0 : 1,
      keepBuffer: 1,
      className: satellite && !google ? 'namib-satellite' : '',
    })
    // Reveal the first set of satellite tiles together to avoid flashing
    // mismatched imagery from the locally bundled map between tiles.
    if (satellite) tiles.once('load', () => tiles.setOpacity(1))
    tiles.addTo(instance)
    return () => { tiles.remove(); if (fallback) fallback.remove() }
  }, [basemap, session])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance || basemap !== 'google' || !session) return
    let timer = 0
    const update = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const view = instance.getBounds()
        attribution(session, instance.getZoom(), {
          north: view.getNorth(), south: view.getSouth(), east: view.getEast(), west: view.getWest(),
        }).then(setCopyright).catch(() => setCopyright(''))
      }, 250)
    }
    update()
    instance.on('moveend', update)
    return () => { window.clearTimeout(timer); instance.off('moveend', update) }
  }, [basemap, session])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const prefersInstant = !(props.playing || props.scoutActivity !== 'idle') || prefersReducedMotion()
    const origins: Partial<Record<ActorId, Coordinate>> = {}
    const priority = props.selectedActor ?? 'explorer'
    const focusPoint = instance.latLngToContainerPoint(props.positions[priority])
    const hazardPoints = props.known.map((hazard) => instance.latLngToContainerPoint(hazard.at))
    for (const id of actors) {
      const item = markers.current[id]
      const from = item?.getLatLng()
      if (!item || !from) continue
      const target = props.positions[id]
      origins[id] = [from.lat, from.lng]
      const element = item.getElement()
      if (!element) continue
      const point = instance.latLngToContainerPoint(target)
      const crowded = point.distanceTo(focusPoint) < 72 || hazardPoints.some((spot) => point.distanceTo(spot) < 58)
      const lowerPriority = id !== priority && id !== 'explorer'
      element.classList.toggle('namib-label-hidden', Boolean(lowerPriority && crowded))
      element.classList.toggle('namib-actor-selected', props.selectedActor === id)
      if (id === 'CH2019') element.dataset.activity = props.scoutActivity
      if (id === 'explorer') element.classList.toggle('namib-actor-moving', props.playing)
      item.setZIndexOffset(id === priority ? 490 : 390)
      if (!prefersInstant && (target[0] !== from.lat || target[1] !== from.lng)) {
        const radians = Math.atan2((target[1] - from.lng) * Math.cos(target[0] * Math.PI / 180), target[0] - from.lat)
        element.style.setProperty('--actor-heading', `${radians * 180 / Math.PI}deg`)
        element.classList.add('namib-heading-visible')
      }
    }

    const scanning = props.scoutActivity === 'scanning' || props.scoutActivity === 'holding'
    if (range.current) {
      if (scanning) range.current.addTo(instance)
      else range.current.remove()
    }

    function draw(progress: number) {
      for (const id of actors) {
        const from = origins[id]
        if (from) markers.current[id]?.setLatLng(interpolate(from, props.positions[id], progress))
      }
      const scout = markers.current.CH2019?.getLatLng()
      if (scout && scanning) range.current?.setLatLng(scout)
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
  }, [props.positions, props.playing, props.known, props.selectedActor, props.canFollow, props.scoutActivity, following])

  useEffect(() => {
    const paths = lines.current
    if (!paths) return
    paths.remainingCasing.setLatLngs(props.remaining)
    paths.remaining.setLatLngs(props.remaining)
    paths.traveled.setLatLngs(props.traveled)
    paths.alternateCasing.setLatLngs(props.alternate)
    paths.alternate.setLatLngs(props.alternate)
  }, [props.traveled, props.remaining, props.alternate])

  useEffect(() => {
    lines.current?.trail.setLatLngs(props.scoutTrail.filter((segment) => segment.length > 1))
  }, [props.scoutTrail])

  useEffect(() => {
    for (const id of destinationIds) {
      destinationPins.current[id]?.getElement()?.querySelector('.namib-map-pin')
        ?.classList.toggle('is-target', props.target === id)
    }
  }, [props.target])

  // Spotted hazards stay marked for the rest of the mission.
  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const layers = props.known.flatMap((hazard) => {
      const avoid = hazard.severity === 'avoid'
      const area = circle(hazard.at, {
        radius: hazard.radius, color: avoid ? '#b33a00' : '#a77a00', weight: 2, dashArray: '5 5',
        fillColor: avoid ? '#ff8a3a' : '#ffd23a', fillOpacity: 0.22, interactive: false, className: 'namib-hazard-zone',
      }).addTo(instance)
      const pin = marker(hazard.at, {
        icon: placeIcon(hazard.title, avoid ? 'warning' : 'caution'), title: `Open ${hazard.title}`, zIndexOffset: 650,
      }).addTo(instance).on('click', () => current.current.onHazard(hazard.id))
      return [area, pin]
    })
    return () => { for (const layer of layers) layer.remove() }
  }, [props.known])

  useEffect(() => {
    const instance = leaflet.current
    if (!instance) return
    const layers = [
      props.via && marker(props.via, { icon: placeIcon('Via', 'via'), interactive: false, keyboard: false, zIndexOffset: 300 }),
      props.point && marker(props.point, { icon: placeIcon('Walk here', 'flag'), interactive: false, keyboard: false, zIndexOffset: 300 }),
    ].filter((layer): layer is Marker => Boolean(layer))
    for (const layer of layers) layer.addTo(instance)
    return () => { for (const layer of layers) layer.remove() }
  }, [props.via, props.point])

  const previewing = props.alternate.length > 1
  const frameRoute = useCallback(() => {
    const instance = leaflet.current
    if (!instance || !container.current) return
    const width = container.current.clientWidth
    const points = [...props.frame, ...props.alternate, ...Object.values(current.current.positions)]
    const view = latLngBounds(points)
    instance.fitBounds(view, {
      paddingTopLeft: width > 720 ? [365, 110] : [24, 100],
      paddingBottomRight: width > 720 ? [120, 150] : [45, 52],
      maxZoom: width > 720 ? 14 : 13.5,
      animate: false,
    })
    // Reframe when the plan changes (frameKey), not on every step of the walk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.frameKey])

  useEffect(() => {
    if (!cameraMoved.current) frameRoute()
  }, [frameRoute])

  const recenter = useCallback(() => {
    cameraMoved.current = false
    setFollowing(false)
    if (showingRelief) reliefControls.current?.frame()
    else frameRoute()
  }, [frameRoute, showingRelief])

  const toggleFollow = useCallback(() => {
    if (following) {
      pauseFollow()
      return
    }
    cameraMoved.current = false
    setFollowing(true)
    leaflet.current?.panTo(current.current.positions.explorer, { animate: !prefersReducedMotion() })
  }, [following, pauseFollow])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setKeyForm(false)
      if (isTyping(event)) return
      const key = event.key.toLowerCase()
      if (key === 'r') recenter()
      else if (key === 'f' && props.canFollow && !showingRelief) toggleFollow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [recenter, toggleFollow, props.canFollow, showingRelief])

  function zoom(inward: boolean) {
    pauseFollow()
    if (showingRelief) reliefControls.current?.zoom(inward)
    else if (inward) leaflet.current?.zoomIn()
    else leaflet.current?.zoomOut()
  }

  function chooseBasemap(layer: Basemap) {
    setRelief(false)
    setReliefReady(false)
    setReliefError(false)
    setBasemap(layer)
  }

  function chooseRelief() {
    setReliefError(false)
    if (!googleKey) {
      setGoogleError('')
      setKeyForm(true)
      return
    }
    setFollowing(false)
    setRelief(true)
  }

  function reliefUnavailable() {
    setRelief(false)
    setReliefReady(false)
    setReliefError(true)
  }

  function chooseGoogle() {
    if (googleKey) {
      chooseBasemap('google')
      return
    }
    setGoogleError('')
    setKeyForm(true)
  }

  function submitKey(event: { preventDefault(): void }) {
    event.preventDefault()
    const key = keyDraft.trim()
    if (!key) return
    saveKey(key)
    setGoogleKey(key)
    setSession(null)
    setKeyDraft('')
    setKeyForm(false)
    setBasemap('google')
  }

  function removeKey() {
    forgetKey()
    setGoogleKey(configuredKey())
    setSession(null)
    setCopyright('')
    if (basemap === 'google') setBasemap('satellite')
    setRelief(false)
    setReliefReady(false)
    setKeyForm(false)
  }

  const googleLoading = basemap === 'google' && !session

  return (
    <div className={`namib-map-shell${expanded ? ' is-expanded' : ''}${showingRelief ? ' is-google' : ''}`}>
      <div ref={container} className={`namib-map${props.pickHint ? ' is-pickable' : ''}`} role="region"
        aria-hidden={showingRelief} aria-label="Interactive expedition map" />
      {relief && googleKey && <GoogleReliefMap ref={reliefControls} apiKey={googleKey}
        traveled={props.traveled} remaining={props.remaining} alternate={props.alternate} known={props.known}
        positions={props.positions} frame={props.frame} onPick={props.pickHint ? props.onPick : undefined}
        onActor={props.onActor} onHazard={props.onHazard}
        onReady={() => setReliefReady(true)} onUnavailable={reliefUnavailable} />}
      {relief && !reliefReady && <p className="namib-map-status" role="status">Loading 3D relief…</p>}
      {reliefError && <p className="namib-map-status" role="alert">3D relief unavailable. Showing the 2D map.</p>}
      <div className="namib-basemaps" role="group" aria-label="Basemap">
        <span className="namib-basemaps-desktop">
          <button type="button" aria-pressed={!relief && basemap === 'satellite'} onClick={() => chooseBasemap('satellite')}>Satellite</button>
          <button type="button" aria-pressed={!relief && basemap === 'streets'} onClick={() => chooseBasemap('streets')}>Streets</button>
          <button type="button" aria-pressed={!relief && basemap === 'google'} aria-busy={googleLoading} onClick={chooseGoogle}>
            <Icon name="globe" size={15} /> Google Earth
          </button>
          <button type="button" aria-pressed={relief} aria-busy={relief && !reliefReady} onClick={chooseRelief}>
            <Icon name="mountain" size={15} /> 3D relief
          </button>
        </span>
        <label className="namib-basemaps-phone">
          <Icon name="layers" size={16} />
          <select aria-label="Map layer" value={relief ? 'relief' : basemap} onChange={(event) => {
            const layer = event.currentTarget.value
            if (layer === 'relief') chooseRelief()
            else if (layer === 'google') chooseGoogle()
            else chooseBasemap(layer === 'streets' ? 'streets' : 'satellite')
          }}>
            <option value="satellite">Satellite</option>
            <option value="streets">Streets</option>
            <option value="google">Google Earth</option>
            <option value="relief">3D relief</option>
          </select>
        </label>
        <button type="button" className="namib-key-toggle" title="Google Maps key" aria-label="Google Maps key settings"
          aria-expanded={keyForm} onClick={() => { setGoogleError(''); setKeyForm(!keyForm) }}>
          <Icon name="key" size={15} />
        </button>
      </div>
      {keyForm && (
        <form className="namib-key" aria-label="Google Earth imagery" onSubmit={submitKey}>
          <strong><Icon name="globe" size={16} /> Google Earth imagery</strong>
          <p>Google's satellite imagery, shown right here under your routes. Needs a Google Maps key with the Map Tiles API enabled.</p>
          {googleKey ? (
            <p className="namib-key-status"><Icon name="check" size={15} /> Key ending in <code>{googleKey.slice(-4)}</code> is in use.</p>
          ) : null}
          <label>
            <span>{googleKey ? 'Replace key' : 'API key'}</span>
            <input type="password" autoComplete="off" spellCheck={false} placeholder="AIza…" value={keyDraft}
              aria-label="Google Maps API key" onInput={(event) => setKeyDraft(event.currentTarget.value)} />
          </label>
          {googleError && <p className="namib-key-error" role="alert">Google refused the key: {googleError}</p>}
          <small>Saved on this device only. Restrict it to your site in the Google Cloud console.</small>
          <div className="namib-key-actions">
            <button type="submit" className="namib-primary" disabled={!keyDraft.trim()}>Use key</button>
            {googleKey && <button type="button" className="namib-secondary" onClick={removeKey}>Forget key</button>}
            <button type="button" className="namib-secondary" onClick={() => setKeyForm(false)}>Close</button>
          </div>
        </form>
      )}
      {showingRelief && (
        <div className="namib-basemaps namib-relief-tools" role="group" aria-label="3D camera">
          <button type="button" onClick={() => reliefControls.current?.tilt()}>Tilt</button>
          <button type="button" title="Rotate left" aria-label="Rotate left" onClick={() => reliefControls.current?.rotate(false)}>
            <Icon name="reset" size={16} />
          </button>
          <button type="button" title="Rotate right" aria-label="Rotate right" onClick={() => reliefControls.current?.rotate(true)}>
            <span className="namib-rotate-right"><Icon name="reset" size={16} /></span>
          </button>
        </div>
      )}
      <div className="namib-map-tools" aria-label="Map controls">
        {props.onGuide && (
          <button type="button" className="namib-guide-launch" title="Field guide" aria-label="Open the field guide" onClick={props.onGuide}>
            <Icon name="book" />
          </button>
        )}
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoom(true)}><Icon name="plus" /></button>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoom(false)}><Icon name="minus" /></button>
        <button type="button" title="Recenter on route (R)" aria-label="Recenter on route" onClick={recenter}><Icon name="map" /></button>
        {props.canFollow && !showingRelief && (
          <button type="button" title="Follow explorer (F)" aria-label="Follow explorer" aria-pressed={following} onClick={toggleFollow}><Icon name="locate" /></button>
        )}
        <button type="button" className="namib-map-expand" aria-label={expanded ? 'Shrink map' : 'Expand map'} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
          <Icon name={expanded ? 'collapse' : 'expand'} />
        </button>
      </div>
      <div className="namib-map-legend" aria-label="Route legend">
        {props.traveled.length > 1 && <span><i className="namib-line-sample is-traveled" />Traveled</span>}
        {props.remaining.length > 1 && <span><i className="namib-line-sample" />Remaining</span>}
        {previewing && <span><i className="namib-line-sample is-dashed" />Safer route</span>}
        {props.scoutTrail.length > 0 && <span><i className="namib-line-sample is-scanned" />Scanned</span>}
        {props.known.length > 0 && <span><i className="namib-zone-sample" />Hazard zone</span>}
      </div>
      {!showingRelief && <div className="namib-map-credit">
        {basemap === 'google' ? <>
          <span className="namib-google-logo">Google</span>
          {copyright ? ` · ${copyright}` : googleLoading ? ' · connecting…' : ''}
        </> : basemap === 'satellite' ? <>
          <a href="https://maps.eox.at/" target="_blank" rel="noreferrer">EOxCloudless</a>
          {' by EOX IT Services GmbH · Modified Copernicus Sentinel data 2016–2017, 2025'}
        </> : <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}
      </div>}
    </div>
  )
}
