import { createDb, schema } from '@plano/db'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import type { MiddlewareHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'

export const db = createDb(process.env.DATABASE_URL!)

export const auth = betterAuth({
  basePath: '/auth',
  trustedOrigins: [process.env.PLATFORM_URL!],
  database: drizzleAdapter(db, { provider: 'pg', schema }),
  emailAndPassword: { enabled: true },
  advanced: { cookiePrefix: 'plano' },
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
