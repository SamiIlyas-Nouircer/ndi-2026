// The sun by day, the moon by night: how far along its course (0 when it rises, 1 when it
// sets) and how high it has climbed (0 on the horizon, 1 at its highest).

export type Course = { body: 'soleil' | 'lune'; along: number; climb: number }

export function course(hour: number): Course {
  const h = ((hour % 24) + 24) % 24
  const day = h >= 6 && h < 19
  const along = day ? (h - 6) / 13 : ((h + 5) % 24) / 11
  return { body: day ? 'soleil' : 'lune', along, climb: Math.sin(Math.PI * along) }
}

const RAD = Math.PI / 180

// A direction in the model from a bearing around the vertical axis and an elevation, in radians.
export function direction(bearing: number, elevation: number): [number, number, number] {
  return [Math.cos(bearing) * Math.cos(elevation), Math.sin(elevation), Math.sin(bearing) * Math.cos(elevation)]
}

// The disc stays low in the frame so it can be grabbed; the light it casts climbs much higher,
// as a real sun does, so the dunes are modelled by it all day long.
export const discElevation = (climb: number) => (-1.4 + 10.4 * climb) * RAD
export const lightElevation = (climb: number) => (7 + 30 * climb) * RAD

export function hexToRgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number]
}
