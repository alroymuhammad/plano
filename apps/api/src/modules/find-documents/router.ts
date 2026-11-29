import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { streamSSE } from 'hono/streaming'
import { findDocumentsInput, type FindDocumentsEvent } from './schema'
import { FindDocumentsFailedError, findDocuments, type RunFindDocuments } from './service'

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

export function createFindDocumentsRouter({
  getSession,
  runFindDocuments,
}: {
  getSession: GetSession
  runFindDocuments: RunFindDocuments
}) {
  return new Hono()
    .use(async (c, next) => {
      const session = await getSession(c.req.raw.headers)

      if (!session) {
        throw new HTTPException(401, { message: 'Unauthorized' })
      }

      await next()
    })
    .post('/', zValidator('json', findDocumentsInput), (c) => {
      const { prompt } = c.req.valid('json')

      return streamSSE(c, async (stream) => {
        const aborted = new AbortController()
        stream.onAbort(() => aborted.abort())
        const signal = AbortSignal.any([c.req.raw.signal, aborted.signal])

        let writes = Promise.resolve()

        function send({ event, data }: FindDocumentsEvent) {
          const write = writes.then(() => stream.writeSSE({ event, data: JSON.stringify(data) }))
          writes = write.catch(() => {})

          return write
        }

        try {
          const result = await findDocuments(runFindDocuments, prompt, {
            signal,
            onStage: (stage) => {
              if (!signal.aborted) {
                send({ event: 'stage', data: { stage } }).catch(() => {})
              }
            },
          })

          if (signal.aborted) {
            return
          }

          await send({ event: 'result', data: { result } })
        } catch (error) {
          if (signal.aborted) {
            return
          }

          console.error('find-documents failed', error)

          const message =
            error instanceof FindDocumentsFailedError
              ? error.message
              : 'Something went wrong. Try again.'

          await send({ event: 'error', data: { message } })
        }
      })
    })
}
