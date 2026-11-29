import { serve } from '@hono/node-server'
import { zValidator } from '@hono/zod-validator'
import { findDocuments } from '@plano/agents'
import { createLens } from '@plano/observability'
import { Hono } from 'hono'
import { z } from 'zod'
import { auth, db } from './auth'
import { createDocumentsRouter } from './modules/documents/router'
import { createFindDocumentsRouter } from './modules/find-documents/router'

const { pipelineObservability } = createLens()
const getSession = (headers: Headers) => auth.api.getSession({ headers })

const app = new Hono()

app.get('/', (c) => c.text('ok'))

app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))

app.post('/hello', zValidator('json', z.object({ name: z.string().min(1) })), (c) =>
  c.json({ message: `Hello, ${c.req.valid('json').name}!` }),
)

const routes = app.route('/documents', createDocumentsRouter({ db, getSession })).route(
  '/find-documents',
  createFindDocumentsRouter({
    getSession,
    runFindDocuments: (prompt, options) =>
      findDocuments(prompt, { ...options, observability: pipelineObservability }),
  }),
)

serve({ fetch: app.fetch, port: 3000 }, ({ port }) => {
  console.log(`api listening on http://localhost:${port}`)
})

export type AppType = typeof routes
