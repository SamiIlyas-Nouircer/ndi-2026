import { describe, expect, it } from 'vitest'
import { inOut, lerpQuad, type Quad, quadToMatrix3d, rectQuad, scaleQuad, segment } from './quad'

// Applies a CSS matrix3d (column-major) to a point, with the perspective divide.
function project(css: string, x: number, y: number) {
  const m = css.slice(9, -1).split(',').map(Number)
  const w = m[3] * x + m[7] * y + m[15]
  return { x: (m[0] * x + m[4] * y + m[12]) / w, y: (m[1] * x + m[5] * y + m[13]) / w }
}

describe('quad', () => {
  it('clamps segments and eases in and out', () => {
    expect([segment(-1, 0, 1), segment(0.25, 0, 0.5), segment(2, 0, 1)]).toEqual([0, 0.5, 1])
    expect([inOut(0), inOut(0.25), inOut(0.5), inOut(0.75), inOut(1)]).toEqual([0, 0.125, 0.5, 0.875, 1])
  })

  it('builds, scales and blends rectangles', () => {
    const r = rectQuad(10, 20, 4, 8)
    expect(r).toEqual([
      { x: 8, y: 16 },
      { x: 12, y: 16 },
      { x: 12, y: 24 },
      { x: 8, y: 24 },
    ])
    expect(scaleQuad(r, { x: 10, y: 20 }, 2)[0]).toEqual({ x: 6, y: 12 })
    expect(lerpQuad(r, rectQuad(20, 20, 4, 8), 0.5)[0]).toEqual({ x: 13, y: 16 })
  })

  it('maps the corners of a flat element onto any four corners', () => {
    const q: Quad = [
      { x: 10, y: 5 },
      { x: 90, y: 12 },
      { x: 80, y: 140 },
      { x: 15, y: 120 },
    ]
    const css = quadToMatrix3d(652, 1024, q)
    expect(css.startsWith('matrix3d(')).toBe(true)
    const corners = [project(css, 0, 0), project(css, 652, 0), project(css, 652, 1024), project(css, 0, 1024)]
    corners.forEach((c, i) => {
      expect(c.x).toBeCloseTo(q[i].x, 3)
      expect(c.y).toBeCloseTo(q[i].y, 3)
    })
  })
})
