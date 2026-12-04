// Cloudflare Pages middleware (re-exported by functions/_middleware.ts): the front is
// served by Pages, /api and /mcp are forwarded to the FastAPI container (Render),
// so the app keeps calling same-origin relative URLs, exactly as in dev.

type Context = {
  request: Request
  env: { BACKEND?: string }
  next: () => Promise<Response>
}

const PROXIED = /^\/(api|mcp)(\/|$)/

export function onRequest({ request, env, next }: Context): Promise<Response> {
  const url = new URL(request.url)
  if (!PROXIED.test(url.pathname)) return next()
  if (!env.BACKEND) return Promise.resolve(new Response('BACKEND is not set in the Pages project', { status: 502 }))
  return fetch(new Request(new URL(url.pathname + url.search, env.BACKEND), request))
}
