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
import { ensurePassageStore, updateLibraryDocumentTitle } from '../../utils/qdrant'
import { chunkPages } from './chunk'
import { PASSAGE_INDEX_CONCURRENCY } from './constants'
import { enrichPassages, formatPassageEmbeddingText } from './enrich'
import { extractPages } from './extract'

type PassageQdrantMetadata = PassageMetadata & {
  topics: PassageTopic[]
  tags: string[]
}

const passageId = (documentId: string, index: number) => `${documentId}:${index}`

export function createIngestDocumentPipeline(options: IngestDocumentOptions) {
  const newDocumentPipeline = createNewDocumentPipeline(options)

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

        const { output } = await newDocumentPipeline.run({
          input: { ...file, documentId: randomUUID() },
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

  if (passageIds.length > 0) {
    const store = await ensurePassageStore(options.collectionName)
    await store.delete({ documentIds: passageIds })
  }

  await options.library.deleteDocument(existing.id)
  await rm(fileURLToPath(existing.storageUri), { force: true })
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

function createNewDocumentPipeline(options: IngestDocumentOptions) {
  return new Pipeline({
    id: 'ingest-document-new',
    name: 'Ingest Document (new file)',
    inputSchema: IngestDocumentInputSchema.extend({
      documentId: z.string(),
      fileHash: z.string(),
    }),
    observability: options.observability,
  })
    .step({
      id: 'store',
      run: async ({ input }) => {
        await mkdir(options.storageDir, { recursive: true })
        const storedPath = join(options.storageDir, `${input.documentId}.pdf`)
        await copyFile(input.path, storedPath)

        return { ...input, storageUri: pathToFileURL(storedPath).href }
      },
    })
    .step({
      id: 'extract',
      run: ({ input }) =>
        removeStoredPdfOnError(input.storageUri, async () => ({
          ...input,
          pages: await extractPages(
            await readFile(fileURLToPath(input.storageUri)),
            options.ocrDataDir,
          ),
        })),
    })
    .step({
      id: 'chunk',
      run: ({ input }) =>
        removeStoredPdfOnError(input.storageUri, () => ({
          ...input,
          passages: chunkPages(input.title, input.pages),
        })),
    })
    .step({
      id: 'enrich',
      run: ({ input, abortSignal }) =>
        removeStoredPdfOnError(input.storageUri, async () => ({
          ...input,
          passages: await enrichPassages(
            input.passages,
            {
              title: input.title,
              type: input.type,
              area: input.area,
              abortSignal,
            },
            options.enricher,
          ),
        })),
    })
    .step({
      id: 'save',
      run: ({ input }) =>
        removeStoredPdfOnError(input.storageUri, async () => {
          await options.library.saveDocument({
            document: {
              id: input.documentId,
              analystId: options.analystId,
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
            pages: input.pages.map((page) => ({
              documentId: input.documentId,
              page: page.page,
              text: page.text,
              ocr: page.ocr,
            })),
            passages: input.passages.map((passage) => ({
              id: passageId(input.documentId, passage.index),
              documentId: input.documentId,
              index: passage.index,
              heading: passage.heading,
              text: passage.text,
              pageStart: passage.pageStart,
              pageEnd: passage.pageEnd,
            })),
          })

          return input
        }),
    })
    .step({
      id: 'index',
      run: async ({ input, abortSignal }): Promise<IngestDocumentResult> => {
        await indexPassages(options, { ...input, analystId: options.analystId }, abortSignal)
        await options.library.markIndexed(input.documentId)

        return {
          documentId: input.documentId,
          skipped: false,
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

function throwIfAborted(abortSignal: AbortSignal | undefined) {
  if (abortSignal?.aborted) {
    throw abortSignal.reason ?? new DOMException('Ingestion aborted', 'AbortError')
  }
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
    throw new DOMException('Library Document removed during ingestion', 'AbortError')
  }

  const store = await ensurePassageStore(options.collectionName)
  await store.upsert({ documents })

  if (abortSignal?.aborted || (shouldCommit && !(await shouldCommit()))) {
    await store.delete({ documentIds: documents.map((doc) => doc.id) }).catch(() => {})
    throw (
      abortSignal?.reason ??
      new DOMException('Library Document removed during ingestion', 'AbortError')
    )
  }
}

export function createIngestLibraryDocumentPipeline(options: IngestLibraryDocumentOptions) {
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

        if (stalePassageIds.length > 0) {
          const store = await ensurePassageStore(options.collectionName)
          await store.delete({ documentIds: stalePassageIds })
        }

        return document
      },
    })
    .step({
      id: 'extract',
      run: async ({ input, abortSignal }) => {
        throwIfAborted(abortSignal)

        return {
          ...input,
          pages: await extractPages(
            await readFile(fileURLToPath(input.storageUri)),
            options.ocrDataDir,
            abortSignal,
          ),
        }
      },
    })
    .step({
      id: 'chunk',
      run: ({ input, abortSignal }) => {
        throwIfAborted(abortSignal)

        return { ...input, drafts: chunkPages(input.title, input.pages) }
      },
    })
    .step({
      id: 'enrich',
      run: async ({ input: { drafts, ...input }, abortSignal }) => {
        throwIfAborted(abortSignal)

        return {
          ...input,
          passages: await enrichPassages(
            drafts,
            { title: input.title, type: input.type, area: input.area, abortSignal },
            options.enricher,
          ),
        }
      },
    })
    .step({
      id: 'save',
      run: async ({ input, abortSignal }) => {
        throwIfAborted(abortSignal)

        const current = await options.library.findDocument(input.id)

        if (!current) {
          throw new DOMException('Library Document removed during ingestion', 'AbortError')
        }

        await options.library.replaceDocumentContent({
          documentId: input.id,
          pages: input.pages.map((page) => ({
            documentId: input.id,
            page: page.page,
            text: page.text,
            ocr: page.ocr,
          })),
          passages: input.passages.map((passage) => ({
            id: passageId(input.id, passage.index),
            documentId: input.id,
            index: passage.index,
            heading: passage.heading,
            text: passage.text,
            pageStart: passage.pageStart,
            pageEnd: passage.pageEnd,
          })),
        })

        return { ...input, title: current.title }
      },
    })
    .step({
      id: 'index',
      run: async ({ input, abortSignal }): Promise<IngestLibraryDocumentResult> => {
        throwIfAborted(abortSignal)

        const current = await options.library.findDocument(input.id)

        if (!current) {
          throw new DOMException('Library Document removed during ingestion', 'AbortError')
        }

        const stillExists = async () => Boolean(await options.library.findDocument(input.id))

        await indexPassages(
          options,
          { ...input, title: current.title, documentId: input.id },
          abortSignal,
          stillExists,
        )

        throwIfAborted(abortSignal)

        if (!(await stillExists())) {
          const passageIds = input.passages.map((passage) => passageId(input.id, passage.index))

          if (passageIds.length > 0) {
            const store = await ensurePassageStore(options.collectionName)
            await store.delete({ documentIds: passageIds }).catch(() => {})
          }

          throw new DOMException('Library Document removed during ingestion', 'AbortError')
        }

        try {
          const latest = await options.library.findDocument(input.id)

          if (latest && latest.title !== current.title && input.passages.length > 0) {
            await updateLibraryDocumentTitle(input.id, latest.title, {
              collectionName: options.collectionName,
            })
          }

          await options.library.markIndexed(input.id)
        } catch (error) {
          const passageIds = input.passages.map((passage) => passageId(input.id, passage.index))

          if (passageIds.length > 0) {
            const store = await ensurePassageStore(options.collectionName)
            await store.delete({ documentIds: passageIds }).catch(() => {})
          }

          throw error
        }

        return {
          documentId: input.id,
          pageCount: input.pages.length,
          ocrPages: input.pages.filter((page) => page.ocr).map((page) => page.page),
          passageCount: input.passages.length,
        }
      },
    })
}
