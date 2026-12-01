import { and, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { document, documentPage, passage } from './schema'
import type { Db } from './types'

const libraryDocumentColumns = {
  id: document.id,
  title: document.title,
  ingestStatus: document.ingestStatus,
  ingestError: document.ingestError,
  pageCount: document.pageCount,
  createdAt: document.createdAt,
}

export class LibraryTransitionError extends Error {
  documentId: string

  constructor(documentId: string, message: string) {
    super(message)
    this.name = 'LibraryTransitionError'
    this.documentId = documentId
  }
}

export function createLibraryStore(db: Db) {
  return {
    async findDocumentByHash(analystId: string, fileHash: string) {
      const [row] = await db
        .select({
          ...libraryDocumentColumns,
          indexedAt: document.indexedAt,
          storageUri: document.storageUri,
        })
        .from(document)
        .where(and(eq(document.analystId, analystId), eq(document.fileHash, fileHash)))

      return row ?? null
    },

    async findDocument(documentId: string) {
      const [row] = await db
        .select({
          id: document.id,
          analystId: document.analystId,
          title: document.title,
          type: document.type,
          number: document.number,
          year: document.year,
          area: document.area,
          status: document.status,
          storageUri: document.storageUri,
        })
        .from(document)
        .where(eq(document.id, documentId))

      return row ?? null
    },

    async findDocumentForAnalyst(analystId: string, documentId: string) {
      const [row] = await db
        .select({
          ...libraryDocumentColumns,
          storageUri: document.storageUri,
        })
        .from(document)
        .where(and(eq(document.analystId, analystId), eq(document.id, documentId)))

      return row ?? null
    },

    findReadyDocuments(analystId: string, documentIds?: string[]) {
      const ready = and(eq(document.analystId, analystId), eq(document.ingestStatus, 'ready'))

      return db
        .select({
          id: document.id,
          title: document.title,
          type: document.type,
          number: document.number,
          year: document.year,
          area: document.area,
        })
        .from(document)
        .where(documentIds ? and(ready, inArray(document.id, documentIds)) : ready)
        .orderBy(desc(document.createdAt), desc(document.id))
    },

    async renameDocument(analystId: string, documentId: string, title: string) {
      const [row] = await db
        .update(document)
        .set({ title })
        .where(and(eq(document.analystId, analystId), eq(document.id, documentId)))
        .returning(libraryDocumentColumns)

      return row ?? null
    },

    listDocuments(analystId: string) {
      return db
        .select(libraryDocumentColumns)
        .from(document)
        .where(eq(document.analystId, analystId))
        .orderBy(desc(document.createdAt), desc(document.id))
    },

    async findPassageIds(documentId: string) {
      const rows = await db
        .select({ id: passage.id })
        .from(passage)
        .where(eq(passage.documentId, documentId))

      return rows.map((row) => row.id)
    },

    async insertDocument(row: typeof document.$inferInsert) {
      const [inserted] = await db.insert(document).values(row).returning(libraryDocumentColumns)

      return inserted
    },

    async insertDocumentWithinQuota(
      row: typeof document.$inferInsert & { analystId: string; fileHash: string },
      maxDocuments: number,
    ) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${row.analystId}))`)

        const [existing] = await tx
          .select(libraryDocumentColumns)
          .from(document)
          .where(and(eq(document.analystId, row.analystId), eq(document.fileHash, row.fileHash)))

        if (existing) {
          return { status: 'duplicate' as const, document: existing }
        }

        const [total] = await tx
          .select({ value: count() })
          .from(document)
          .where(eq(document.analystId, row.analystId))

        if (total.value >= maxDocuments) {
          return { status: 'full' as const }
        }

        const [inserted] = await tx.insert(document).values(row).returning(libraryDocumentColumns)

        return { status: 'inserted' as const, document: inserted }
      })
    },

    async saveDocument(input: {
      document: typeof document.$inferInsert
      pages: (typeof documentPage.$inferInsert)[]
      passages: (typeof passage.$inferInsert)[]
    }) {
      await db.transaction(async (tx) => {
        await tx.insert(document).values(input.document)
        await tx.insert(documentPage).values(input.pages)

        if (input.passages.length > 0) await tx.insert(passage).values(input.passages)
      })
    },

    async replaceDocumentContent(input: {
      documentId: string
      pages: (typeof documentPage.$inferInsert)[]
      passages: (typeof passage.$inferInsert)[]
    }) {
      await db.transaction(async (tx) => {
        const [ingesting] = await tx
          .update(document)
          .set({ pageCount: input.pages.length })
          .where(and(eq(document.id, input.documentId), eq(document.ingestStatus, 'ingesting')))
          .returning({ id: document.id })

        if (!ingesting) {
          throw new LibraryTransitionError(
            input.documentId,
            `Can't replace content of ${input.documentId}: it isn't ingesting`,
          )
        }

        await tx.delete(passage).where(eq(passage.documentId, input.documentId))
        await tx.delete(documentPage).where(eq(documentPage.documentId, input.documentId))

        if (input.pages.length > 0) await tx.insert(documentPage).values(input.pages)

        if (input.passages.length > 0) await tx.insert(passage).values(input.passages)
      })
    },

    async markIndexed(documentId: string) {
      const rows = await db
        .update(document)
        .set({ indexedAt: new Date(), ingestStatus: 'ready', ingestError: null })
        .where(and(eq(document.id, documentId), eq(document.ingestStatus, 'ingesting')))
        .returning({ id: document.id })

      if (rows.length === 0) {
        throw new LibraryTransitionError(
          documentId,
          `Can't mark ${documentId} ready: it isn't ingesting`,
        )
      }
    },

    async claimFailedForIngest(documentId: string) {
      const [row] = await db
        .update(document)
        .set({ ingestStatus: 'ingesting', ingestError: null, indexedAt: null })
        .where(and(eq(document.id, documentId), eq(document.ingestStatus, 'failed')))
        .returning(libraryDocumentColumns)

      return row ?? null
    },

    async markFailed(documentId: string, ingestError: string) {
      const rows = await db
        .update(document)
        .set({ ingestStatus: 'failed', ingestError })
        .where(and(eq(document.id, documentId), eq(document.ingestStatus, 'ingesting')))
        .returning({ id: document.id })

      return rows.length > 0
    },

    async markDeleteFailed(documentId: string, ingestError: string) {
      const rows = await db
        .update(document)
        .set({ ingestStatus: 'delete_failed', ingestError })
        .where(
          and(eq(document.id, documentId), inArray(document.ingestStatus, ['ingesting', 'failed'])),
        )
        .returning({ id: document.id })

      return rows.length > 0
    },

    async failInterruptedIngestions(ingestError: string) {
      const rows = await db
        .update(document)
        .set({ ingestStatus: 'failed', ingestError })
        .where(eq(document.ingestStatus, 'ingesting'))
        .returning({ id: document.id })

      return rows.length
    },

    async deleteDocument(documentId: string) {
      await db.delete(document).where(eq(document.id, documentId))
    },
  }
}

export type LibraryStore = ReturnType<typeof createLibraryStore>
