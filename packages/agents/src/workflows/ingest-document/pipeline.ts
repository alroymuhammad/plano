import { createHash, randomUUID } from 'node:crypto'
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { embedDocuments } from '@anvia/core/embeddings'
import { Pipeline } from '@anvia/core/pipeline'
import { z } from 'zod'
import {
  IngestDocumentInputSchema,
  type EnrichedPassage,
  type IngestDocumentOptions,
  type IngestDocumentResult,
  type IngestLibraryDocumentOptions,
  type IngestLibraryDocumentResult,
  type PassageMetadata,
  type PassageTopic,
} from '../../types'
import { getEmbeddingModel } from '../../utils/embedding'
import { formatPassageEmbeddingText } from '../../utils/passage-enrichment'
import {
  deleteLibraryPassages,
  ensurePassageStore,
  updateLibraryDocumentTitle,
} from '../../utils/qdrant'
import { chunkPages } from './chunk'
import { PASSAGE_INDEX_CONCURRENCY } from './constants'
import { enrichPassages } from './enrich'
import { extractPages } from './extract'

type PassageQdrantMetadata = PassageMetadata & {
  topics: PassageTopic[]
  tags: string[]
}

type CoreIngestMode = 'new' | 'existing'

const CoreIngestInputSchema = z.object({
  documentId: z.string().min(1),
  analystId: z.string().min(1),
  title: z.string(),
  type: z.string(),
  number: z.string().nullable(),
  year: z.number().int().nullable(),
  area: z.string(),
  status: z.enum(['active', 'superseded', 'revoked']),
  storageUri: z.string().min(1),
  fileHash: z.string().optional(),
})

const passageId = (documentId: string, index: number) => `${documentId}:${index}`

function throwIfAborted(abortSignal: AbortSignal | undefined) {
  if (abortSignal?.aborted) {
    throw abortSignal.reason ?? new DOMException('Ingestion aborted', 'AbortError')
  }
}

function removedDuringIngestionError() {
  return new DOMException('Library Document removed during ingestion', 'AbortError')
}

async function deletePassagesBestEffort(passageIds: string[], collectionName: string | undefined) {
  await deleteLibraryPassages(passageIds, { collectionName }).catch(() => {})
}

async function removeStoredPdfOnError<T>(
  storageUri: string,
  step: () => T | Promise<T>,
): Promise<T> {
  try {
    return await step()
  } catch (error) {
    await rm(fileURLToPath(storageUri), { force: true })
    throw error
  }
}

export function createIngestDocumentPipeline(options: IngestDocumentOptions) {
  const corePipeline = createCoreIngestPipeline(options, 'new')

  return new Pipeline({
    id: 'ingest-document',
    name: 'Ingest Document',
    inputSchema: IngestDocumentInputSchema,
    observability: options.observability,
  })
    .step({
      id: 'hash',
      run: async ({ input }) => {
        const fileHash = createHash('sha256')
          .update(await readFile(input.path))
          .digest('hex')
        const existing = await options.library.findDocumentByHash(options.analystId, fileHash)

        return { ...input, fileHash, existing }
      },
    })
    .step({
      id: 'ingest',
      run: async ({ input: { existing, ...file }, abortSignal }): Promise<IngestDocumentResult> => {
        if (existing?.indexedAt) return { documentId: existing.id, skipped: true }

        if (existing) await discardUnindexed(options, existing)

        const documentId = randomUUID()
        await mkdir(options.storageDir, { recursive: true })
        const storedPath = join(options.storageDir, `${documentId}.pdf`)
        await copyFile(file.path, storedPath)

        const { output } = await corePipeline.run({
          input: {
            documentId,
            analystId: options.analystId,
            title: file.title,
            type: file.type,
            number: file.number,
            year: file.year,
            area: file.area,
            status: file.status,
            storageUri: pathToFileURL(storedPath).href,
            fileHash: file.fileHash,
          },
          abortSignal,
        })

        return { ...output, skipped: false }
      },
    })
}

