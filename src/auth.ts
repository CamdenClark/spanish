import { betterAuth } from 'better-auth'
import { hashPassword } from 'better-auth/crypto'
import type { D1Database } from '@cloudflare/workers-types'

export type Learner = 'camden' | 'aaron'

export type AuthEnv = {
  DB: D1Database
  ADMIN_HASH?: string
  BETTER_AUTH_SECRET?: string
  ORIGIN?: string
}

export async function authorize(request: Request, env: AuthEnv): Promise<Learner | Response> {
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
    if (!login && pathname !== '/api/auth/sign-out' && pathname !== '/api/auth/generate-password') return new Response(null, { status: 404 })
    if (request.method !== 'POST' || request.headers.get('origin') !== ORIGIN || request.headers.get('x-tutor') !== '1') {
      return new Response(null, { status: 403 })
    }
    if (pathname === '/api/auth/generate-password') {
      const session = await auth.api.getSession({ headers: request.headers })
      if (session?.user.id !== 'camden') return new Response(null, { status: 403 })
      const password = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
        .replaceAll('+', '-').replaceAll('/', '_')
      // Only the request that creates Aaron's credential can return the password.
      const result = await DB.prepare(`INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt)
        SELECT 'aaron','aaron','credential','aaron',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
        WHERE NOT EXISTS (SELECT 1 FROM account WHERE userId='aaron')`)
        .bind(await hashPassword(password)).run()
      if (!result.meta.changes) return new Response(null, { status: 409 })
      return Response.json({ password }, { headers: { 'Cache-Control': 'no-store' } })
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
  const learner = session?.user.id
  if (learner === 'camden' || learner === 'aaron') return learner
  return new Response(null, { status: 401 })
}
