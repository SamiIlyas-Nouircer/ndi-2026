import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequest } from './pagesProxy'

afterEach(() => vi.unstubAllGlobals())

const run = (url: string, backend?: string, init?: RequestInit) => {
  const upstream = vi.fn(async (_req: Request) => new Response('backend'))
  vi.stubGlobal('fetch', upstream)
  const next = vi.fn(async () => new Response('static'))
  const res = onRequest({ request: new Request(url, init), env: { BACKEND: backend }, next })
  return { res, upstream, next }
}

describe('Pages proxy', () => {
  it('forwards /api and /mcp to the backend with path, query, method and headers', async () => {
    const { res, upstream, next } = run('https://app.pages.dev/api/alerts?active_only=true', 'https://x.hf.space/', {
      headers: { Authorization: 'Bearer k' },
    })
    expect(await (await res).text()).toBe('backend')
    const sent = upstream.mock.calls[0][0]
    expect(sent.url).toBe('https://x.hf.space/api/alerts?active_only=true')
    expect(sent.method).toBe('GET')
    expect(sent.headers.get('Authorization')).toBe('Bearer k')
    expect(next).not.toHaveBeenCalled()

    const mcp = run('https://app.pages.dev/mcp', 'https://x.hf.space')
    await mcp.res
    expect(mcp.upstream.mock.calls[0][0].url).toBe('https://x.hf.space/mcp')
  })

  it('serves everything else from Pages, including look-alike paths', async () => {
    for (const path of ['/', '/assets/app.js', '/apix', '/mcpanel']) {
      const { res, upstream } = run(`https://app.pages.dev${path}`, 'https://x.hf.space')
      expect(await (await res).text()).toBe('static')
      expect(upstream).not.toHaveBeenCalled()
    }
  })

  it('answers 502 when BACKEND is missing', async () => {
    const { res, upstream } = run('https://app.pages.dev/api/cockpit')
    expect((await res).status).toBe(502)
    expect(upstream).not.toHaveBeenCalled()
  })
})