export function createIngestLibraryDocumentPipeline(options: IngestLibraryDocumentOptions) {
  const corePipeline = createCoreIngestPipeline(options, 'existing')

  return new Pipeline({
    id: 'ingest-library-document',
    name: 'Ingest Library Document',
    inputSchema: z.object({ documentId: z.string().min(1) }),
    observability: options.observability,
  })
    .step({
      id: 'load',
      run: async ({ input, abortSignal }) => {
        throwIfAborted(abortSignal)

        const document = await options.library.findDocument(input.documentId)

        if (!document) throw new Error(`Library Document ${input.documentId} not found`)

        const stalePassageIds = await options.library.findPassageIds(document.id)
        await deleteLibraryPassages(stalePassageIds, { collectionName: options.collectionName })

        return document
      },
    })
    .step({
      id: 'ingest',
      run: async ({ input: document, abortSignal }): Promise<IngestLibraryDocumentResult> => {
        const { output } = await corePipeline.run({
          input: {
            documentId: document.id,
            analystId: document.analystId,
            title: document.title,
            type: document.type,
            number: document.number,
            year: document.year,
            area: document.area,
            status: document.status,
            storageUri: document.storageUri,
          },
          abortSignal,
        })

        return output
      },
    })
}

async function discardUnindexed(
  options: IngestDocumentOptions,
  existing: { id: string; storageUri: string },
) {
  const passageIds = await options.library.findPassageIds(existing.id)
  await deleteLibraryPassages(passageIds, { collectionName: options.collectionName })
  await options.library.deleteDocument(existing.id)
  await rm(fileURLToPath(existing.storageUri), { force: true })
}

function createCoreIngestPipeline(options: IngestLibraryDocumentOptions, mode: CoreIngestMode) {
  const guardPreIndex = <T>(storageUri: string, step: () => T | Promise<T>): Promise<T> =>
    mode === 'new' ? removeStoredPdfOnError(storageUri, step) : Promise.resolve().then(step)

  return new Pipeline({
    id: `ingest-document-core-${mode}`,
    name: `Ingest Document Core (${mode})`,
    inputSchema: CoreIngestInputSchema,
    observability: options.observability,
  })
    .step({
      id: 'extract',
      run: ({ input, abortSignal }) =>
        guardPreIndex(input.storageUri, async () => {
          throwIfAborted(abortSignal)

          return {
            ...input,
            pages: await extractPages(
              await readFile(fileURLToPath(input.storageUri)),
              options.ocrDataDir,
              abortSignal,
            ),
          }
        }),
    })
    .step({
      id: 'chunk',
      run: ({ input, abortSignal }) =>
        guardPreIndex(input.storageUri, () => {
          throwIfAborted(abortSignal)

          return {
            ...input,
            drafts: chunkPages(input.title, input.pages),
          }
        }),
    })
    .step({
      id: 'enrich',
      run: ({ input: { drafts, ...input }, abortSignal }) =>
        guardPreIndex(input.storageUri, async () => {
          throwIfAborted(abortSignal)

          return {
            ...input,
            passages: await enrichPassages(
              drafts,
              { title: input.title, type: input.type, area: input.area, abortSignal },
              options.enricher,
            ),
          }
        }),
    })
    .step({
      id: 'save',
      run: ({ input, abortSignal }) =>
        guardPreIndex(input.storageUri, async () => {
          throwIfAborted(abortSignal)

          const pages = input.pages.map((page) => ({
            documentId: input.documentId,
            page: page.page,
            text: page.text,
            ocr: page.ocr,
          }))
          const passages = input.passages.map((passage) => ({
            id: passageId(input.documentId, passage.index),
            documentId: input.documentId,
            index: passage.index,
            heading: passage.heading,
            text: passage.text,
            pageStart: passage.pageStart,
            pageEnd: passage.pageEnd,
          }))

          if (mode === 'new') {
            if (!input.fileHash) throw new Error('fileHash is required when saving a new document')

            await options.library.saveDocument({
              document: {
                id: input.documentId,
                analystId: input.analystId,
                title: input.title,
                type: input.type,
                number: input.number,
                year: input.year,
                area: input.area,
                status: input.status,
                confirmed: true,
                fileHash: input.fileHash,
                storageUri: input.storageUri,
                pageCount: input.pages.length,
                ingestStatus: 'ingesting',
              },
              pages,
              passages,
            })

            return input
          }

          const current = await options.library.findDocument(input.documentId)

          if (!current) throw removedDuringIngestionError()

          await options.library.replaceDocumentContent({
            documentId: input.documentId,
            pages,
            passages,
          })

          return { ...input, title: current.title }
        }),
    })
    .step({
      id: 'index',
      run: async ({ input, abortSignal }): Promise<IngestLibraryDocumentResult> => {
        throwIfAborted(abortSignal)

        if (mode === 'new') {
          await indexPassages(options, input, abortSignal)
          await options.library.markIndexed(input.documentId)

          return {
            documentId: input.documentId,
            pageCount: input.pages.length,
            ocrPages: input.pages.filter((page) => page.ocr).map((page) => page.page),
            passageCount: input.passages.length,
          }
        }

        const current = await options.library.findDocument(input.documentId)

        if (!current) throw removedDuringIngestionError()

        const stillExists = async () =>
          Boolean(await options.library.findDocument(input.documentId))
        const passageIds = input.passages.map((passage) =>
          passageId(input.documentId, passage.index),
        )

        await indexPassages(options, { ...input, title: current.title }, abortSignal, stillExists)

        throwIfAborted(abortSignal)

        if (!(await stillExists())) {
          await deletePassagesBestEffort(passageIds, options.collectionName)
          throw removedDuringIngestionError()
        }

        try {
          const latest = await options.library.findDocument(input.documentId)

          if (latest && latest.title !== current.title && input.passages.length > 0) {
            await updateLibraryDocumentTitle(input.documentId, latest.title, {
              collectionName: options.collectionName,
            })
          }

          await options.library.markIndexed(input.documentId)
        } catch (error) {
          await deletePassagesBestEffort(passageIds, options.collectionName)
          throw error
        }

        return {
          documentId: input.documentId,
          pageCount: input.pages.length,
          ocrPages: input.pages.filter((page) => page.ocr).map((page) => page.page),
          passageCount: input.passages.length,
        }
      },
    })
}

