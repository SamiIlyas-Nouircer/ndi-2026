// Google satellite imagery (the imagery behind Google Earth and Maps) through
// the Map Tiles API, drawn inside our own map so routes and robots stay on top.
// https://developers.google.com/maps/documentation/tile/satellite
//
// A Maps key is a browser key: restrict it to your domains and to the Map
// Tiles API in the Google Cloud console. It comes from VITE_GOOGLE_MAPS_API_KEY at
// build time, or is typed in the app and kept on this device only.

const keyStorage = 'namib.googleMapsKey'
const sessionStorageKey = 'namib.googleTilesSession'
const api = 'https://tile.googleapis.com'

export type GoogleSession = { key: string; session: string; expiry: number }
type Bounds = { north: number; south: number; east: number; west: number }

function read(name: string) {
  try { return window.localStorage.getItem(name) } catch { return null }
}

function write(name: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(name)
    else window.localStorage.setItem(name, value)
  } catch { /* storage can be unavailable (private mode); the key then lasts for this visit */ }
}

export function configuredKey(): string {
  const env = import.meta.env as Record<string, string | undefined>
  return (env.VITE_GOOGLE_MAPS_API_KEY ?? env.VITE_GOOGLE_MAPS_KEY)?.trim() || read(keyStorage) || ''
}

export function saveKey(key: string) {
  write(keyStorage, key.trim() || null)
  write(sessionStorageKey, null)
}

export function forgetKey() {
  saveKey('')
}

async function failure(response: Response) {
  try {
    const body = await response.json() as { error?: { message?: string } }
    if (body.error?.message) return body.error.message
  } catch { /* not JSON */ }
  return `Google answered ${response.status}`
}

/** Reuse a saved session for this key, or open a new one (they last about two weeks). */
export async function openSession(key: string, now = Date.now()): Promise<GoogleSession> {
  const saved = read(sessionStorageKey)
  if (saved) {
    try {
      const session = JSON.parse(saved) as GoogleSession
      if (session.key === key && session.expiry - 3_600_000 > now) return session
    } catch { /* ignore a damaged entry */ }
  }
  const response = await fetch(`${api}/v1/createSession?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mapType: 'satellite', language: 'en-US', region: 'NA' }),
  })
  if (!response.ok) throw new Error(await failure(response))
  const body = await response.json() as { session: string; expiry: string }
  const session = { key, session: body.session, expiry: Number(body.expiry) * 1000 }
  write(sessionStorageKey, JSON.stringify(session))
  return session
}

export function tileTemplate({ key, session }: GoogleSession) {
  return `${api}/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(session)}&key=${encodeURIComponent(key)}`
}

/** Copyright line Google asks us to show for the imagery currently in view. */
export async function attribution({ key, session }: GoogleSession, zoom: number, bounds: Bounds) {
  const query = new URLSearchParams({
    session, key, zoom: String(Math.round(zoom)),
    north: bounds.north.toFixed(5), south: bounds.south.toFixed(5),
    east: bounds.east.toFixed(5), west: bounds.west.toFixed(5),
  })
  const response = await fetch(`${api}/tile/v1/viewport?${query}`)
  if (!response.ok) return ''
  const body = await response.json() as { copyright?: string }
  return body.copyright ?? ''
}
