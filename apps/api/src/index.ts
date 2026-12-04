import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import {
  createChatTools,
  deleteLibraryPassages,
  findDocuments,
  ingestLibraryDocument,
  runAgent,
  updateLibraryDocumentTitle,
} from '@plano/agents'
import { createMemoryStore } from '@plano/db'
import { createLens } from '@plano/observability'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { auth, createAuthRouter, db, signUpDisabled } from './auth'
import { createFileStoreFromEnv } from './lib/file-store'
import { createChatRouter } from './modules/chat/router'
import { createDocumentsRouter } from './modules/documents/router'
import { createFindDocumentsRouter } from './modules/find-documents/router'
import { createLibraryModule } from './modules/library/router'
import { createHealthRouter, parsePort } from './server-config'

const { observability, pipelineObservability } = createLens()
const getSession = (headers: Headers) => auth.api.getSession({ headers })
const libraryStorageDir = fileURLToPath(new URL('../data/library', import.meta.url))
const fileStore = createFileStoreFromEnv({ storageDir: libraryStorageDir })
const ocrDataDir = fileURLToPath(new URL('../data/tessdata', import.meta.url))
const libraryModule = createLibraryModule({
  db,
  getSession,
  fileStore,
  ingest: (documentId, library, signal) =>
    ingestLibraryDocument(documentId, {
      library,
      fileStore,
      ocrDataDir,
      signal,
      observability: pipelineObservability,
    }),
  deletePassages: deleteLibraryPassages,
  updateDocumentTitle: updateLibraryDocumentTitle,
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

app.route('/', createHealthRouter())

app.route('/auth', createAuthRouter({ auth, disableSignUp: signUpDisabled }))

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
  .route('/library', libraryModule.router)

const interrupted = await libraryModule.recoverInterrupted()

if (interrupted > 0) {
  console.log(`[library] marked ${interrupted} interrupted ingestion(s) failed`)
}

const port = parsePort(process.env.PORT)

serve({ fetch: app.fetch, port }, ({ port: listeningPort }) => {
  console.log(`api listening on http://localhost:${listeningPort}`)
})

export type AppType = typeof routes
