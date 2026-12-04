import { createHash, randomUUID } from 'node:crypto'
import { createLibraryStore, type Db, type LibraryStore } from '@plano/db'
import type { FileStore } from '@plano/shared'
import { createLocalFileStore } from '../../lib/file-store'
import {
  DELETE_INTERRUPTED_ERROR,
  FAILED_INGEST_ERROR,
  INGESTION_CONCURRENCY,
  INGESTION_TIMEOUT_MS,
  INTERRUPTED_INGEST_ERROR,
  MAX_LIBRARY_DOCUMENTS,
  MAX_LIBRARY_TITLE_LENGTH,
  MAX_UPLOAD_BYTES,
  TIMED_OUT_INGEST_ERROR,
  type LibraryDocument,
  type UploadResult,
} from './schema'

const PDF_MAGIC = Buffer.from('%PDF-')
const DEFAULT_TYPE = 'Dokumen'
const DEFAULT_AREA = 'Kota Surabaya'

export type IngestLibraryDocument = (
  documentId: string,
  library: LibraryStore,
  signal: AbortSignal,
) => Promise<unknown>

export type DeleteLibraryPassages = (passageIds: string[]) => Promise<void>

export type UpdateLibraryDocumentTitle = (documentId: string, title: string) => Promise<void>

type RemoveResult = { status: 'not_found' | 'vector_delete_failed' | 'deleted' }

type IngestionRunner = {
  enqueue: (documentId: string) => void
  cancel: (documentId: string) => Promise<void>
}

const TIMED_OUT = Symbol('ingestion timed out')

function createIngestionRunner({
  library,
  ingest,
  concurrency = INGESTION_CONCURRENCY,
  timeoutMs = INGESTION_TIMEOUT_MS,
}: {
  library: LibraryStore
  ingest: IngestLibraryDocument
  concurrency?: number
  timeoutMs?: number
}): IngestionRunner {
  const queue: string[] = []
  const active = new Map<string, { controller: AbortController; done: Promise<void> }>()

  async function markFailed(documentId: string, message: string) {
    await library.markFailed(documentId, message).catch((markError) => {
      console.error(`[library] couldn't mark ${documentId} failed`, markError)
    })
  }

  async function run(documentId: string, controller: AbortController) {
    let timer: NodeJS.Timeout | undefined
    const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs)
    })

    try {
      const outcome = await Promise.race([ingest(documentId, library, controller.signal), deadline])

      if (outcome === TIMED_OUT) {
        console.error(`[library] ingestion timed out for ${documentId}`)
        controller.abort()
        await markFailed(documentId, TIMED_OUT_INGEST_ERROR)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        console.error(`[library] ingestion failed for ${documentId}`, error)
        await markFailed(documentId, FAILED_INGEST_ERROR)
      }
    } finally {
      clearTimeout(timer)
      active.delete(documentId)
      startNext()
    }
  }

  function startNext() {
    while (active.size < concurrency && queue.length > 0) {
      const documentId = queue.shift()!
      const controller = new AbortController()
      const done = run(documentId, controller)
      active.set(documentId, { controller, done })
    }
  }

  return {
    enqueue(documentId) {
      if (active.has(documentId) || queue.includes(documentId)) {
        return
      }

      queue.push(documentId)
      startNext()
    },

    async cancel(documentId) {
      const queuedIndex = queue.indexOf(documentId)

      if (queuedIndex !== -1) {
        queue.splice(queuedIndex, 1)
      }

      const running = active.get(documentId)

      if (!running) {
        return
      }

      running.controller.abort()
      await running.done
    },
  }
}

function titleFromFileName(fileName: string) {
  const title = fileName
    .replace(/\.pdf$/i, '')
    .trim()
    .slice(0, MAX_LIBRARY_TITLE_LENGTH)

  return title || 'Untitled PDF'
}

function isPdfType(file: File) {
  if (file.type === 'application/pdf') {
    return true
  }

  return (file.type === '' || file.type === 'application/octet-stream') && /\.pdf$/i.test(file.name)
}

