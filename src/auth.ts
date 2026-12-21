import { betterAuth } from 'better-auth'
import type { D1Database } from '@cloudflare/workers-types'

export type AuthEnv = {
  DB: D1Database
  ADMIN_HASH?: string
  BETTER_AUTH_SECRET?: string
  ORIGIN?: string
}

export async function authorize(request: Request, env: AuthEnv) {
  const { DB, ORIGIN, ADMIN_HASH, BETTER_AUTH_SECRET } = env
  const { pathname } = new URL(request.url)
  if (!ORIGIN || !ADMIN_HASH || !BETTER_AUTH_SECRET) return new Response(null, { status: 401 })
  const auth = betterAuth({
    database: DB, baseURL: ORIGIN, secret: BETTER_AUTH_SECRET,
    emailAndPassword: { enabled: true, disableSignUp: true },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 10 },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
  })
  if (pathname.startsWith('/api/auth/')) {
    const login = pathname === '/api/auth/sign-in/email'
    if (!login && pathname !== '/api/auth/sign-out') return new Response(null, { status: 404 })
    if (request.method !== 'POST' || request.headers.get('origin') !== ORIGIN || request.headers.get('x-tutor') !== '1') {
      return new Response(null, { status: 403 })
    }
    if (login) {
      await DB.prepare('UPDATE account SET password=? WHERE id=\'camden\' AND password IS NOT ?')
        .bind(ADMIN_HASH, ADMIN_HASH).run()
    }
    const response = await auth.handler(request)
    // The browser only needs the HTTP-only cookie, never a token in JavaScript.
    return Response.json({ ok: response.ok }, { status: response.status, headers: response.headers })
  }
  const session = await auth.api.getSession({ headers: request.headers })
  if (session?.user.id !== 'camden') return new Response(null, { status: 401 })
}
