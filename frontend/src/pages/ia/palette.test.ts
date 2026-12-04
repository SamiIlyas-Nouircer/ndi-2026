import { describe, expect, it } from 'vitest'
import { luminance, palette } from './palette'

const hours = Array.from({ length: 241 }, (_, i) => i / 10)

describe('palette of the day', () => {
  it('paints noon bright and midnight dark', () => {
    const noon = palette(13)
    expect([noon.sky, noon.ground, noon.night]).toEqual(['clair', 'clair', 0])
    expect(noon.vars['--sky-top']).toBe('#4a9ade')
    const midnight = palette(0)
    expect([midnight.sky, midnight.ground, midnight.night]).toEqual(['sombre', 'sombre', 1])
    expect(midnight.vars['--trail-ink']).toBe('#f4eadb')
  })

  it('blends between two painted moments', () => {
    expect(palette(11).vars['--sky-top']).toBe('#4d9ddf')
    expect(palette(5.1).night).toBeCloseTo(0.775, 2)
  })

  it('wraps around midnight', () => {
    expect(palette(24)).toEqual(palette(0))
    expect(palette(-1)).toEqual(palette(23))
    expect(palette(37)).toEqual(palette(13))
  })

  it('only produces colours, at every hour', () => {
    for (const h of hours) {
      for (const [name, value] of Object.entries(palette(h).vars)) {
        if (name !== '--night') expect(value, `${name} at ${h}`).toMatch(/^#[0-9a-f]{6}$/)
      }
    }
  })

  it('keeps the sand readable under the trail at every hour', () => {
    for (const h of hours) {
      const p = palette(h)
      const sand = luminance(p.vars['--sand'])
      const ink = luminance(p.vars['--trail-muted'])
      const contrast = (Math.max(sand, ink) + 0.05) / (Math.min(sand, ink) + 0.05)
      expect(contrast, `hour ${h}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('gives the title enough contrast on the sky at every hour', () => {
    for (const h of hours) {
      const p = palette(h)
      const ink = luminance(p.sky === 'clair' ? '#2b1a10' : '#fbf1e2')
      const sky = luminance(p.vars['--sky-top'])
      const contrast = (Math.max(sky, ink) + 0.05) / (Math.min(sky, ink) + 0.05)
      expect(contrast, `hour ${h}`).toBeGreaterThanOrEqual(3)
    }
  })
})