function rejectionFor(file: File) {
  if (!isPdfType(file)) {
    return 'Only PDF files can be uploaded'
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return 'PDFs must be 25 MB or smaller'
  }

  return null
}

function hasPdfMagic(bytes: Buffer) {
  return bytes.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)
}

function withoutStorage(document: LibraryDocument & { indexedAt?: unknown; storageUri?: unknown }) {
  const { indexedAt: _indexedAt, storageUri: _storageUri, ...rest } = document

  return rest
}

function resolveFileStore(fileStore: FileStore | undefined, storageDir: string | undefined) {
  if (fileStore) {
    return fileStore
  }

  if (storageDir) {
    return createLocalFileStore(storageDir)
  }

  throw new Error('createLibraryService requires either fileStore or storageDir')
}

export function createLibraryService({
  db,
  fileStore,
  storageDir,
  ingest,
  deletePassages,
  updateDocumentTitle,
  ingestionTimeoutMs,
}: {
  db: Db
  fileStore?: FileStore
  storageDir?: string
  ingest: IngestLibraryDocument
  deletePassages: DeleteLibraryPassages
  updateDocumentTitle: UpdateLibraryDocumentTitle
  ingestionTimeoutMs?: number
}) {
  const store = resolveFileStore(fileStore, storageDir)
  const library = createLibraryStore(db)
  const runner = createIngestionRunner({ library, ingest, timeoutMs: ingestionTimeoutMs })
  const removals = new Map<string, Promise<RemoveResult>>()

  function enqueueUnlessRemoving(documentId: string) {
    if (removals.has(documentId)) {
      return false
    }

    runner.enqueue(documentId)

    return true
  }

  async function reingestFailed(
    analystId: string,
    existing: { id: string; storageUri: string },
    bytes: Buffer,
  ): Promise<{ outcome: 'queued' | 'duplicate'; document: LibraryDocument } | null> {
    if (removals.has(existing.id)) {
      const current = await library.findDocumentForAnalyst(analystId, existing.id)

      return current ? { outcome: 'duplicate', document: withoutStorage(current) } : null
    }

    await store.put(`${existing.id}.pdf`, bytes, 'application/pdf')
    const claimed = await library.claimFailedForIngest(existing.id)

    if (claimed) {
      return enqueueUnlessRemoving(existing.id)
        ? { outcome: 'queued', document: claimed }
        : { outcome: 'duplicate', document: claimed }
    }

    const current = await library.findDocumentForAnalyst(analystId, existing.id)

    return current ? { outcome: 'duplicate', document: withoutStorage(current) } : null
  }

  async function upload(analystId: string, files: File[]): Promise<UploadResult[]> {
    const results: UploadResult[] = []

    for (const file of files) {
      const fileName = file.name
      const rejection = rejectionFor(file)

      if (rejection) {
        results.push({ fileName, outcome: 'rejected', error: rejection })
        continue
      }

      const bytes = Buffer.from(await file.arrayBuffer())

      if (!hasPdfMagic(bytes)) {
        results.push({ fileName, outcome: 'rejected', error: 'This file isn’t a valid PDF' })
        continue
      }

      const fileHash = createHash('sha256').update(bytes).digest('hex')
      const existing = await library.findDocumentByHash(analystId, fileHash)

      if (existing && existing.ingestStatus !== 'failed') {
        results.push({ fileName, outcome: 'duplicate', document: withoutStorage(existing) })
        continue
      }

      if (existing) {
        const result = await reingestFailed(analystId, existing, bytes)

        if (result) {
          results.push({ fileName, ...result })
          continue
        }
      }

      const id = randomUUID()
      const storageUri = await store.put(`${id}.pdf`, bytes, 'application/pdf')

      const inserted = await library
        .insertDocumentWithinQuota(
          {
            id,
            analystId,
            title: titleFromFileName(fileName),
            type: DEFAULT_TYPE,
            area: DEFAULT_AREA,
            confirmed: true,
            fileHash,
            storageUri,
            pageCount: 0,
            ingestStatus: 'ingesting',
          },
          MAX_LIBRARY_DOCUMENTS,
        )
        .catch(async (error: unknown) => {
          await store.delete(storageUri).catch(() => {})
          throw error
        })

      if (inserted.status === 'inserted') {
        runner.enqueue(id)
        results.push({ fileName, outcome: 'queued', document: inserted.document })
        continue
      }

      await store.delete(storageUri).catch(() => {})

      if (inserted.status === 'duplicate') {
        results.push({ fileName, outcome: 'duplicate', document: inserted.document })
        continue
      }

      results.push({
        fileName,
        outcome: 'rejected',
        error: `Your Library is full (${MAX_LIBRARY_DOCUMENTS} documents). Delete one to upload more.`,
      })
    }

    return results
  }

  async function rename(
    analystId: string,
    documentId: string,
    title: string,
  ): Promise<
    | { status: 'not_found' }
    | { status: 'vector_update_failed' }
    | { status: 'renamed'; document: LibraryDocument }
  > {
    const existing = await library.findDocumentForAnalyst(analystId, documentId)

    if (!existing) {
      return { status: 'not_found' }
    }

    const passageIds = await library.findPassageIds(documentId)

    if (passageIds.length > 0) {
      try {
        await updateDocumentTitle(documentId, title)
      } catch (error) {
        console.error(`[library] vector title update failed for ${documentId}`, error)

        return { status: 'vector_update_failed' }
      }
    }

    const document = await library.renameDocument(analystId, documentId, title)

    return document ? { status: 'renamed', document } : { status: 'not_found' }
  }

  async function retry(
    analystId: string,
    documentId: string,
  ): Promise<
    | { status: 'not_found' }
    | { status: 'conflict' }
    | { status: 'missing_file' }
    | { status: 'queued'; document: LibraryDocument }
  > {
    const existing = await library.findDocumentForAnalyst(analystId, documentId)

    if (!existing) {
      return { status: 'not_found' }
    }

    if (existing.ingestStatus !== 'failed') {
      return { status: 'conflict' }
    }

    const fileExists = await store.exists(existing.storageUri)

    if (!fileExists) {
      return { status: 'missing_file' }
    }

    if (removals.has(documentId)) {
      return { status: 'conflict' }
    }

    const document = await library.claimFailedForIngest(documentId)

    if (!document) {
      return { status: 'conflict' }
    }

    if (!enqueueUnlessRemoving(documentId)) {
      return { status: 'conflict' }
    }

    return { status: 'queued', document }
  }

  async function finishRemoval(documentId: string, storageUri: string): Promise<RemoveResult> {
    await runner.cancel(documentId)

    const passageIds = await library.findPassageIds(documentId)

    if (passageIds.length > 0) {
      try {
        await deletePassages(passageIds)
      } catch (error) {
        console.error(`[library] vector deletion failed for ${documentId}`, error)
        await library.markDeleteFailed(documentId, DELETE_INTERRUPTED_ERROR)

        return { status: 'vector_delete_failed' }
      }
    }

    await library.deleteDocument(documentId)
    await store.delete(storageUri).catch(() => {})

    return { status: 'deleted' }
  }

  async function remove(analystId: string, documentId: string): Promise<RemoveResult> {
    const existing = await library.findDocumentForAnalyst(analystId, documentId)

    if (!existing) {
      return { status: 'not_found' }
    }

    const inFlight = removals.get(documentId)

    if (inFlight) {
      return inFlight
    }

    const removal = finishRemoval(documentId, existing.storageUri).finally(() => {
      removals.delete(documentId)
    })
    removals.set(documentId, removal)

    return removal
  }

  return {
    list: (analystId: string): Promise<LibraryDocument[]> => library.listDocuments(analystId),
    upload,
    rename,
    retry,
    remove,
    recoverInterrupted: () => library.failInterruptedIngestions(INTERRUPTED_INGEST_ERROR),
  }
}
