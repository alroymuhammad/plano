import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3'
import {
  deleteLibraryPassages,
  ingestLibraryDocument,
  updateLibraryDocumentTitle,
  type IngestLibraryDocumentOptions,
} from '@plano/agents'
import { createDb, createLibraryStore, LibraryTransitionError, schema } from '@plano/db'
import { eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createR2FileStore, type R2S3Client } from '../../lib/file-store'
import { createLibraryModule } from './router'

type LibraryDocumentBody = {
  id: string
  title: string
  ingestStatus: 'ingesting' | 'ready' | 'failed' | 'delete_failed'
  ingestError: string | null
  pageCount: number
}

type UploadResultBody =
  | { fileName: string; outcome: 'queued' | 'duplicate'; document: LibraryDocumentBody }
  | { fileName: string; outcome: 'rejected'; error: string }

function pdf(label: string) {
  return new File([`%PDF-1.4\n% ${label}\n%%EOF\n`], `${label}.pdf`, { type: 'application/pdf' })
}

describe('library router', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const library = createLibraryStore(db)
  const analystA = randomUUID()
  const analystB = randomUUID()
  const analystFull = randomUUID()
  const analysts = [analystA, analystB, analystFull]
  const jobs = new Map<
    string,
    { finish: () => Promise<void>; fail: () => void; signal: AbortSignal }
  >()
  const deletedPassageCalls: string[][] = []
  const updatedTitleCalls: { documentId: string; title: string }[] = []
  let onDeletePassages: ((passageIds: string[]) => Promise<void>) | null = null
  let onUpdateTitle: ((documentId: string, title: string) => Promise<void>) | null = null
  let storageDir: string
  let app: Hono
  let recoverInterrupted: () => Promise<number>

  async function finishJob(documentId: string) {
    await waitFor(() => jobs.has(documentId))
    await jobs.get(documentId)!.finish()
    jobs.delete(documentId)
  }

  async function failJob(documentId: string) {
    await waitFor(() => jobs.has(documentId))
    jobs.get(documentId)!.fail()
    jobs.delete(documentId)
  }

  async function waitFor(check: () => boolean | Promise<boolean>) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (await check()) {
        return
      }

      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    assert.fail('condition not met in time')
  }

  function headersFor(analystId: string | null) {
    const headers = new Headers()

    if (analystId) {
      headers.set('x-test-analyst', analystId)
    }

    return headers
  }

  async function upload(analystId: string | null, files: File[]) {
    const body = new FormData()

    for (const file of files) {
      body.append('files', file)
    }

    return app.request('/library/upload', { method: 'POST', headers: headersFor(analystId), body })
  }

  async function uploadResults(analystId: string, files: File[]) {
    const response = await upload(analystId, files)

    assert.equal(response.status, 202)

    return ((await response.json()) as { results: UploadResultBody[] }).results
  }

  async function queuedId(analystId: string, file: File) {
    const [result] = await uploadResults(analystId, [file])

    assert.equal(result.outcome, 'queued')

    return result.document.id
  }

  async function list(analystId: string) {
    const response = await app.request('/library', { headers: headersFor(analystId) })

    assert.equal(response.status, 200)

    return ((await response.json()) as { documents: LibraryDocumentBody[] }).documents
  }

  async function statusOf(analystId: string, documentId: string) {
    return (await list(analystId)).find((document) => document.id === documentId)?.ingestStatus
  }

  async function rename(analystId: string | null, documentId: string, title: string) {
    const headers = headersFor(analystId)
    headers.set('content-type', 'application/json')

    return app.request(`/library/${documentId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ title }),
    })
  }

  async function retry(analystId: string | null, documentId: string) {
    return app.request(`/library/${documentId}/retry`, {
      method: 'POST',
      headers: headersFor(analystId),
    })
  }

  async function remove(analystId: string | null, documentId: string) {
    return app.request(`/library/${documentId}`, {
      method: 'DELETE',
      headers: headersFor(analystId),
    })
  }

  async function attachPassage(documentId: string, index = 0) {
    await library.replaceDocumentContent({
      documentId,
      pages: [{ documentId, page: 1, text: 'Pasal 1', ocr: false }],
      passages: [
        {
          id: `${documentId}:${index}`,
          documentId,
          index,
          heading: 'Pasal 1',
          text: 'Ketentuan umum zonasi.',
          pageStart: 1,
          pageEnd: 1,
        },
      ],
    })
  }

  before(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'plano-library-router-'))
    const libraryModule = createLibraryModule({
      db,
      storageDir,
      ingest: (documentId, store, signal) =>
        new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            jobs.delete(documentId)
            reject(new DOMException('Aborted (test)', 'AbortError'))
          }

          if (signal.aborted) {
            onAbort()

            return
          }

          signal.addEventListener('abort', onAbort, { once: true })
          jobs.set(documentId, {
            signal,
            finish: async () => {
              signal.removeEventListener('abort', onAbort)
              await store.markIndexed(documentId)
              resolve()
            },
            fail: () => {
              signal.removeEventListener('abort', onAbort)
              reject(new Error('Ingest failed (test)'))
            },
          })
        }),
      deletePassages: async (passageIds) => {
        deletedPassageCalls.push(passageIds)

        if (onDeletePassages) {
          await onDeletePassages(passageIds)
        }
      },
      updateDocumentTitle: async (documentId, title) => {
        updatedTitleCalls.push({ documentId, title })

        if (onUpdateTitle) {
          await onUpdateTitle(documentId, title)
        }
      },
      getSession: async (headers) => {
        const analystId = headers.get('x-test-analyst')

        if (!analystId) {
          return null
        }

        return { user: { id: analystId } }
      },
    })
    recoverInterrupted = libraryModule.recoverInterrupted
    app = new Hono().route('/library', libraryModule.router)
    await db
      .insert(schema.user)
      .values(analysts.map((id) => ({ id, name: `Analyst ${id}`, email: `${id}@test.plano` })))
  })

  after(async () => {
    for (const job of jobs.values()) {
      await job.finish()
    }

    await db.delete(schema.document).where(inArray(schema.document.analystId, analysts))
    await db.delete(schema.user).where(inArray(schema.user.id, analysts))
    await db.$client.end()
    await rm(storageDir, { recursive: true, force: true })
  })

  it('rejects every route without a session', async () => {
    const responses = await Promise.all([
      app.request('/library'),
      upload(null, [pdf('no-session')]),
      rename(null, 'doc-1', 'New Title'),
      retry(null, 'doc-1'),
      remove(null, 'doc-1'),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [401, 401, 401, 401, 401],
    )
  })

  it('returns 202 at once with an ingesting row and stores the PDF, then turns it ready in place', async () => {
    const [result] = await uploadResults(analystA, [pdf('Perda 12 2014 final')])

    assert.equal(result.outcome, 'queued')
    assert.equal(result.document.title, 'Perda 12 2014 final')
    assert.equal(result.document.ingestStatus, 'ingesting')
    assert.equal(result.document.pageCount, 0)

    const [row] = await db
      .select({ storageUri: schema.document.storageUri })
      .from(schema.document)
      .where(eq(schema.document.id, result.document.id))
    const stored = fileURLToPath(row.storageUri)
    assert.ok(stored.startsWith(storageDir))
    assert.ok(existsSync(stored))

    await finishJob(result.document.id)
    await waitFor(async () => (await statusOf(analystA, result.document.id)) === 'ready')
  })

  it('marks a row failed with a plain-language error when its ingestion throws', async () => {
    const id = await queuedId(analystA, pdf('will-fail'))

    await failJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'failed')

    const document = (await list(analystA)).find((item) => item.id === id)
    assert.equal(document?.ingestError, 'Couldn’t process this PDF — retry')
  })

  it('lists newest first and keeps that order while statuses change', async () => {
    const olderId = await queuedId(analystA, pdf('order-older'))
    const newerId = await queuedId(analystA, pdf('order-newer'))
    const orderOf = async () =>
      (await list(analystA))
        .map((document) => document.id)
        .filter((id) => id === olderId || id === newerId)

    assert.deepEqual(await orderOf(), [newerId, olderId])

    await finishJob(olderId)
    await waitFor(async () => (await statusOf(analystA, olderId)) === 'ready')
    assert.deepEqual(await orderOf(), [newerId, olderId])

    await finishJob(newerId)
  })

  it('runs at most two ingestions at a time and starts the next queued one when a slot frees', async () => {
    const ids: string[] = []

    for (const label of ['batch-1', 'batch-2', 'batch-3']) {
      ids.push(await queuedId(analystA, pdf(label)))
    }

    await waitFor(() => jobs.has(ids[0]) && jobs.has(ids[1]))
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.equal(jobs.has(ids[2]), false)

    await finishJob(ids[0])
    await finishJob(ids[2])
    await finishJob(ids[1])
  })

  it('rejects non-PDFs, fake PDFs, and files over 25 MB per file, while queuing the valid ones', async () => {
    const filesBefore = readdirSync(storageDir).length
    const oversized = new File(
      [Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(25 * 1024 * 1024)])],
      'huge.pdf',
      { type: 'application/pdf' },
    )
    const results = await uploadResults(analystA, [
      new File(['hello'], 'notes.txt', { type: 'text/plain' }),
      new File(['not a pdf at all'], 'fake.pdf', { type: 'application/pdf' }),
      oversized,
      pdf('mixed-valid'),
    ])

    assert.deepEqual(
      results.map((result) => [result.fileName, result.outcome]),
      [
        ['notes.txt', 'rejected'],
        ['fake.pdf', 'rejected'],
        ['huge.pdf', 'rejected'],
        ['mixed-valid.pdf', 'queued'],
      ],
    )
    assert.deepEqual(
      results.flatMap((result) => (result.outcome === 'rejected' ? [result.error] : [])),
      [
        'Only PDF files can be uploaded',
        'This file isn’t a valid PDF',
        'PDFs must be 25 MB or smaller',
      ],
    )
    assert.equal(readdirSync(storageDir).length, filesBefore + 1)

    const queued = results[3]
    assert.equal(queued.outcome, 'queued')
    await finishJob(queued.document.id)
  })

  it('rejects a batch of more than five files at the boundary and stores nothing', async () => {
    const countBefore = (await list(analystA)).length
    const response = await upload(
      analystA,
      Array.from({ length: 6 }, (_, i) => pdf(`too-many-${i}`)),
    )

    assert.equal(response.status, 400)
    assert.match(await response.text(), /Upload at most 5 PDFs at a time/)
    assert.equal((await list(analystA)).length, countBefore)
  })

  it('rejects new PDFs past 30 Library Documents but still re-queues a failed one', async () => {
    const failedId = await queuedId(analystFull, pdf('full-failed'))
    await failJob(failedId)
    await waitFor(async () => (await statusOf(analystFull, failedId)) === 'failed')

    for (let i = 1; i < 30; i += 1) {
      await library.insertDocument({
        id: randomUUID(),
        analystId: analystFull,
        title: `Filler ${i}`,
        type: 'Dokumen',
        area: 'Kota Surabaya',
        fileHash: randomUUID(),
        storageUri: 'file:///nonexistent.pdf',
        pageCount: 1,
        indexedAt: new Date(),
      })
    }

    const results = await uploadResults(analystFull, [pdf('one-too-many'), pdf('full-failed')])

    assert.equal(results[0].outcome, 'rejected')
    assert.match(results[0].outcome === 'rejected' ? results[0].error : '', /Library is full/)
    assert.equal(results[1].outcome, 'queued')
    assert.equal((await list(analystFull)).length, 30)

    await finishJob(failedId)
  })

  it('returns duplicate for a PDF already ingesting or ready, without a second row', async () => {
    const file = pdf('duplicate-me')
    const id = await queuedId(analystA, file)
    const countAfterFirst = (await list(analystA)).length

    const [whileIngesting] = await uploadResults(analystA, [file])
    assert.equal(whileIngesting.outcome, 'duplicate')
    assert.equal(whileIngesting.outcome === 'duplicate' && whileIngesting.document.id, id)

    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    const [whenReady] = await uploadResults(analystA, [file])
    assert.equal(whenReady.outcome, 'duplicate')
    assert.equal(whenReady.outcome === 'duplicate' && whenReady.document.ingestStatus, 'ready')
    assert.equal((await list(analystA)).length, countAfterFirst)
  })

  it('treats the same file twice in one batch as one upload and one duplicate', async () => {
    const results = await uploadResults(analystA, [pdf('twice-in-batch'), pdf('twice-in-batch')])

    assert.deepEqual(
      results.map((result) => result.outcome),
      ['queued', 'duplicate'],
    )

    const queued = results[0]
    assert.equal(queued.outcome, 'queued')
    await finishJob(queued.document.id)
  })

  it('re-ingests a failed PDF in place when it is uploaded again', async () => {
    const file = pdf('retry-by-upload')
    const id = await queuedId(analystA, file)
    await failJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'failed')
    const countBefore = (await list(analystA)).length

    const [again] = await uploadResults(analystA, [file])

    assert.equal(again.outcome, 'queued')
    assert.equal(again.outcome === 'queued' && again.document.id, id)
    assert.equal(again.outcome === 'queued' && again.document.ingestStatus, 'ingesting')
    assert.equal(again.outcome === 'queued' && again.document.ingestError, null)
    assert.equal((await list(analystA)).length, countBefore)

    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')
  })

  it('keeps each Analyst’s Library separate, even for the same file', async () => {
    const file = pdf('shared-regulation')
    const idA = await queuedId(analystA, file)
    const idB = await queuedId(analystB, file)

    assert.notEqual(idA, idB)
    assert.deepEqual(
      (await list(analystB)).map((document) => document.id),
      [idB],
    )
    assert.ok(!(await list(analystA)).some((document) => document.id === idB))

    await finishJob(idA)
    await finishJob(idB)
  })

  it('marks rows left ingesting by a restart as failed and leaves ready rows alone', async () => {
    const stuckId = randomUUID()
    await library.insertDocument({
      id: stuckId,
      analystId: analystB,
      title: 'Stuck',
      type: 'Dokumen',
      area: 'Kota Surabaya',
      fileHash: randomUUID(),
      storageUri: 'file:///nonexistent.pdf',
      pageCount: 0,
      ingestStatus: 'ingesting',
    })
    const readyBefore = (await list(analystB)).filter((item) => item.ingestStatus === 'ready')

    assert.ok((await recoverInterrupted()) >= 1)

    const documents = await list(analystB)
    const stuck = documents.find((document) => document.id === stuckId)
    assert.equal(stuck?.ingestStatus, 'failed')
    assert.equal(stuck?.ingestError, 'Interrupted by server restart — retry')
    assert.deepEqual(
      documents.filter((item) => item.ingestStatus === 'ready'),
      readyBefore,
    )
  })

  it('renames a Library Document, validates title length, updates vector titles, and blocks other Analysts', async () => {
    const id = await queuedId(analystA, pdf('rename-me'))
    await attachPassage(id)
    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    const emptyResponse = await rename(analystA, id, '   ')
    assert.equal(emptyResponse.status, 400)

    const longResponse = await rename(analystA, id, 'a'.repeat(201))
    assert.equal(longResponse.status, 400)

    const crossAnalyst = await rename(analystB, id, 'Hijacked')
    assert.equal(crossAnalyst.status, 404)

    const okResponse = await rename(analystA, id, '  Perda RTRW Surabaya 2025  ')
    assert.equal(okResponse.status, 200)

    const { document } = (await okResponse.json()) as { document: LibraryDocumentBody }
    assert.equal(document.title, 'Perda RTRW Surabaya 2025')
    assert.equal(
      (await list(analystA)).find((item) => item.id === id)?.title,
      'Perda RTRW Surabaya 2025',
    )
    assert.deepEqual(updatedTitleCalls.at(-1), {
      documentId: id,
      title: 'Perda RTRW Surabaya 2025',
    })
  })

  it('retries only failed documents and returns 409 for ingesting or ready, and 404 across Analysts', async () => {
    const id = await queuedId(analystA, pdf('retry-action'))

    assert.equal((await retry(analystA, id)).status, 409)
    assert.equal((await retry(analystB, id)).status, 404)

    await failJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'failed')

    assert.equal((await retry(analystB, id)).status, 404)

    const retryResponse = await retry(analystA, id)
    assert.equal(retryResponse.status, 202)

    const { document } = (await retryResponse.json()) as { document: LibraryDocumentBody }
    assert.equal(document.ingestStatus, 'ingesting')
    assert.equal(document.ingestError, null)

    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    assert.equal((await retry(analystA, id)).status, 409)
  })

  it('deletes Qdrant passages before Postgres rows, removes stored PDF, and blocks cross-Analyst deletes', async () => {
    const id = await queuedId(analystA, pdf('delete-ordered'))
    await attachPassage(id)
    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    const [row] = await db
      .select({ storageUri: schema.document.storageUri })
      .from(schema.document)
      .where(eq(schema.document.id, id))
    const storedPath = fileURLToPath(row.storageUri)
    assert.ok(existsSync(storedPath))

    assert.equal((await remove(analystB, id)).status, 404)

    let postgresRowStillPresentDuringVectorDelete = false
    onDeletePassages = async (passageIds) => {
      assert.deepEqual(passageIds, [`${id}:0`])
      postgresRowStillPresentDuringVectorDelete = Boolean(await library.findDocument(id))
    }

    try {
      const response = await remove(analystA, id)
      assert.equal(response.status, 200)
    } finally {
      onDeletePassages = null
    }

    assert.equal(postgresRowStillPresentDuringVectorDelete, true)
    assert.equal(await library.findDocument(id), null)
    assert.deepEqual(await library.findPassageIds(id), [])
    assert.equal(existsSync(storedPath), false)
  })

  it('returns 503 and keeps the Postgres row intact when Qdrant passage deletion fails', async () => {
    const id = await queuedId(analystA, pdf('delete-qdrant-down'))
    await attachPassage(id)
    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    onDeletePassages = async () => {
      throw new Error('Qdrant unavailable')
    }

    try {
      const response = await remove(analystA, id)
      assert.equal(response.status, 503)
    } finally {
      onDeletePassages = null
    }

    assert.ok(await library.findDocument(id))
    assert.deepEqual(await library.findPassageIds(id), [`${id}:0`])
  })

  it('cancels an actively ingesting or queued document on delete with zero orphans', async () => {
    const activeA = await queuedId(analystA, pdf('abort-active-a'))
    const activeB = await queuedId(analystA, pdf('abort-active-b'))
    const queuedC = await queuedId(analystA, pdf('abort-queued-c'))

    await waitFor(() => jobs.has(activeA) && jobs.has(activeB))
    const signalA = jobs.get(activeA)!.signal

    const deleteQueued = await remove(analystA, queuedC)
    assert.equal(deleteQueued.status, 200)
    assert.equal(await library.findDocument(queuedC), null)

    const deleteActive = await remove(analystA, activeA)
    assert.equal(deleteActive.status, 200)
    assert.equal(signalA.aborted, true)
    assert.equal(jobs.has(activeA), false)
    assert.equal(await library.findDocument(activeA), null)
    assert.deepEqual(await library.findPassageIds(activeA), [])

    await finishJob(activeB)
    await waitFor(async () => (await statusOf(analystA, activeB)) === 'ready')
    assert.equal(jobs.has(queuedC), false)
  })

  it('accepts .pdf uploads with empty or octet-stream MIME when %PDF- magic matches', async () => {
    const emptyMime = new File(['%PDF-1.4\n% empty-mime\n%%EOF\n'], 'empty-mime.pdf', {
      type: '',
    })
    const octetMime = new File(['%PDF-1.4\n% octet-mime\n%%EOF\n'], 'octet-mime.pdf', {
      type: 'application/octet-stream',
    })

    const response = await upload(analystA, [emptyMime, octetMime])
    assert.equal(response.status, 202)

    const { results } = (await response.json()) as { results: UploadResultBody[] }
    const [first, second] = results
    assert.equal(results.length, 2)
    assert.equal(first.outcome, 'queued')
    assert.equal(second.outcome, 'queued')

    if (first.outcome === 'queued' && second.outcome === 'queued') {
      await finishJob(first.document.id)
      await finishJob(second.document.id)
      await waitFor(
        async () =>
          (await statusOf(analystA, first.document.id)) === 'ready' &&
          (await statusOf(analystA, second.document.id)) === 'ready',
      )
    }
  })

  it('returns 503 on rename when Qdrant title update fails and leaves Postgres unchanged', async () => {
    const id = await queuedId(analystA, pdf('rename-qdrant-down'))
    await attachPassage(id)
    await finishJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'ready')

    const originalTitle = (await list(analystA)).find((item) => item.id === id)?.title
    onUpdateTitle = async () => {
      throw new Error('Qdrant unavailable')
    }

    try {
      const response = await rename(analystA, id, 'Renamed While Qdrant Down')
      assert.equal(response.status, 503)
    } finally {
      onUpdateTitle = null
    }

    assert.equal((await list(analystA)).find((item) => item.id === id)?.title, originalTitle)
  })

  it('returns 409 on retry when the stored PDF is missing and prevents concurrent duplicate retries', async () => {
    const missingId = await queuedId(analystA, pdf('retry-missing-pdf'))
    await failJob(missingId)
    await waitFor(async () => (await statusOf(analystA, missingId)) === 'failed')

    const [row] = await db
      .select({ storageUri: schema.document.storageUri })
      .from(schema.document)
      .where(eq(schema.document.id, missingId))
    await rm(fileURLToPath(row.storageUri), { force: true })

    const missingResponse = await retry(analystA, missingId)
    assert.equal(missingResponse.status, 409)
    assert.equal(await statusOf(analystA, missingId), 'failed')

    const raceId = await queuedId(analystA, pdf('retry-race'))
    await failJob(raceId)
    await waitFor(async () => (await statusOf(analystA, raceId)) === 'failed')

    const [first, second] = await Promise.all([retry(analystA, raceId), retry(analystA, raceId)])
    assert.deepEqual([first.status, second.status].sort(), [202, 409])

    await finishJob(raceId)
    await waitFor(async () => (await statusOf(analystA, raceId)) === 'ready')
  })

  it('marks an ingesting document delete_failed when Qdrant deletion returns 503', async () => {
    const id = await queuedId(analystA, pdf('delete-ingesting-503'))
    await waitFor(() => jobs.has(id))
    await attachPassage(id)

    onDeletePassages = async () => {
      throw new Error('Qdrant unavailable')
    }

    try {
      const response = await remove(analystA, id)
      assert.equal(response.status, 503)
    } finally {
      onDeletePassages = null
    }

    const item = (await list(analystA)).find((doc) => doc.id === id)
    assert.equal(item?.ingestStatus, 'delete_failed')
    assert.match(item?.ingestError ?? '', /Delete didn’t finish/)
  })

  it('finishes the delete instead of re-ingesting when a delete_failed row is retried or deleted again', async () => {
    const id = await queuedId(analystA, pdf('delete-retry'))
    await attachPassage(id)

    onDeletePassages = async () => {
      throw new Error('Qdrant unavailable')
    }

    try {
      assert.equal((await remove(analystA, id)).status, 503)
    } finally {
      onDeletePassages = null
    }

    assert.equal(await statusOf(analystA, id), 'delete_failed')
    assert.equal((await retry(analystA, id)).status, 409)
    assert.equal(jobs.has(id), false)
    assert.equal(await statusOf(analystA, id), 'delete_failed')

    const [again] = await uploadResults(analystA, [pdf('delete-retry')])
    assert.equal(again.outcome, 'duplicate')
    assert.equal(jobs.has(id), false)

    assert.equal((await remove(analystA, id)).status, 200)
    assert.equal(await library.findDocument(id), null)
    assert.deepEqual(await library.findPassageIds(id), [])
  })

  it('marks a failed row delete_failed when its vector delete fails', async () => {
    const id = await queuedId(analystA, pdf('delete-failed-from-failed'))
    await attachPassage(id)
    await failJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'failed')

    onDeletePassages = async () => {
      throw new Error('Qdrant unavailable')
    }

    try {
      assert.equal((await remove(analystA, id)).status, 503)
    } finally {
      onDeletePassages = null
    }

    assert.equal(await statusOf(analystA, id), 'delete_failed')
    assert.equal((await remove(analystA, id)).status, 200)
  })

  it('refuses to re-ingest a failed row while its removal is running, so no orphan points appear', async () => {
    const id = await queuedId(analystA, pdf('remove-vs-retry'))
    await attachPassage(id)
    await failJob(id)
    await waitFor(async () => (await statusOf(analystA, id)) === 'failed')

    let releaseDelete: () => void = () => {}
    let deleteStarted: () => void = () => {}
    const started = new Promise<void>((resolve) => {
      deleteStarted = resolve
    })
    onDeletePassages = async () => {
      deleteStarted()
      await new Promise<void>((resolve) => {
        releaseDelete = resolve
      })
    }

    try {
      const removal = remove(analystA, id)
      await started

      assert.equal((await retry(analystA, id)).status, 409)
      const [reupload] = await uploadResults(analystA, [pdf('remove-vs-retry')])
      assert.equal(reupload.outcome, 'duplicate')
      assert.equal(jobs.has(id), false)

      releaseDelete()
      assert.equal((await removal).status, 200)
    } finally {
      onDeletePassages = null
    }

    assert.equal(await library.findDocument(id), null)
    assert.equal(jobs.has(id), false)
  })

  it('guards store transitions on the current status', async () => {
    const id = await queuedId(analystA, pdf('guarded-transitions'))
    await attachPassage(id)

    assert.equal(await library.markFailed(id, 'boom'), true)
    assert.equal(await library.markFailed(id, 'again'), false)

    await assert.rejects(library.markIndexed(id), LibraryTransitionError)
    await assert.rejects(attachPassage(id, 1), LibraryTransitionError)
    assert.equal(await statusOf(analystA, id), 'failed')
    assert.deepEqual(await library.findPassageIds(id), [`${id}:0`])

    assert.ok(await library.claimFailedForIngest(id))
    await library.markIndexed(id)
    assert.equal(await statusOf(analystA, id), 'ready')

    await assert.rejects(library.markIndexed(id), LibraryTransitionError)
    await assert.rejects(attachPassage(id, 1), LibraryTransitionError)
    assert.equal(await library.markFailed(id, 'late'), false)
    assert.equal(await library.markDeleteFailed(id, 'late'), false)
    assert.equal(await statusOf(analystA, id), 'ready')
    assert.deepEqual(await library.findPassageIds(id), [`${id}:0`])

    await failJob(id)
    assert.equal(await statusOf(analystA, id), 'ready')
  })

  it('lets the database reject status, error and indexedAt combinations that make no sense', async () => {
    const row = (overrides: Partial<Parameters<typeof library.insertDocument>[0]>) => ({
      id: randomUUID(),
      analystId: analystB,
      title: 'Check',
      type: 'Dokumen',
      area: 'Kota Surabaya',
      fileHash: randomUUID(),
      storageUri: 'file:///nonexistent.pdf',
      pageCount: 0,
      ...overrides,
    })
    const illegal = [
      { ingestStatus: 'ready' as const },
      { ingestStatus: 'ready' as const, indexedAt: new Date(), ingestError: 'x' },
      { ingestStatus: 'failed' as const, ingestError: null },
      { ingestStatus: 'failed' as const, ingestError: 'x', indexedAt: new Date() },
      { ingestStatus: 'delete_failed' as const, ingestError: null },
      { ingestStatus: 'ingesting' as const, indexedAt: new Date() },
      { ingestStatus: 'ingesting' as const, ingestError: 'x' },
    ]

    for (const overrides of illegal) {
      await assert.rejects(library.insertDocument(row(overrides)))
    }

    await library.insertDocument(row({ ingestStatus: 'delete_failed', ingestError: 'x' }))
  })
})

describe('library ingestion timeout', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const analystId = randomUUID()
  const signals = new Map<string, AbortSignal>()
  let storageDir: string
  let app: Hono

  before(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'plano-library-timeout-'))
    const libraryModule = createLibraryModule({
      db,
      storageDir,
      ingestionTimeoutMs: 150,
      ingest: (documentId, _store, signal) => {
        signals.set(documentId, signal)

        return new Promise<void>(() => {})
      },
      deletePassages: async () => {},
      updateDocumentTitle: async () => {},
      getSession: async (headers) => {
        const id = headers.get('x-test-analyst')

        return id ? { user: { id } } : null
      },
    })
    app = new Hono().route('/library', libraryModule.router)
    await db
      .insert(schema.user)
      .values({ id: analystId, name: `Analyst ${analystId}`, email: `${analystId}@test.plano` })
  })

  after(async () => {
    await db.delete(schema.document).where(eq(schema.document.analystId, analystId))
    await db.delete(schema.user).where(eq(schema.user.id, analystId))
    await db.$client.end()
    await rm(storageDir, { recursive: true, force: true })
  })

  it('fails a hung ingestion, aborts it, and frees the slot for the queued ones', async () => {
    const body = new FormData()

    for (const label of ['hung-1', 'hung-2', 'hung-3']) {
      body.append('files', pdf(label))
    }

    const headers = new Headers({ 'x-test-analyst': analystId })
    const response = await app.request('/library/upload', { method: 'POST', headers, body })
    assert.equal(response.status, 202)

    const listDocuments = async () => {
      const listed = await app.request('/library', { headers })

      return ((await listed.json()) as { documents: LibraryDocumentBody[] }).documents
    }

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const documents = await listDocuments()

      if (documents.length === 3 && documents.every((item) => item.ingestStatus === 'failed')) {
        break
      }

      await new Promise((resolve) => setTimeout(resolve, 50))
    }

    const documents = await listDocuments()
    assert.equal(documents.length, 3)

    for (const item of documents) {
      assert.equal(item.ingestStatus, 'failed')
      assert.equal(item.ingestError, 'Processing this PDF took too long — retry')
      assert.equal(signals.get(item.id)?.aborted, true)
    }
  })
})

function buildTextPdf(pages: string[][]): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]

  pages.forEach((lines, i) => {
    const text = lines.map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`).join('\n')
    const content = `BT /F1 12 Tf 56 780 Td 14 TL\n${text}\nET`

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    )
  })

  let raw = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = raw.length
    raw += `${i + 1} 0 obj\n${body}\nendobj\n`

    return offset
  })
  const xrefAt = raw.length

  raw += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  raw += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  raw += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`

  return Buffer.from(raw, 'latin1')
}

describe('library module end-to-end with ingestLibraryDocument', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const library = createLibraryStore(db)
  const analystId = randomUUID()
  const collectionName = `plano-test-api-library-${randomUUID()}`
  const ocrDataDir = fileURLToPath(new URL('../../../data/tessdata', import.meta.url))
  let storageDir: string
  let app: Hono
  let failDeletePassages = false
  let embeddingStartedResolve: (() => void) | null = null
  let embeddingAbortObserved = false

  const embeddingModel: NonNullable<IngestLibraryDocumentOptions['embeddingModel']> = {
    provider: 'fake',
    modelId: 'fake-1536',
    dimensions: 1536,
    maxBatchSize: 100,
    async embedTexts(texts, options) {
      embeddingStartedResolve?.()

      await new Promise<void>((_resolve, reject) => {
        const onAbort = () => {
          embeddingAbortObserved = true
          reject(new DOMException('Embedding aborted (test)', 'AbortError'))
        }

        if (options?.abortSignal?.aborted) {
          onAbort()

          return
        }

        options?.abortSignal?.addEventListener('abort', onAbort, { once: true })
      })

      return texts.map((document) => ({
        document,
        vector: Array.from({ length: 1536 }, () => 0.1),
      }))
    },
  }

  before(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'plano-library-e2e-'))
    const libraryModule = createLibraryModule({
      db,
      storageDir,
      ingest: (documentId, store, signal) =>
        ingestLibraryDocument(documentId, {
          library: store,
          ocrDataDir,
          collectionName,
          signal,
          embeddingModel,
          enricher: async (passages) =>
            passages.map((passage) => ({
              index: passage.index,
              topics: ['substansi_teknis'],
              tags: ['kdb'],
            })),
        }),
      deletePassages: async (passageIds) => {
        if (failDeletePassages) {
          throw new Error('Qdrant 503 (test)')
        }

        await deleteLibraryPassages(passageIds, { collectionName })
      },
      updateDocumentTitle: (documentId, title) =>
        updateLibraryDocumentTitle(documentId, title, { collectionName }),
      getSession: async (headers) => {
        const id = headers.get('x-test-analyst')

        return id ? { user: { id } } : null
      },
    })
    app = new Hono().route('/library', libraryModule.router)
    await db
      .insert(schema.user)
      .values({ id: analystId, name: `Analyst ${analystId}`, email: `${analystId}@test.plano` })
  })

  after(async () => {
    await db.delete(schema.document).where(eq(schema.document.analystId, analystId))
    await db.delete(schema.user).where(eq(schema.user.id, analystId))
    await db.$client.end()
    await rm(storageDir, { recursive: true, force: true })
    const qdrantUrl = process.env.QDRANT_URL || 'http://localhost:6333'
    const headers: Record<string, string> = {}

    if (process.env.QDRANT_API_KEY) headers['api-key'] = process.env.QDRANT_API_KEY

    await fetch(`${qdrantUrl}/collections/${collectionName}`, { method: 'DELETE', headers }).catch(
      () => {},
    )
  })

  it('aborts real ingestLibraryDocument mid-embed, rolls back on Qdrant 503, and succeeds on retry delete', async () => {
    const embeddingStarted = new Promise<void>((resolve) => {
      embeddingStartedResolve = resolve
    })
    const pdfBytes = buildTextPdf([
      ['Pasal 1', 'Ketentuan umum zonasi wilayah kota.'],
      ['Pasal 2', 'Koefisien dasar bangunan paling tinggi enam puluh persen.'],
    ])
    const body = new FormData()
    body.append(
      'files',
      new File([new Uint8Array(pdfBytes)], 'Perda Uji Abort.pdf', { type: 'application/pdf' }),
    )

    const headers = new Headers({ 'x-test-analyst': analystId })
    const uploadResponse = await app.request('/library/upload', { method: 'POST', headers, body })
    assert.equal(uploadResponse.status, 202)

    const { results } = (await uploadResponse.json()) as { results: UploadResultBody[] }
    assert.equal(results[0].outcome, 'queued')
    const documentId = results[0].document.id

    await embeddingStarted
    assert.ok((await library.findPassageIds(documentId)).length > 0)

    failDeletePassages = true
    const failedDelete = await app.request(`/library/${documentId}`, { method: 'DELETE', headers })
    assert.equal(failedDelete.status, 503)
    assert.equal(embeddingAbortObserved, true)

    const listAfter503 = await app.request('/library', { headers })
    const { documents } = (await listAfter503.json()) as { documents: LibraryDocumentBody[] }
    const rowAfter503 = documents.find((doc) => doc.id === documentId)
    assert.equal(rowAfter503?.ingestStatus, 'delete_failed')
    assert.match(rowAfter503?.ingestError ?? '', /Delete didn’t finish/)

    failDeletePassages = false
    const retryDelete = await app.request(`/library/${documentId}`, { method: 'DELETE', headers })
    assert.equal(retryDelete.status, 200)
    assert.equal((await library.findPassageIds(documentId)).length, 0)
    assert.equal(existsSync(join(storageDir, `${documentId}.pdf`)), false)
  })
})

function createInMemoryR2Client() {
  const objects = new Map<string, Uint8Array>()

  const client: R2S3Client = {
    async send(command) {
      if (command instanceof PutObjectCommand) {
        const { Bucket, Key, Body } = command.input

        if (!Bucket || !Key || !(Body instanceof Uint8Array)) {
          throw new Error('Invalid PutObjectCommand input')
        }

        objects.set(`${Bucket}/${Key}`, new Uint8Array(Body))

        return {}
      }

      if (command instanceof GetObjectCommand) {
        const { Bucket, Key } = command.input
        const entry = objects.get(`${Bucket}/${Key}`)

        if (!entry) {
          throw Object.assign(new Error('NoSuchKey'), {
            name: 'NoSuchKey',
            $metadata: { httpStatusCode: 404 },
          })
        }

        return {
          Body: {
            transformToByteArray: async () => new Uint8Array(entry),
          },
        }
      }

      if (command instanceof HeadObjectCommand) {
        const { Bucket, Key } = command.input

        if (!objects.has(`${Bucket}/${Key}`)) {
          throw Object.assign(new Error('NotFound'), {
            name: 'NotFound',
            $metadata: { httpStatusCode: 404 },
          })
        }

        return {}
      }

      if (command instanceof DeleteObjectCommand) {
        const { Bucket, Key } = command.input
        objects.delete(`${Bucket}/${Key}`)

        return {}
      }

      throw new Error('Unexpected S3 command')
    },
  }

  return { client, objects }
}

describe('library router with R2 FileStore', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const library = createLibraryStore(db)
  const analystId = randomUUID()
  const { client, objects } = createInMemoryR2Client()
  const fileStore = createR2FileStore({ bucket: 'plano-r2-test', client })
  const jobs = new Map<string, { finish: () => Promise<void>; fail: () => void }>()
  let onDeletePassages: ((passageIds: string[]) => Promise<void>) | null = null
  let app: Hono

  async function waitFor(check: () => boolean | Promise<boolean>) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (await check()) {
        return
      }

      await new Promise((resolve) => setTimeout(resolve, 20))
    }

    assert.fail('condition not met in time')
  }

  function headers() {
    return new Headers({ 'x-test-analyst': analystId })
  }

  async function uploadPdf(label: string) {
    const body = new FormData()
    body.append('files', pdf(label))
    const response = await app.request('/library/upload', {
      method: 'POST',
      headers: headers(),
      body,
    })
    assert.equal(response.status, 202)
    const { results } = (await response.json()) as { results: UploadResultBody[] }

    return results[0]
  }

  async function statusOf(documentId: string) {
    const response = await app.request('/library', { headers: headers() })
    const { documents } = (await response.json()) as { documents: LibraryDocumentBody[] }

    return documents.find((item) => item.id === documentId)?.ingestStatus
  }

  before(async () => {
    const libraryModule = createLibraryModule({
      db,
      fileStore,
      ingest: (documentId, store, signal) =>
        new Promise<void>((resolve, reject) => {
          const onAbort = () => {
            jobs.delete(documentId)
            reject(new DOMException('Aborted (test)', 'AbortError'))
          }

          if (signal.aborted) {
            onAbort()

            return
          }

          signal.addEventListener('abort', onAbort, { once: true })
          jobs.set(documentId, {
            finish: async () => {
              signal.removeEventListener('abort', onAbort)
              await store.markIndexed(documentId)
              resolve()
            },
            fail: () => {
              signal.removeEventListener('abort', onAbort)
              reject(new Error('Ingest failed (test)'))
            },
          })
        }),
      deletePassages: async (passageIds) => {
        if (onDeletePassages) {
          await onDeletePassages(passageIds)
        }
      },
      updateDocumentTitle: async () => {},
      getSession: async (requestHeaders) => {
        const id = requestHeaders.get('x-test-analyst')

        return id ? { user: { id } } : null
      },
    })
    app = new Hono().route('/library', libraryModule.router)
    await db
      .insert(schema.user)
      .values({ id: analystId, name: `Analyst ${analystId}`, email: `${analystId}@test.plano` })
  })

  after(async () => {
    for (const job of jobs.values()) {
      await job.finish()
    }

    await db.delete(schema.document).where(eq(schema.document.analystId, analystId))
    await db.delete(schema.user).where(eq(schema.user.id, analystId))
    await db.$client.end()
  })

  it('uploads to R2, retries when object exists, returns 409 when missing, and deletes in strict order', async () => {
    const uploaded = await uploadPdf('r2-lifecycle')
    assert.equal(uploaded.outcome, 'queued')
    const id = uploaded.document.id
    const r2Key = `plano-r2-test/library/${id}.pdf`

    const [row] = await db
      .select({ storageUri: schema.document.storageUri })
      .from(schema.document)
      .where(eq(schema.document.id, id))
    assert.equal(row.storageUri, `r2://${r2Key}`)
    assert.equal(objects.has(r2Key), true)

    await waitFor(() => jobs.has(id))
    jobs.get(id)!.fail()
    jobs.delete(id)
    await waitFor(async () => (await statusOf(id)) === 'failed')

    const retryOk = await app.request(`/library/${id}/retry`, {
      method: 'POST',
      headers: headers(),
    })
    assert.equal(retryOk.status, 202)

    await waitFor(() => jobs.has(id))
    jobs.get(id)!.fail()
    jobs.delete(id)
    await waitFor(async () => (await statusOf(id)) === 'failed')

    objects.delete(r2Key)
    const retryMissing = await app.request(`/library/${id}/retry`, {
      method: 'POST',
      headers: headers(),
    })
    assert.equal(retryMissing.status, 409)
    assert.equal(await statusOf(id), 'failed')

    const reuploaded = await uploadPdf('r2-lifecycle')
    assert.equal(reuploaded.outcome, 'queued')
    assert.equal(objects.has(r2Key), true)

    await waitFor(() => jobs.has(id))
    await library.replaceDocumentContent({
      documentId: id,
      pages: [{ documentId: id, page: 1, text: 'Pasal 1', ocr: false }],
      passages: [
        {
          id: `${id}:0`,
          documentId: id,
          index: 0,
          heading: 'Pasal 1',
          text: 'Ketentuan zonasi R2.',
          pageStart: 1,
          pageEnd: 1,
        },
      ],
    })
    await jobs.get(id)!.finish()
    jobs.delete(id)
    await waitFor(async () => (await statusOf(id)) === 'ready')

    let rowAndObjectPresentDuringVectorDelete = false
    onDeletePassages = async (passageIds) => {
      assert.deepEqual(passageIds, [`${id}:0`])
      rowAndObjectPresentDuringVectorDelete =
        Boolean(await library.findDocument(id)) && objects.has(r2Key)
    }

    try {
      const deleted = await app.request(`/library/${id}`, {
        method: 'DELETE',
        headers: headers(),
      })
      assert.equal(deleted.status, 200)
    } finally {
      onDeletePassages = null
    }

    assert.equal(rowAndObjectPresentDuringVectorDelete, true)
    assert.equal(await library.findDocument(id), null)
    assert.equal(objects.has(r2Key), false)
  })
})
