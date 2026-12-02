import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { createDb, schema } from '@plano/db'
import { eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createDocumentsRouter } from './router'

type DocumentBody = {
  id: string
  title: string
  content: string
  createdAt: string
  updatedAt: string
}

type DocumentSummaryBody = Omit<DocumentBody, 'content'>

describe('documents router', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const analystA = randomUUID()
  const analystB = randomUUID()
  const app = new Hono().route(
    '/documents',
    createDocumentsRouter({
      db,
      getSession: async (headers) => {
        const analystId = headers.get('x-test-analyst')

        if (!analystId) {
          return null
        }

        return { user: { id: analystId } }
      },
    }),
  )

  function request(analystId: string | null, method: string, path: string, body?: unknown) {
    const headers = new Headers({ 'content-type': 'application/json' })

    if (analystId) {
      headers.set('x-test-analyst', analystId)
    }

    return app.request(path, { method, headers, body: JSON.stringify(body) })
  }

  async function create(analystId: string, body: unknown) {
    const response = await request(analystId, 'POST', '/documents', body)

    assert.equal(response.status, 201)

    return ((await response.json()) as { document: DocumentBody }).document
  }

  async function list(analystId: string) {
    const response = await request(analystId, 'GET', '/documents')

    assert.equal(response.status, 200)

    return ((await response.json()) as { documents: DocumentSummaryBody[] }).documents
  }

  const libraryDocumentId = randomUUID()

  before(async () => {
    await db.insert(schema.user).values([
      { id: analystA, name: 'Analyst A', email: `${analystA}@test.plano` },
      { id: analystB, name: 'Analyst B', email: `${analystB}@test.plano` },
    ])
  })

  after(async () => {
    await db.delete(schema.document).where(eq(schema.document.id, libraryDocumentId))
    await db.delete(schema.user).where(inArray(schema.user.id, [analystA, analystB]))
    await db.$client.end()
  })

  it('rejects every route without a session', async () => {
    const id = randomUUID()
    const responses = await Promise.all([
      request(null, 'GET', '/documents'),
      request(null, 'POST', '/documents', { title: 'Plan' }),
      request(null, 'GET', `/documents/${id}`),
      request(null, 'PATCH', `/documents/${id}`, { title: 'Plan' }),
      request(null, 'DELETE', `/documents/${id}`),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [401, 401, 401, 401, 401],
    )
  })

  it('creates a trimmed document with empty content and reads it back', async () => {
    const document = await create(analystA, { title: '  Kajian RTRW  ' })

    assert.equal(document.title, 'Kajian RTRW')
    assert.equal(document.content, '')

    const response = await request(analystA, 'GET', `/documents/${document.id}`)

    assert.equal(response.status, 200)
    assert.deepEqual(((await response.json()) as { document: DocumentBody }).document, document)
    assert.ok((await list(analystA)).some((listed) => listed.id === document.id))
  })

  it('allows duplicate titles as separate documents', async () => {
    const first = await create(analystA, { title: 'Duplicate', content: 'one' })
    const second = await create(analystA, { title: 'Duplicate', content: 'two' })

    assert.notEqual(first.id, second.id)
  })

  it('rejects invalid input with 400', async () => {
    const document = await create(analystA, { title: 'Valid' })
    const responses = await Promise.all([
      request(analystA, 'POST', '/documents', { title: '   ' }),
      request(analystA, 'POST', '/documents', { title: 'x'.repeat(201) }),
      request(analystA, 'POST', '/documents', { content: 'no title' }),
      request(analystA, 'PATCH', `/documents/${document.id}`, {}),
      request(analystA, 'PATCH', `/documents/${document.id}`, { title: '  ' }),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [400, 400, 400, 400, 400],
    )
  })

  it('updates fields, advances updatedAt, and moves the document to the top', async () => {
    const older = await create(analystA, { title: 'Older', content: 'draft' })
    const newer = await create(analystA, { title: 'Newer' })

    assert.equal((await list(analystA))[0].id, newer.id)

    const response = await request(analystA, 'PATCH', `/documents/${older.id}`, {
      content: 'revised',
    })

    assert.equal(response.status, 200)

    const updated = ((await response.json()) as { document: DocumentBody }).document

    assert.equal(updated.title, 'Older')
    assert.equal(updated.content, 'revised')
    assert.ok(new Date(updated.updatedAt) > new Date(older.updatedAt))

    const [top] = await list(analystA)

    assert.equal(top.id, older.id)

    const renamed = await request(analystA, 'PATCH', `/documents/${older.id}`, {
      title: '  Renamed  ',
    })
    const titled = ((await renamed.json()) as { document: DocumentBody }).document

    assert.equal(renamed.status, 200)
    assert.equal(titled.title, 'Renamed')
    assert.equal(titled.content, 'revised')
    assert.ok(new Date(titled.updatedAt) > new Date(updated.updatedAt))

    const both = await request(analystA, 'PATCH', `/documents/${older.id}`, {
      title: 'Final',
      content: 'final body',
    })

    assert.equal(both.status, 200)

    const reread = await request(analystA, 'GET', `/documents/${older.id}`)
    const stored = ((await reread.json()) as { document: DocumentBody }).document

    assert.equal(stored.title, 'Final')
    assert.equal(stored.content, 'final body')
    assert.ok(new Date(stored.updatedAt) > new Date(titled.updatedAt))
  })

  it('lists summaries without content, newest update first', async () => {
    const older = await create(analystB, { title: 'Summary older', content: 'long body' })
    const newer = await create(analystB, { title: 'Summary newer', content: 'other body' })

    await request(analystB, 'PATCH', `/documents/${older.id}`, { content: 'edited body' })

    const summaries = await list(analystB)

    assert.equal(summaries[0].id, older.id)

    for (const summary of summaries) {
      assert.deepEqual(Object.keys(summary).sort(), ['createdAt', 'id', 'title', 'updatedAt'])
    }

    const updatedAts = summaries.map((summary) => Date.parse(summary.updatedAt))

    assert.deepEqual(
      updatedAts,
      [...updatedAts].sort((a, b) => b - a),
    )

    const summary = summaries.find((listed) => listed.id === newer.id)

    assert.deepEqual(summary, {
      id: newer.id,
      title: newer.title,
      createdAt: newer.createdAt,
      updatedAt: newer.updatedAt,
    })
  })

  it('hides one Analyst’s documents from another', async () => {
    const document = await create(analystA, { title: 'Private analysis' })
    const responses = await Promise.all([
      request(analystB, 'GET', `/documents/${document.id}`),
      request(analystB, 'PATCH', `/documents/${document.id}`, { title: 'Taken' }),
      request(analystB, 'DELETE', `/documents/${document.id}`),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [404, 404, 404],
    )
    assert.ok((await list(analystB)).every((listed) => listed.id !== document.id))

    const unchanged = await request(analystA, 'GET', `/documents/${document.id}`)

    assert.equal(
      ((await unchanged.json()) as { document: DocumentBody }).document.title,
      'Private analysis',
    )
  })

  it('hard-deletes a document so it is gone from reads and the list', async () => {
    const document = await create(analystA, { title: 'Disposable' })
    const response = await request(analystA, 'DELETE', `/documents/${document.id}`)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { deleted: true, id: document.id })

    const [read, again] = await Promise.all([
      request(analystA, 'GET', `/documents/${document.id}`),
      request(analystA, 'DELETE', `/documents/${document.id}`),
    ])

    assert.equal(read.status, 404)
    assert.equal(again.status, 404)
    assert.ok((await list(analystA)).every((listed) => listed.id !== document.id))
  })

  it('leaves Library documents untouched when deleting an Analysis Document', async () => {
    const document = await create(analystA, { title: 'Kajian zonasi' })

    await db.insert(schema.document).values({
      id: libraryDocumentId,
      analystId: analystA,
      title: 'Perda RTRW',
      type: 'perda',
      area: 'Surabaya',
      fileHash: libraryDocumentId,
      storageUri: 'file:///tmp/perda.pdf',
      pageCount: 1,
      indexedAt: new Date(),
    })

    const libraryDelete = await request(analystA, 'DELETE', `/documents/${libraryDocumentId}`)

    assert.equal(libraryDelete.status, 404)

    const response = await request(analystA, 'DELETE', `/documents/${document.id}`)

    assert.equal(response.status, 200)

    const library = await db
      .select({ id: schema.document.id })
      .from(schema.document)
      .where(eq(schema.document.id, libraryDocumentId))

    assert.equal(library.length, 1)
  })
})