type IndexablePassages = {
  analystId: string
  documentId: string
  title: string
  type: string
  number: string | null
  year: number | null
  status: PassageMetadata['status']
  passages: EnrichedPassage[]
}

async function indexPassages(
  options: Pick<IngestDocumentOptions, 'embeddingModel' | 'collectionName'>,
  input: IndexablePassages,
  abortSignal: AbortSignal | undefined,
  shouldCommit?: () => Promise<boolean>,
) {
  if (input.passages.length === 0) return

  throwIfAborted(abortSignal)

  const passageDocuments = input.passages.map((passage) => {
    const metadata: PassageQdrantMetadata = {
      analystId: input.analystId,
      documentId: input.documentId,
      confirmed: true,
      status: input.status,
      title: input.title,
      type: input.type,
      heading: passage.heading,
      pageStart: passage.pageStart,
      pageEnd: passage.pageEnd,
      topics: passage.topics,
      tags: passage.tags,
    }

    if (input.number !== null) metadata.number = input.number

    if (input.year !== null) metadata.year = input.year

    return {
      id: passageId(input.documentId, passage.index),
      text: `${passage.heading}\n${passage.text}`,
      metadata: metadata as unknown as PassageMetadata,
    }
  })

  const { documents } = await embedDocuments({
    documents: passageDocuments,
    id: (doc) => doc.id,
    content: (_doc, index) => [formatPassageEmbeddingText(input.passages[index])],
    metadata: (doc) => doc.metadata,
    model: options.embeddingModel ?? getEmbeddingModel(),
    concurrency: PASSAGE_INDEX_CONCURRENCY,
    abortSignal,
  })

  throwIfAborted(abortSignal)

  if (shouldCommit && !(await shouldCommit())) {
    throw removedDuringIngestionError()
  }

  const store = await ensurePassageStore(options.collectionName)
  await store.upsert({ documents })

  if (abortSignal?.aborted || (shouldCommit && !(await shouldCommit()))) {
    await deletePassagesBestEffort(
      documents.map((doc) => doc.id),
      options.collectionName,
    )
    throw abortSignal?.reason ?? removedDuringIngestionError()
  }
}
