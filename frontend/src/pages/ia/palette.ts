// The colours of the Namib through the day. Eight moments are painted by hand (blue hour,
// sunrise, blue-sky morning, white-hot noon, golden hour, sunset, dusk, night); every other
// instant is a blend of its two neighbours, so the sky never jumps.

type Moment = {
  h: number
  top: string // zenith
  mid: string
  low: string // glow on the horizon
  sun: string
  far: string // distant dunes, washed by the air
  lit: string // dune face in the light
  shade: string // dune face in shadow
  sand: string // foreground
  pan: string // the white clay of Deadvlei
  leaf: string
  night: number // 0 by day, 1 at night: stars, Milky Way
}

const NIGHT: Omit<Moment, 'h'> = {
  top: '#070a1f', mid: '#141a3d', low: '#2b2550', sun: '#f4ecd2', far: '#2a2547', lit: '#4a3550',
  shade: '#241c36', sand: '#2b2433', pan: '#55506b', leaf: '#22382a', night: 1,
}

const MOMENTS: Moment[] = [
  { h: 0, ...NIGHT },
  { h: 4.6, ...NIGHT },
  { h: 5.6, top: '#1b2259', mid: '#5a4a86', low: '#e08a6d', sun: '#ffd9a0', far: '#5d4a78', lit: '#8a5560', shade: '#3d2a4a', sand: '#3a2d3d', pan: '#8c7d92', leaf: '#2c4631', night: 0.55 },
  { h: 6.6, top: '#6f9ad6', mid: '#f0b9a4', low: '#ffcf8a', sun: '#ffb347', far: '#d9a08c', lit: '#f09a5c', shade: '#8c4a50', sand: '#e9c49a', pan: '#f1e2cf', leaf: '#4f7446', night: 0 },
  { h: 9, top: '#4f9fe0', mid: '#9bcdf0', low: '#f7e3c8', sun: '#ffd27a', far: '#e7b98f', lit: '#f2a25c', shade: '#b25f3c', sand: '#f1cf9f', pan: '#f6ead8', leaf: '#5a8246', night: 0 },
  { h: 13, top: '#4a9ade', mid: '#a3d2f2', low: '#fbeed9', sun: '#ffe9a8', far: '#ecc59c', lit: '#f4a85f', shade: '#bf6a3f', sand: '#f4d6a8', pan: '#f8eedd', leaf: '#5d8648', night: 0 },
  { h: 16.6, top: '#5c93cf', mid: '#f0c39a', low: '#ffb96a', sun: '#ff9f3d', far: '#e3a377', lit: '#f08a3c', shade: '#8f3f2e', sand: '#edbd86', pan: '#f3dcc0', leaf: '#4f7540', night: 0 },
  { h: 18.3, top: '#3d3a85', mid: '#c75f73', low: '#ff914d', sun: '#ff6a3a', far: '#b7616a', lit: '#d4603c', shade: '#5a2740', sand: '#d59a72', pan: '#d9ab96', leaf: '#35522f', night: 0.15 },
  { h: 19.4, top: '#14173f', mid: '#40336e', low: '#a04f6c', sun: '#f4ecd2', far: '#4b3a66', lit: '#6b4258', shade: '#2e2140', sand: '#352a3a', pan: '#7a6c85', leaf: '#263d2c', night: 0.75 },
  { h: 20.6, ...NIGHT },
  { h: 24, ...NIGHT },
]

type RGB = [number, number, number]

const rgb = (hex: string): RGB => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as RGB
const hex = (c: RGB) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as RGB

// WCAG relative luminance, 0 (black) to 1 (white).
export function luminance(colour: string): number {
  const [r, g, b] = rgb(colour).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// The small text of the trail (4.5:1): its dark ink needs sand brighter than LIGHT_MIN, its light
// ink sand darker than DARK_MAX. The title (large text, 3:1) switches ink at TITLE_SWITCH.
const LIGHT_MIN = 0.38
const DARK_MAX = 0.095
const TITLE_SWITCH = 0.19

export type Palette = {
  vars: Record<string, string>
  sky: 'clair' | 'sombre' // which text colour the sky can carry
  ground: 'clair' | 'sombre'
  night: number
}

export function palette(hour: number): Palette {
  const h = ((hour % 24) + 24) % 24
  const next = MOMENTS.findIndex((m) => m.h > h)
  const a = MOMENTS[next - 1]
  const b = MOMENTS[next]
  const t = (h - a.h) / (b.h - a.h)
  const blend = (key: 'top' | 'mid' | 'low' | 'sun' | 'far' | 'lit' | 'shade' | 'sand' | 'pan' | 'leaf') =>
    mix(rgb(a[key]), rgb(b[key]), t)

  // The foreground sand carries small text: it never rests in the murky middle where neither
  // dark nor light ink is readable. It switches from one painted moment to the next instead.
  let sand = hex(blend('sand'))
  const l = luminance(sand)
  if (l < LIGHT_MIN && l > DARK_MAX) sand = t < 0.5 ? a.sand : b.sand
  const ground = luminance(sand) >= LIGHT_MIN ? 'clair' : 'sombre'

  const top = blend('top')
  const mid = blend('mid')
  const sky = luminance(hex(top)) >= TITLE_SWITCH ? 'clair' : 'sombre'
  const lit = blend('lit')
  const shade = blend('shade')
  const leaf = blend('leaf')
  const night = a.night + (b.night - a.night) * t
  const black: RGB = [12, 8, 16]

  return {
    sky,
    ground,
    night,
    vars: {
      '--sky-top': hex(top),
      '--sky-mid': hex(mid),
      '--sky-low': hex(blend('low')),
      '--sun': hex(blend('sun')),
      '--far': hex(blend('far')),
      '--lit': hex(lit),
      '--shade': hex(shade),
      '--lit-2': hex(mix(lit, shade, 0.22)),
      '--shade-2': hex(mix(shade, black, 0.22)),
      '--sand': sand,
      '--pan': hex(blend('pan')),
      '--leaf': hex(leaf),
      '--leaf-light': hex(mix(leaf, blend('sun'), 0.3)),
      '--silhouette': hex(mix(shade, black, 0.6)),
      '--streak': hex(mix(rgb(sand), [255, 255, 255], 0.55)),
      '--night': night.toFixed(3),
      // The ink of the mission cockpit on light sand, its paper on dark sand.
      '--trail-ink': ground === 'clair' ? '#183329' : '#faf8f1',
      '--trail-muted': ground === 'clair' ? '#1f3d31' : '#d9e2d6',
    },
  }
}
