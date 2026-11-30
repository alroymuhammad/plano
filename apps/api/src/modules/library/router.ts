import { zValidator } from '@hono/zod-validator'
import { createLibraryStore, type Db } from '@plano/db'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { HTTPException } from 'hono/http-exception'
import {
  libraryDocumentIdParam,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
  renameLibraryDocumentInput,
  uploadInput,
} from './schema'
import {
  deleteLibraryDocument,
  listLibrary,
  renameLibraryDocument,
  retryLibraryDocument,
  uploadToLibrary,
  type DeleteLibraryPassages,
  type IngestionRunner,
  type UpdateLibraryDocumentTitle,
} from './service'

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

const MULTIPART_OVERHEAD_BYTES = 1024 * 1024

export function createLibraryRouter({
  db,
  getSession,
  storageDir,
  runner,
  deletePassages,
  updateDocumentTitle,
}: {
  db: Db
  getSession: GetSession
  storageDir: string
  runner: IngestionRunner
  deletePassages: DeleteLibraryPassages
  updateDocumentTitle: UpdateLibraryDocumentTitle
}) {
  const library = createLibraryStore(db)
  const deps = { library, storageDir, runner, deletePassages, updateDocumentTitle }

  return new Hono<{ Variables: { analystId: string } }>()
    .use(async (c, next) => {
      const session = await getSession(c.req.raw.headers)

      if (!session) {
        throw new HTTPException(401, { message: 'Unauthorized' })
      }

      c.set('analystId', session.user.id)
      await next()
    })
    .get('/', async (c) => c.json({ documents: await listLibrary(library, c.var.analystId) }))
    .post(
      '/upload',
      bodyLimit({
        maxSize: MAX_UPLOAD_FILES * MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES,
        onError: () => {
          throw new HTTPException(413, { message: 'Upload is too large' })
        },
      }),
      zValidator('form', uploadInput, (result) => {
        if (!result.success) {
          const message = result.error.issues[0]?.message ?? 'Invalid upload'

          throw new HTTPException(400, { message })
        }
      }),
      async (c) => {
        const { files } = c.req.valid('form')
        const results = await uploadToLibrary(deps, c.var.analystId, files)

        return c.json({ results }, 202)
      },
    )
    .patch(
      '/:id',
      zValidator('param', libraryDocumentIdParam),
      zValidator('json', renameLibraryDocumentInput, (result) => {
        if (!result.success) {
          const message = result.error.issues[0]?.message ?? 'Invalid title'

          throw new HTTPException(400, { message })
        }
      }),
      async (c) => {
        const { id } = c.req.valid('param')
        const { title } = c.req.valid('json')
        const result = await renameLibraryDocument(deps, c.var.analystId, id, title)

        if (result.status === 'not_found') {
          throw new HTTPException(404, { message: 'Library Document not found' })
        }

        if (result.status === 'vector_update_failed') {
          throw new HTTPException(503, { message: 'Couldn’t rename right now — try again' })
        }

        return c.json({ document: result.document })
      },
    )
    .post('/:id/retry', zValidator('param', libraryDocumentIdParam), async (c) => {
      const { id } = c.req.valid('param')
      const result = await retryLibraryDocument(deps, c.var.analystId, id)

      if (result.status === 'not_found') {
        throw new HTTPException(404, { message: 'Library Document not found' })
      }

      if (result.status === 'conflict') {
        throw new HTTPException(409, { message: 'Only failed documents can be retried' })
      }

      if (result.status === 'missing_file') {
        throw new HTTPException(409, { message: 'The PDF file is missing — upload it again' })
      }

      return c.json({ document: result.document }, 202)
    })
    .delete('/:id', zValidator('param', libraryDocumentIdParam), async (c) => {
      const { id } = c.req.valid('param')
      const result = await deleteLibraryDocument(deps, c.var.analystId, id)

      if (result.status === 'not_found') {
        throw new HTTPException(404, { message: 'Library Document not found' })
      }

      if (result.status === 'vector_delete_failed') {
        throw new HTTPException(503, { message: 'Couldn’t delete right now — try again' })
      }

      return c.json({ deleted: true, id })
    })
}
