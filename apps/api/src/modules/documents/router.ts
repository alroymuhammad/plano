import { zValidator } from '@hono/zod-validator'
import type { Db } from '@plano/db'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { createDocumentInput, documentIdParam, updateDocumentInput } from './schema'
import {
  createDocument,
  deleteDocument,
  getDocument,
  listDocuments,
  updateDocument,
} from './service'

export type GetSession = (headers: Headers) => Promise<{ user: { id: string } } | null>

export function createDocumentsRouter({ db, getSession }: { db: Db; getSession: GetSession }) {
  return new Hono<{ Variables: { analystId: string } }>()
    .use(async (c, next) => {
      const session = await getSession(c.req.raw.headers)

      if (!session) {
        throw new HTTPException(401, { message: 'Unauthorized' })
      }

      c.set('analystId', session.user.id)
      await next()
    })
    .get('/', async (c) => c.json({ documents: await listDocuments(db, c.var.analystId) }))
    .post('/', zValidator('json', createDocumentInput), async (c) => {
      const document = await createDocument(db, c.var.analystId, c.req.valid('json'))

      return c.json({ document }, 201)
    })
    .get('/:id', zValidator('param', documentIdParam), async (c) => {
      const document = await getDocument(db, c.var.analystId, c.req.valid('param').id)

      if (!document) {
        throw new HTTPException(404, { message: 'Document not found' })
      }

      return c.json({ document })
    })
    .patch(
      '/:id',
      zValidator('param', documentIdParam),
      zValidator('json', updateDocumentInput),
      async (c) => {
        const document = await updateDocument(
          db,
          c.var.analystId,
          c.req.valid('param').id,
          c.req.valid('json'),
        )

        if (!document) {
          throw new HTTPException(404, { message: 'Document not found' })
        }

        return c.json({ document })
      },
    )
    .delete('/:id', zValidator('param', documentIdParam), async (c) => {
      const { id } = c.req.valid('param')
      const deleted = await deleteDocument(db, c.var.analystId, id)

      if (!deleted) {
        throw new HTTPException(404, { message: 'Document not found' })
      }

      return c.json({ deleted: true, id })
    })
}
