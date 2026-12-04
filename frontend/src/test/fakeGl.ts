import { vi } from 'vitest'

// A stand-in graphics context for the tests: it accepts every WebGL call and remembers the
// draws, so the 3D stage runs for real (camera, uniforms, frame loop) without a graphics card.
export function fakeGl(canvas: HTMLCanvasElement, renderer = 'ANGLE (a graphics card)') {
  const draws: string[] = []
  const answers: Record<string, unknown> = {
    canvas,
    getParameter: (name: string) => (name === 'RENDERER' ? renderer : 8),
    getExtension: () => null,
    getShaderParameter: () => true,
    getProgramParameter: (_program: unknown, name: string) => (name.startsWith('ACTIVE_') ? 0 : true),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    drawElements: () => draws.push('elements'),
    drawArrays: () => draws.push('arrays'),
  }
  const gl = new Proxy(answers, {
    get(target, key) {
      if (key in target) return target[key as string]
      if (typeof key === 'string' && /^[A-Z][A-Z0-9_]*$/.test(key)) return key // constants stand for themselves
      return () => ({})
    },
    set(target, key, value) {
      target[key as string] = value
      return true
    },
  })
  return { gl, draws }
}

// Give the page a browser that can draw in 3D, and hand back the means to run its frames.
export function with3d(renderer?: string) {
  const queue = new Map<number, FrameRequestCallback>()
  const draws: string[] = []
  const sights: ((entries: { isIntersecting: boolean }[]) => void)[] = []
  const resizes: (() => void)[] = []
  let ticket = 0
  let clock = 0
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    queue.set(++ticket, run)
    return ticket
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => queue.delete(id))
  vi.stubGlobal('ResizeObserver', class {
    constructor(run: () => void) {
      resizes.push(run)
    }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(run: (entries: { isIntersecting: boolean }[]) => void) {
      sights.push(run)
    }
    observe() {}
    disconnect() {}
  })
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind !== 'webgl2') return null
    const fake = fakeGl(this, renderer)
    fake.gl.drawElements = () => draws.push('elements')
    fake.gl.drawArrays = () => draws.push('arrays')
    return fake.gl as unknown as RenderingContext
  } as typeof HTMLCanvasElement.prototype.getContext)
  // Run every animation frame that is waiting, a given number of milliseconds later.
  const frame = (ms = 16) => {
    clock += ms
    const runs = [...queue.values()]
    queue.clear()
    runs.forEach((run) => run(clock))
  }
  return {
    draws,
    context,
    frame,
    // Let the page finish reacting to its last render (its effects wait for a frame).
    async settle() {
      frame(0)
      await new Promise((done) => setTimeout(done, 0))
      await new Promise((done) => setTimeout(done, 0))
    },
    scrollAway: (away: boolean) => sights.forEach((run) => run([{ isIntersecting: !away }])),
    resize: () => resizes.forEach((run) => run()),
  }
}
