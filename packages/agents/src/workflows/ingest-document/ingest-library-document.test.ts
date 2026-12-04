import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { after, before, describe, it } from 'node:test'
import { createDb, createLibraryStore, type Db, type LibraryStore } from '@plano/db'
import type { FileStore } from '@plano/shared'
import {
  fakeEmbeddingModel,
  fakeEnricher,
  OCR_DATA_DIR,
  qdrantRest,
  textPdf,
} from '../../test-helpers'
import { deleteLibraryPassages, updateLibraryDocumentTitle } from '../../utils/qdrant'
import { ingestLibraryDocument } from './index'

describe('ingestLibraryDocument', () => {
  const analystId = randomUUID()
  const collectionName = `plano-test-library-${randomUUID()}`
  const embeddingModel = fakeEmbeddingModel()
  const enricher = fakeEnricher({ topics: ['substansi_teknis'], tags: ['kdb'] })
  let db: Db
  let library: LibraryStore
  let storageDir: string

  const options = () => ({ library, ocrDataDir: OCR_DATA_DIR, collectionName, enricher })

  const pointsOf = async (documentId: string) => {
    const { points } = await qdrantRest('POST', `/collections/${collectionName}/points/scroll`, {
      filter: { must: [{ key: 'documentId', match: { value: documentId } }] },
      limit: 1000,
      with_payload: true,
      with_vector: false,
    })

    return points as { payload: Record<string, unknown> }[]
  }

  async function insertIngesting(pages: string[][]) {
    const id = randomUUID()
    const path = join(storageDir, `${id}.pdf`)
    await writeFile(path, textPdf(pages))
    await library.insertDocument({
      id,
      analystId,
      title: 'Perda Uji Unggah',
      type: 'Dokumen',
      area: 'Kota Surabaya',
      confirmed: true,
      fileHash: id,
      storageUri: pathToFileURL(path).href,
      pageCount: 0,
      ingestStatus: 'ingesting',
    })

    return id
  }

  const rowOf = async (id: string) =>
    (await library.listDocuments(analystId)).find((row) => row.id === id)

  before(async () => {
    db = createDb(process.env.DATABASE_URL!)
    library = createLibraryStore(db)
    storageDir = await mkdtemp(join(tmpdir(), 'plano-library-'))
  })

  after(async () => {
    await db.$client`delete from "document" where "analystId" = ${analystId}`
    await qdrantRest('DELETE', `/collections/${collectionName}`).catch(() => {})
    await db.$client.end()
    await rm(storageDir, { recursive: true, force: true })
  })

  it('fills an ingesting row with its pages and Passages, indexes them as that Analyst, and marks it ready', async () => {
    const id = await insertIngesting([
      ['Pasal 1', 'Ketentuan umum zonasi.'],
      ['Pasal 2', 'Koefisien dasar bangunan paling tinggi 60 persen.'],
    ])

    const result = await ingestLibraryDocument(id, { ...options(), embeddingModel })

    const row = await rowOf(id)
    assert.equal(row?.ingestStatus, 'ready')
    assert.equal(row?.ingestError, null)
    assert.equal(row?.pageCount, 2)
    assert.equal(result.pageCount, 2)

    const passageIds = await library.findPassageIds(id)
    assert.equal(passageIds.length, result.passageCount)
    assert.ok(result.passageCount >= 2)

    const points = await pointsOf(id)
    assert.equal(points.length, result.passageCount)
    assert.ok(points.every((point) => point.payload.analystId === analystId))
    assert.ok(points.every((point) => point.payload.title === 'Perda Uji Unggah'))
  })

  it('leaves one set of pages, Passages, and points when a failed run is run again', async () => {
    const id = await insertIngesting([
      ['Pasal 1', 'Aturan sempadan sungai.'],
      ['Pasal 2', 'Aturan sempadan pantai.'],
    ])

    await assert.rejects(
      ingestLibraryDocument(id, {
        ...options(),
        embeddingModel: fakeEmbeddingModel({ fail: true }),
      }),
      /Embedding failed/,
    )
    assert.equal((await rowOf(id))?.ingestStatus, 'ingesting')

    const result = await ingestLibraryDocument(id, { ...options(), embeddingModel })

    assert.equal((await rowOf(id))?.ingestStatus, 'ready')
    assert.equal((await library.findPassageIds(id)).length, result.passageCount)
    assert.equal((await pointsOf(id)).length, result.passageCount)
  })

  it('aborts cleanly without writing Qdrant points when cancelled during enrichment', async () => {
    const id = await insertIngesting([
      ['Pasal 1', 'Ketentuan umum zonasi.'],
      ['Pasal 2', 'Ketentuan intensitas bangunan.'],
    ])
    const controller = new AbortController()

    await assert.rejects(
      ingestLibraryDocument(id, {
        ...options(),
        embeddingModel,
        signal: controller.signal,
        enricher: async (passages) => {
          controller.abort()

          return passages.map((passage) => ({
            index: passage.index,
            topics: ['substansi_teknis'],
            tags: ['kdb'],
          }))
        },
      }),
    )

    assert.equal((await library.findPassageIds(id)).length, 0)
    assert.equal((await pointsOf(id)).length, 0)
    assert.equal((await rowOf(id))?.ingestStatus, 'ingesting')
  })

  it('updates Qdrant payload titles and deletes passage points cleanly', async () => {
    const id = await insertIngesting([['Pasal 1', 'Aturan tata ruang wilayah.']])
    await ingestLibraryDocument(id, { ...options(), embeddingModel })

    await updateLibraryDocumentTitle(id, 'Perda RTRW Surabaya Baru', { collectionName })

    const updatedPoints = await pointsOf(id)
    assert.ok(updatedPoints.length > 0)
    assert.ok(updatedPoints.every((point) => point.payload.title === 'Perda RTRW Surabaya Baru'))

    const passageIds = await library.findPassageIds(id)
    await deleteLibraryPassages(passageIds, { collectionName })

    assert.equal((await pointsOf(id)).length, 0)
  })

  it('ingests a document from an r2:// URI via an injected FileStore without touching local disk', async () => {
    const id = randomUUID()
    const storageUri = `r2://plano-test/library/${id}.pdf`
    const pdfBytes = textPdf([
      ['Pasal 1', 'Ketentuan umum zonasi dari R2.'],
      ['Pasal 2', 'Koefisien lantai bangunan paling tinggi 300 persen.'],
    ])
    const requestedUris: string[] = []
    const fileStore: FileStore = {
      put: async () => storageUri,
      get: async (uri) => {
        requestedUris.push(uri)

        if (uri !== storageUri) {
          throw new Error(`Unexpected URI: ${uri}`)
        }

        return new Uint8Array(pdfBytes.buffer, pdfBytes.byteOffset, pdfBytes.byteLength)
      },
      exists: async (uri) => uri === storageUri,
      delete: async () => {},
    }

    await library.insertDocument({
      id,
      analystId,
      title: 'Perda Uji R2',
      type: 'Dokumen',
      area: 'Kota Surabaya',
      confirmed: true,
      fileHash: id,
      storageUri,
      pageCount: 0,
      ingestStatus: 'ingesting',
    })

    const result = await ingestLibraryDocument(id, { ...options(), embeddingModel, fileStore })

    assert.deepEqual(requestedUris, [storageUri])
    assert.equal((await rowOf(id))?.ingestStatus, 'ready')
    assert.equal(result.pageCount, 2)
    assert.ok(result.passageCount >= 2)
    assert.equal((await pointsOf(id)).length, result.passageCount)
  })
})
