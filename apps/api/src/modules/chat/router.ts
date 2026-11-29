import { createClientStreamResponse } from '@anvia/server'
import { zValidator } from '@hono/zod-validator'
import type { Db } from '@plano/db'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { chatTurnInput } from './schema'
import { resolveThread, streamChatTurn, type MemoryStore, type RunChatAgent } from './service'

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

export function createChatRouter({
  db,
  memoryStore,
  getSession,
  runChatAgent,
}: {
  db: Db
  memoryStore: MemoryStore
  getSession: GetSession
  runChatAgent: RunChatAgent
}) {
  return new Hono<{ Variables: { analystId: string } }>()
    .use(async (c, next) => {
      const session = await getSession(c.req.raw.headers)

      if (!session) {
        throw new HTTPException(401, { message: 'Unauthorized' })
      }

      c.set('analystId', session.user.id)
      await next()
    })
    .post('/messages', zValidator('json', chatTurnInput), async (c) => {
      const input = c.req.valid('json')
      const thread = await resolveThread(db, c.var.analystId, input)

      if (!thread) {
        throw new HTTPException(404, { message: 'Chat Thread not found' })
      }

      const events = streamChatTurn({
        db,
        memoryStore,
        runChatAgent,
        analystId: c.var.analystId,
        thread,
        message: input.message,
        abortSignal: c.req.raw.signal,
      })

      return createClientStreamResponse({ events, format: 'sse' })
    })
}
