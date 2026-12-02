import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { createDb, createLibraryStore, type Db, type LibraryStore } from '@plano/db'
import type { IngestDocumentInput, IngestDocumentResult } from '../../types'
import { ingestDocument } from '../../workflows/ingest-document'
import {
  fakeEmbeddingModel,
  fakeEnricher,
  OCR_DATA_DIR,
  qdrantRest,
  textPdf,
} from '../../test-helpers'
import { createSearchLibraryTool } from './index'

function twoPageOrdinance(version: string) {
  return textPdf([
    [
      'BAB I',
      'KETENTUAN UMUM',
      'Pasal 1',
      'Perda No. 8 Tahun 2018 berlaku di Kota Uji sesuai ayat (3).',
      'Pasal 2',
      'Jangka waktu perencanaan tata ruang adalah 20 tahun, dari tahun 2025 sampai tahun 2045.',
    ],
    [
      'Peninjauan kembali dilakukan setiap 5 tahun sekali.',
      'Pasal 3',
      'Peta wilayah perencanaan ditetapkan dalam lampiran.',
      'Pasal 4',
      'Tujuan penataan ruang adalah ruang yang aman dan produktif.',
      'Pasal 5',
      'Kebijakan penataan ruang mengacu pada rencana nasional.',
      'Pasal 6',
      'Strategi penataan ruang dilaksanakan secara bertahap.',
      'Pasal 7',
      'Ketentuan lebih lanjut diatur dengan Peraturan Bupati.',
      'Pasal 8',
      `Naskah ${version}.`,
    ],
  ])
}

const METADATA = {
  title: 'Perda Uji 9/2025',
  type: 'Perda',
  number: '9',
  year: 2025,
  area: 'Kota Uji',
}

