import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, before, describe, it } from 'node:test'
import { createDb, createLibraryStore, schema } from '@plano/db'
import { eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createLibraryRouter } from './router'
import { createIngestionRunner, recoverInterruptedIngestions } from './service'

type LibraryDocumentBody = {
  id: string
  title: string
  ingestStatus: 'ingesting' | 'ready' | 'failed'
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
  const runner = createIngestionRunner({
    library,
    ingest: (documentId, signal) =>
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
            await library.markIndexed(documentId)
            resolve()
          },
          fail: () => {
            signal.removeEventListener('abort', onAbort)
            reject(new Error('Ingest failed (test)'))
          },
        })
      }),
  })
  let storageDir: string
  let app: Hono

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
    app = new Hono().route(
      '/library',
      createLibraryRouter({
        db,
        storageDir,
        runner,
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
      }),
    )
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

    assert.ok((await recoverInterruptedIngestions(library)) >= 1)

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

  it('marks an ingesting document failed when Qdrant deletion returns 503', async () => {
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
    assert.equal(item?.ingestStatus, 'failed')
    assert.match(item?.ingestError ?? '', /Delete didn’t finish/)
  })
})
