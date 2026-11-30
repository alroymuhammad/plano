import { createClientStreamResponse } from '@anvia/server'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { chatTurnInput, renameThreadInput, threadIdParam } from './schema'
import {
  deleteThread,
  getThreadWithMessages,
  listThreads,
  renameThread,
  resolveLibraryScope,
  resolveThread,
  streamChatTurn,
  type ChatDeps,
} from './service'

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

export function createChatRouter({ getSession, ...deps }: ChatDeps & { getSession: GetSession }) {
  const { db } = deps

  return new Hono<{ Variables: { analystId: string } }>()
    .use(async (c, next) => {
      const session = await getSession(c.req.raw.headers)

      if (!session) {
        throw new HTTPException(401, { message: 'Unauthorized' })
      }

      c.set('analystId', session.user.id)
      await next()
    })
    .get('/threads', async (c) => c.json({ threads: await listThreads(db, c.var.analystId) }))
    .get('/threads/:id', zValidator('param', threadIdParam), async (c) => {
      const result = await getThreadWithMessages(db, c.var.analystId, c.req.valid('param').id)

      if (!result) {
        throw new HTTPException(404, { message: 'Chat Thread not found' })
      }

      return c.json(result)
    })
    .patch(
      '/threads/:id',
      zValidator('param', threadIdParam),
      zValidator('json', renameThreadInput),
      async (c) => {
        const thread = await renameThread(
          db,
          c.var.analystId,
          c.req.valid('param').id,
          c.req.valid('json').title,
        )

        if (!thread) {
          throw new HTTPException(404, { message: 'Chat Thread not found' })
        }

        return c.json({ thread })
      },
    )
    .delete('/threads/:id', zValidator('param', threadIdParam), async (c) => {
      const { id } = c.req.valid('param')
      const deleted = await deleteThread(db, c.var.analystId, id)

      if (!deleted) {
        throw new HTTPException(404, { message: 'Chat Thread not found' })
      }

      return c.json({ deleted: true, id })
    })
    .post('/messages', zValidator('json', chatTurnInput), async (c) => {
      const input = c.req.valid('json')
      const library = await resolveLibraryScope(db, c.var.analystId, {
        librarySearch: input.tools.librarySearch,
        libraryDocumentIds: input.libraryDocumentIds,
      })

      if (library.status === 'unusable') {
        throw new HTTPException(400, {
          message: 'Library Documents are missing, not ready, or no longer in your Library',
        })
      }

      const thread = await resolveThread(db, c.var.analystId, input)

      if (!thread) {
        throw new HTTPException(404, { message: 'Chat Thread not found' })
      }

      const events = streamChatTurn(deps, {
        analystId: c.var.analystId,
        thread,
        message: input.message,
        tools: input.tools,
        documentContext: input.documentContext,
        libraryScope: library.scope,
        abortSignal: c.req.raw.signal,
      })

      return createClientStreamResponse({ events, format: 'sse' })
    })
}
