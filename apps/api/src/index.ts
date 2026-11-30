import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { zValidator } from '@hono/zod-validator'
import {
  createChatTools,
  deleteLibraryPassages,
  findDocuments,
  ingestLibraryDocument,
  runAgent,
  updateLibraryDocumentTitle,
} from '@plano/agents'
import { createLibraryStore, createMemoryStore } from '@plano/db'
import { createLens } from '@plano/observability'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { auth, db } from './auth'
import { createChatRouter } from './modules/chat/router'
import { createDocumentsRouter } from './modules/documents/router'
import { createFindDocumentsRouter } from './modules/find-documents/router'
import { createLibraryRouter } from './modules/library/router'
import { createIngestionRunner, recoverInterruptedIngestions } from './modules/library/service'

const { observability, pipelineObservability } = createLens()
const getSession = (headers: Headers) => auth.api.getSession({ headers })
const library = createLibraryStore(db)
const libraryStorageDir = fileURLToPath(new URL('../data/library', import.meta.url))
const ocrDataDir = fileURLToPath(new URL('../data/tessdata', import.meta.url))
const ingestionRunner = createIngestionRunner({
  library,
  ingest: (documentId, signal) =>
    ingestLibraryDocument(documentId, {
      library,
      ocrDataDir,
      signal,
      observability: pipelineObservability,
    }),
})

const app = new Hono()

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    if (error.res) {
      return error.getResponse()
    }

    return c.json({ error: error.message || 'Request failed' }, error.status)
  }

  console.error(`[api] ${c.req.method} ${c.req.path}`, error)

  return c.json({ error: 'Internal server error' }, 500)
})

app.get('/', (c) => c.text('ok'))

app.on(['GET', 'POST'], '/auth/*', (c) => auth.handler(c.req.raw))

app.post('/hello', zValidator('json', z.object({ name: z.string().min(1) })), (c) =>
  c.json({ message: `Hello, ${c.req.valid('json').name}!` }),
)

const routes = app
  .route('/documents', createDocumentsRouter({ db, getSession }))
  .route(
    '/find-documents',
    createFindDocumentsRouter({
      getSession,
      runFindDocuments: (prompt, options) =>
        findDocuments(prompt, { ...options, observability: pipelineObservability }),
    }),
  )
  .route(
    '/chat',
    createChatRouter({
      db,
      memoryStore: createMemoryStore(db),
      getSession,
      runChatAgent: ({ tools, ...options }) =>
        runAgent({
          ...options,
          tools: createChatTools({ ...tools, analystId: options.session.userId }),
          observability,
        }),
    }),
  )
  .route(
    '/library',
    createLibraryRouter({
      db,
      getSession,
      storageDir: libraryStorageDir,
      runner: ingestionRunner,
      deletePassages: deleteLibraryPassages,
      updateDocumentTitle: updateLibraryDocumentTitle,
    }),
  )

const interrupted = await recoverInterruptedIngestions(library)

if (interrupted > 0) {
  console.log(`[library] marked ${interrupted} interrupted ingestion(s) failed`)
}

serve({ fetch: app.fetch, port: 3000 }, ({ port }) => {
  console.log(`api listening on http://localhost:${port}`)
})

export type AppType = typeof routes
