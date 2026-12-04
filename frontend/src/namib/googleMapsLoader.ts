import type { Coordinate } from './mission'

export const authFailureEvent = 'namib-google-maps-auth-failure'

type GoogleWindow = Window & { namibGoogleMapsReady?: () => void; gm_authFailure?: () => void }
let mapsReady: Promise<void> | undefined

export function loadMaps(apiKey: string) {
  if (typeof google !== 'undefined' && google.maps) return Promise.resolve()
  mapsReady ??= new Promise<void>((resolve, reject) => {
    const browser = window as GoogleWindow
    browser.gm_authFailure = () => window.dispatchEvent(new Event(authFailureEvent))
    browser.namibGoogleMapsReady = () => { delete browser.namibGoogleMapsReady; resolve() }
    const src = new URL('https://maps.googleapis.com/maps/api/js')
    src.search = new URLSearchParams({
      key: apiKey, callback: 'namibGoogleMapsReady', loading: 'async', v: 'quarterly',
    }).toString()
    const script = document.createElement('script')
    script.async = true
    script.src = src.href
    script.onerror = () => {
      delete browser.namibGoogleMapsReady
      script.remove()
      mapsReady = undefined
      reject(new Error('Google Maps could not be loaded'))
    }
    document.head.append(script)
  })
  return mapsReady
}

export const latLng = ([lat, lng]: Coordinate): google.maps.LatLngLiteral => ({ lat, lng })

export type GoogleMapControls = { frame: () => void; zoom: (inward: boolean) => void }

/** A tilted camera over the middle of the points, far enough back to see them all. */
export function reliefCamera(points: Coordinate[]) {
  const spots = points.length ? points : [[-24.498, 15.773] as Coordinate]
  const lats = spots.map(([lat]) => lat)
  const lngs = spots.map(([, lng]) => lng)
  const [north, south, east, west] = [Math.max(...lats), Math.min(...lats), Math.max(...lngs), Math.min(...lngs)]
  const metres = Math.max((north - south) * 111_000, (east - west) * 111_000 * Math.cos(((north + south) / 2) * Math.PI / 180))
  return {
    center: { lat: (north + south) / 2, lng: (east + west) / 2, altitude: 800 },
    tilt: 58, heading: 0, range: Math.min(22000, Math.max(2500, metres * 1.6)),
  }
}
