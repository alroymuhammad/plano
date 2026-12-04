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
  type ExtractedPage,
  type IngestDocumentOptions,
  type IngestDocumentResult,
  type IngestLibraryDocumentOptions,
  type IngestLibraryDocumentResult,
  type PassageMetadata,
  type PassagePayload,
} from '../../types'
import { getEmbeddingModel } from '../../utils/embedding'
import { formatPassageEmbeddingText, formatPassageText } from '../../utils/passage-enrichment'
import {
  deleteLibraryPassages,
  ensurePassageStore,
  updateLibraryDocumentTitle,
} from '../../utils/qdrant'
import { chunkPages } from './chunk'
import { PASSAGE_INDEX_CONCURRENCY } from './constants'
import { enrichPassages } from './enrich'
import { extractPages } from './extract'

type ProcessableDocument = { storageUri: string; title: string; type: string; area: string }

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

async function processDocument(
  options: IngestLibraryDocumentOptions,
  document: ProcessableDocument,
  abortSignal: AbortSignal | undefined,
) {
  throwIfAborted(abortSignal)

  const pdfBytes = options.fileStore
    ? Buffer.from(await options.fileStore.get(document.storageUri))
    : await readFile(fileURLToPath(document.storageUri))
  const pages = await extractPages(pdfBytes, options.ocrDataDir, abortSignal)
  const drafts = chunkPages(document.title, pages)
  const passages = await enrichPassages(
    drafts,
    { title: document.title, type: document.type, area: document.area, abortSignal },
    options.enricher,
  )

  return { pages, passages }
}

function toPageRows(documentId: string, pages: ExtractedPage[]) {
  return pages.map((page) => ({ documentId, page: page.page, text: page.text, ocr: page.ocr }))
}

function toPassageRows(documentId: string, passages: EnrichedPassage[]) {
  return passages.map((passage) => ({
    id: passageId(documentId, passage.index),
    documentId,
    index: passage.index,
    heading: passage.heading,
    text: passage.text,
    pageStart: passage.pageStart,
    pageEnd: passage.pageEnd,
  }))
}

function ocrPageNumbers(pages: ExtractedPage[]) {
  return pages.filter((page) => page.ocr).map((page) => page.page)
}

export function createIngestDocumentPipeline(options: IngestDocumentOptions) {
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

        const storageUri = pathToFileURL(storedPath).href
        const { pages, passages } = await removeStoredPdfOnError(storageUri, async () => {
          const processed = await processDocument(
            options,
            { storageUri, title: file.title, type: file.type, area: file.area },
            abortSignal,
          )

          throwIfAborted(abortSignal)

          await options.library.saveDocument({
            document: {
              id: documentId,
              analystId: options.analystId,
              title: file.title,
              type: file.type,
              number: file.number,
              year: file.year,
              area: file.area,
              status: file.status,
              confirmed: true,
              fileHash: file.fileHash,
              storageUri,
              pageCount: processed.pages.length,
              ingestStatus: 'ingesting',
            },
            pages: toPageRows(documentId, processed.pages),
            passages: toPassageRows(documentId, processed.passages),
          })

          return processed
        })

        await indexDocument(options, documentId, passages, abortSignal)

        return {
          documentId,
          skipped: false,
          pageCount: pages.length,
          ocrPages: ocrPageNumbers(pages),
          passageCount: passages.length,
        }
      },
    })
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
        await deleteLibraryPassages(stalePassageIds, { collectionName: options.collectionName })

        return document
      },
    })
    .step({
      id: 'ingest',
      run: async ({ input: document, abortSignal }): Promise<IngestLibraryDocumentResult> => {
        const { pages, passages } = await processDocument(options, document, abortSignal)

        throwIfAborted(abortSignal)

        await options.library.replaceDocumentContent({
          documentId: document.id,
          pages: toPageRows(document.id, pages),
          passages: toPassageRows(document.id, passages),
        })

        await indexDocument(options, document.id, passages, abortSignal)

        return {
          documentId: document.id,
          pageCount: pages.length,
          ocrPages: ocrPageNumbers(pages),
          passageCount: passages.length,
        }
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

async function indexDocument(
  options: IngestLibraryDocumentOptions,
  documentId: string,
  passages: EnrichedPassage[],
  abortSignal: AbortSignal | undefined,
) {
  throwIfAborted(abortSignal)

  const current = await options.library.findDocument(documentId)

  if (!current) throw removedDuringIngestionError()

  const stillExists = async () => Boolean(await options.library.findDocument(documentId))
  const passageIds = passages.map((passage) => passageId(documentId, passage.index))

  await indexPassages(
    options,
    {
      analystId: current.analystId,
      documentId,
      title: current.title,
      type: current.type,
      number: current.number,
      year: current.year,
      status: current.status,
      passages,
    },
    abortSignal,
    stillExists,
  )

  throwIfAborted(abortSignal)

  if (!(await stillExists())) {
    await deletePassagesBestEffort(passageIds, options.collectionName)
    throw removedDuringIngestionError()
  }

  try {
    const latest = await options.library.findDocument(documentId)

    if (latest && latest.title !== current.title && passages.length > 0) {
      await updateLibraryDocumentTitle(documentId, latest.title, {
        collectionName: options.collectionName,
      })
    }

    await options.library.markIndexed(documentId)
  } catch (error) {
    await deletePassagesBestEffort(passageIds, options.collectionName)
    throw error
  }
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
    const metadata: PassagePayload = {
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
      text: formatPassageText(passage),
      metadata,
    }
  })

  const { documents } = await embedDocuments({
    documents: passageDocuments,
    id: (doc) => doc.id,
    content: (_doc, index) => [formatPassageEmbeddingText(input.passages[index])],
    metadata: (doc): PassageMetadata => doc.metadata,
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
