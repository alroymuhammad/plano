import { createDb, schema } from '@plano/db'
import type { Db } from '@plano/db'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { Hono } from 'hono'
import type { MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'

export type CreateAuthOptions = {
  db: Db
  trustedOrigins?: string[]
  disableSignUp?: boolean
}

export function isSignUpDisabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DISABLE_SIGNUP === 'true'
}

export function createAuth({
  db: authDb,
  trustedOrigins = [],
  disableSignUp = false,
}: CreateAuthOptions) {
  return betterAuth({
    basePath: '/auth',
    trustedOrigins,
    database: drizzleAdapter(authDb, { provider: 'pg', schema }),
    emailAndPassword: { enabled: true, disableSignUp },
    advanced: { cookiePrefix: 'plano' },
  })
}

export type AuthInstance = ReturnType<typeof createAuth>

export type AuthRouterDeps = {
  auth: AuthInstance
  disableSignUp: boolean
}

export function createAuthRouter({ auth: authInstance, disableSignUp }: AuthRouterDeps) {
  return new Hono()
    .get('/config', (c) => c.json({ signUpEnabled: !disableSignUp }))
    .on(['GET', 'POST'], '/*', (c) => authInstance.handler(c.req.raw))
}

export const db = createDb(process.env.DATABASE_URL!)
export const signUpDisabled = isSignUpDisabled()

const trustedOrigins = process.env.PLATFORM_URL ? [process.env.PLATFORM_URL] : []

export const auth = createAuth({
  db,
  trustedOrigins,
  disableSignUp: signUpDisabled,
})

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

export function requireSession(
  getSession: GetSession,
): MiddlewareHandler<{ Variables: { analystId: string } }> {
  return async (c, next) => {
    const session = await getSession(c.req.raw.headers)

    if (!session) {
      throw new HTTPException(401, { message: 'Unauthorized' })
    }

    c.set('analystId', session.user.id)
    await next()
  }
}