describe('searchLibrary', () => {
  const analystId = randomUUID()
  const otherAnalystId = randomUUID()
  const collectionName = `plano-test-search-${randomUUID()}`
  const embeddingModel = fakeEmbeddingModel()
  const enricher = fakeEnricher({
    topics: ['ketentuan_umum', 'substansi_teknis'],
    tags: ['tata ruang', 'perda'],
  })
  const tool = createSearchLibraryTool(analystId, { embeddingModel, collectionName })
  let db: Db
  let library: LibraryStore
  let sourceDir: string
  let storageDir: string
  let own: IngestDocumentResult
  let second: IngestDocumentResult
  let superseded: IngestDocumentResult
  let unconfirmed: IngestDocumentResult
  let other: IngestDocumentResult
  let pasal1Id: string
  let pasal2Id: string
  let query: string

  const ingest = (analyst: string, path: string, card: Partial<IngestDocumentInput> = {}) =>
    ingestDocument(
      { path, ...METADATA, ...card },
      {
        library,
        analystId: analyst,
        storageDir,
        ocrDataDir: OCR_DATA_DIR,
        collectionName,
        embeddingModel,
        enricher,
      },
    )

  const passagesOf = (documentId: string) =>
    db.query.passage.findMany({
      where: (t, { eq }) => eq(t.documentId, documentId),
      orderBy: (t, { asc }) => [asc(t.index)],
    })

  const pagesOf = (documentId: string) =>
    db.query.documentPage.findMany({
      where: (t, { eq }) => eq(t.documentId, documentId),
      orderBy: (t, { asc }) => [asc(t.page)],
    })

  before(async () => {
    const url = process.env.DATABASE_URL

    if (!url) throw new Error('Set DATABASE_URL in .env (see .env.example) to run these tests')

    db = createDb(url)
    library = createLibraryStore(db)
    sourceDir = await mkdtemp(join(tmpdir(), 'plano-search-src-'))
    storageDir = await mkdtemp(join(tmpdir(), 'plano-search-'))

    const write = async (name: string, version: string) => {
      const path = join(sourceDir, name)

      await writeFile(path, twoPageOrdinance(version))
      return path
    }

    own = await ingest(analystId, await write('own.pdf', 'A'))
    second = await ingest(analystId, await write('second.pdf', 'B'))
    superseded = await ingest(analystId, await write('superseded.pdf', 'C'), {
      status: 'superseded',
    })
    unconfirmed = await ingest(analystId, await write('unconfirmed.pdf', 'D'))
    await db.$client`update "document" set "confirmed" = false where "id" = ${unconfirmed.documentId}`
    await qdrantRest('POST', `/collections/${collectionName}/points/payload?wait=true`, {
      payload: { confirmed: false },
      filter: { must: [{ key: 'documentId', match: { value: unconfirmed.documentId } }] },
    })
    other = await ingest(otherAnalystId, await write('other.pdf', 'A'))

    const [pasal1] = (await passagesOf(own.documentId)).filter((passage) =>
      passage.text.startsWith('Pasal 1\n'),
    )
    const [pasal2] = (await passagesOf(own.documentId)).filter((passage) =>
      passage.text.startsWith('Pasal 2\n'),
    )
    pasal1Id = pasal1.id
    pasal2Id = pasal2.id
    query = `${pasal2.heading}\n${pasal2.text}\nTopik: ketentuan_umum, substansi_teknis\nTag: tata ruang, perda`
  })

  after(async () => {
    await db.$client`delete from "document" where "analystId" = any(${[analystId, otherAnalystId]})`
    await qdrantRest('DELETE', `/collections/${collectionName}`)
    await db.$client.end()
    await rm(sourceDir, { recursive: true, force: true })
    await rm(storageDir, { recursive: true, force: true })
  })

  it('returns the Passage with its document, pages, and heading', async () => {
    const results = await tool.call({ query, topK: 20 })

    assert.ok(Array.isArray(results))

    const hit = results.find((result) => result.passageId === pasal2Id)

    assert.ok(hit, 'Pasal 2 is not in the results')
    assert.deepEqual(hit.document, {
      id: own.documentId,
      title: METADATA.title,
      type: 'Perda',
      number: '9',
      year: 2025,
    })
    assert.equal(hit.pageStart, 1)
    assert.equal(hit.pageEnd, 2)
    assert.equal(hit.heading, `${METADATA.title} › BAB I KETENTUAN UMUM › Pasal 2`)
    assert.ok(hit.score > 0.99, `an exact match should score about 1, got ${hit.score}`)
  })

  it('gives the model the Passage as sentences, without its heading, trailing enrichment lines, or a full quote', async () => {
    const results = await tool.call({ query, documentIds: [own.documentId], topK: 20 })

    assert.ok(Array.isArray(results))

    const hit = results.find((result) => result.passageId === pasal2Id)

    assert.ok(hit, 'Pasal 2 is not in the results')
    assert.ok(!('quote' in hit), 'the full quote is left out of the model output')
    assert.deepEqual(
      hit.sentences.map((sentence) => sentence.text),
      [
        'Pasal 2',
        'Jangka waktu perencanaan tata ruang adalah 20 tahun, dari tahun 2025 sampai tahun 2045.',
        'Peninjauan kembali dilakukan setiap 5 tahun sekali.',
      ],
    )
    assert.ok(!hit.sentences.some((sentence) => /^(Topik|Tag):/.test(sentence.text)))
  })

  it('splits each Passage into numbered sentences that keep "No." and "ayat (3)" intact', async () => {
    const results = await tool.call({ query, documentIds: [own.documentId], topK: 20 })

    assert.ok(Array.isArray(results))

    const hit = results.find((result) => result.passageId === pasal1Id)

    assert.ok(hit, 'Pasal 1 is not in the results')
    assert.deepEqual(
      hit.sentences.map((sentence) => sentence.index),
      hit.sentences.map((_, index) => index + 1),
    )
    assert.ok(
      hit.sentences.some(
        (sentence) =>
          sentence.text === 'Perda No. 8 Tahun 2018 berlaku di Kota Uji sesuai ayat (3).',
      ),
      JSON.stringify(hit.sentences),
    )
  })

  it('quotes only verbatim text from the pages each result cites', async () => {
    const results = await tool.call({ query, topK: 20 })

    assert.ok(Array.isArray(results))

    const passages = [
      ...(await passagesOf(own.documentId)),
      ...(await passagesOf(second.documentId)),
    ]

    assert.ok(results.length > 0)
    for (const result of results) {
      const passage = passages.find((row) => row.id === result.passageId)
      assert.ok(passage, `${result.passageId} is not a Passage of the Analyst's documents`)

      const cited = (await pagesOf(passage.documentId))
        .filter((page) => page.page >= result.pageStart && page.page <= result.pageEnd)
        .map((page) => page.text)
        .join('\n')

      for (const sentence of result.sentences) {
        assert.ok(cited.includes(sentence.text), `${result.passageId} is not in its cited pages`)
      }
    }
  })

  it('never returns a Passage of another Analyst, an unconfirmed document, or a superseded one, even when its text matches exactly', async () => {
    const results = await tool.call({ query, topK: 20 })

    assert.ok(Array.isArray(results))

    const eligible = [
      ...(await passagesOf(own.documentId)),
      ...(await passagesOf(second.documentId)),
    ].map((passage) => passage.id)

    assert.deepEqual(results.map((result) => result.passageId).sort(), eligible.sort())
  })

  it('limits results to the documentIds given', async () => {
    const results = await tool.call({ query, documentIds: [second.documentId], topK: 20 })

    assert.ok(Array.isArray(results))

    const ids = (await passagesOf(second.documentId)).map((passage) => passage.id)

    assert.deepEqual(results.map((result) => result.passageId).sort(), ids.sort())
  })

  it('returns nothing when documentIds name a document of another Analyst or an ineligible one', async () => {
    const results = await tool.call({
      query,
      documentIds: [other.documentId, superseded.documentId, unconfirmed.documentId],
      topK: 20,
    })

    assert.deepEqual(results, [])
  })

  it('hard-clamps results to the scope documentIds even when the model asks for others', async () => {
    const scopedTool = createSearchLibraryTool(analystId, {
      embeddingModel,
      collectionName,
      scope: {
        documentIds: [second.documentId],
        mentionedDocuments: [
          {
            id: second.documentId,
            title: 'Perda Kedua',
            type: 'Perda',
            number: null,
            year: null,
            area: 'Kota Surabaya',
          },
        ],
      },
    })
    const secondIds = (await passagesOf(second.documentId)).map((passage) => passage.id).sort()

    for (const documentIds of [undefined, [own.documentId], [own.documentId, second.documentId]]) {
      const results = await scopedTool.call({ query, documentIds, topK: 20 })

      assert.ok(Array.isArray(results))
      assert.deepEqual(results.map((result) => result.passageId).sort(), secondIds)
    }
  })

  it('tells the model which Library Documents a mention scope covers', async () => {
    const scopedTool = createSearchLibraryTool(analystId, {
      scope: {
        documentIds: [second.documentId],
        mentionedDocuments: [
          {
            id: second.documentId,
            title: 'Perda Kedua',
            type: 'Perda',
            number: null,
            year: null,
            area: 'Kota Surabaya',
          },
        ],
      },
    })
    const definition = await scopedTool.definition('')

    assert.match(definition.description, /"Perda Kedua"/)
    assert.match(definition.description, /without asking about Area or period/)
  })

  it('returns nothing without searching when the allowlist is empty', async () => {
    const emptyTool = createSearchLibraryTool(analystId, {
      embeddingModel: fakeEmbeddingModel({ fail: true }),
      collectionName,
      scope: { documentIds: [], mentionedDocuments: [] },
    })

    assert.deepEqual(await emptyTool.call({ query }), [])
  })

  it('limits a broad search to the allowlist of ready documents', async () => {
    const allowlistTool = createSearchLibraryTool(analystId, {
      embeddingModel,
      collectionName,
      scope: { documentIds: [own.documentId], mentionedDocuments: [] },
    })
    const results = await allowlistTool.call({ query, topK: 20 })
    const ownIds = (await passagesOf(own.documentId)).map((passage) => passage.id).sort()

    assert.ok(Array.isArray(results))
    assert.deepEqual(results.map((result) => result.passageId).sort(), ownIds)
  })

  it('numbers Passages with refs that stay fixed across the searches of one tool', async () => {
    const turnTool = createSearchLibraryTool(analystId, { embeddingModel, collectionName })
    const first = await turnTool.call({ query, documentIds: [own.documentId], topK: 3 })
    const second = await turnTool.call({ query, topK: 20 })

    assert.ok(Array.isArray(first) && Array.isArray(second))
    assert.deepEqual(
      first.map((result) => result.ref),
      [1, 2, 3],
    )

    for (const result of first) {
      assert.equal(second.find((hit) => hit.passageId === result.passageId)?.ref, result.ref)
    }

    const newRefs = second
      .filter((hit) => !first.some((result) => result.passageId === hit.passageId))
      .map((hit) => hit.ref)

    assert.deepEqual(
      newRefs,
      newRefs.map((_, index) => index + 4),
    )

    const freshTool = createSearchLibraryTool(analystId, { embeddingModel, collectionName })
    const fresh = await freshTool.call({ query, topK: 1 })

    assert.ok(Array.isArray(fresh))
    assert.equal(fresh[0].ref, 1)
  })

  it('tells the model to cite sentences as [ref.n] and to never write comma lists', async () => {
    const definition = await tool.definition('')

    assert.match(definition.description, /\[ref\.n\]/)
    assert.match(definition.description, /never as a comma list such as \[3,5\]/)
  })

  it('returns 8 Passages when topK is not given', async () => {
    const results = await tool.call({ query })

    assert.ok(Array.isArray(results))
    assert.equal(results.length, 8)
  })

  it('rejects a topK above 20', async () => {
    await assert.rejects(async () => tool.call({ query, topK: 21 }))
  })

  it('returns a structured unavailable error instead of throwing when search fails', async () => {
    const failingTool = createSearchLibraryTool(analystId, {
      embeddingModel: fakeEmbeddingModel({ fail: true }),
      collectionName,
    })
    const result = await failingTool.call({ query: 'KDB Surabaya' })

    assert.ok(!Array.isArray(result))
    assert.equal(result.error, 'LIBRARY_SEARCH_UNAVAILABLE')
    assert.match(result.message, /temporarily unavailable/i)
  })
})
