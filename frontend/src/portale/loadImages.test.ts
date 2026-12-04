import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadImages } from './loadImages'

const bytes = (n: number) => new Uint8Array(n)
function streamed(chunks: number[], headers: Record<string, string> = {}, status = 200) {
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      chunks.forEach((n) => c.enqueue(bytes(n)))
      c.close()
    },
  })
  return new Response(body, { status, headers })
}

describe('loadImages', () => {
  beforeEach(() => {
    let n = 0
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => `blob:${++n}`, revokeObjectURL: vi.fn() }))
    Object.defineProperty(HTMLImageElement.prototype, 'decode', { value: () => Promise.resolve(), configurable: true })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('reports byte progress against Content-Length and returns decoded object URLs', async () => {
    const files: Record<string, Response> = {
      '/a.webp': streamed([30, 30], { 'Content-Length': '60', 'Content-Type': 'image/webp' }),
      '/b.webp': streamed([40], { 'Content-Length': '40' }),
    }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => files[url]))
    const seen: number[] = []
    const urls = await loadImages(['/a.webp', '/b.webp'], (f) => seen.push(f))
    expect(new Set(urls)).toEqual(new Set(['blob:1', 'blob:2']))
    expect(seen.at(-1)).toBe(1)
    expect(seen.every((f, i) => i === 0 || f >= seen[i - 1])).toBe(true)
  })

  it('counts finished files when a size is missing, and survives a failure', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url === '/ok' ? streamed([10]) : streamed([], {}, 404))),
    )
    const seen: number[] = []
    const urls = await loadImages(['/ok', '/missing'], (f) => seen.push(f))
    expect(urls[0]).toMatch(/^blob:/)
    expect(urls[1]).toBeNull()
    expect(seen).toContain(0.5)
    expect(seen.at(-1)).toBe(1)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when aborted', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ctrl = new AbortController()
    ctrl.abort()
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('aborted', 'AbortError'))))
    expect(await loadImages(['/a'], () => {}, ctrl.signal)).toEqual([null])
    expect(error).not.toHaveBeenCalled()
  })
})
