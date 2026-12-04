import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { SelectedDocument } from '../../types'
import { readableUrls, readDocument } from './extract'

const DETAIL = 'https://jdih.surabaya.go.id/peraturan/123'
const DOWNLOAD = 'https://jdih.surabaya.go.id/peraturan/download/123'

const doc: SelectedDocument = {
  title: 'Perwali Kota Surabaya 89/2024',
  level: 'city',
  url: DETAIL,
  pdfUrl: null,
  topic: 'garis sempadan bangunan rumah tinggal',
}

describe('readableUrls', () => {
  it('tries the pdf, then the JDIH Surabaya download page, then the detail page', () => {
    const pdfUrl = 'https://example.go.id/perwali-89-2024.pdf'

    assert.deepEqual(readableUrls({ ...doc, pdfUrl }), [pdfUrl, DOWNLOAD, DETAIL])
  })

  it('keeps other detail pages as they are', () => {
    const url = 'https://peraturan.bpk.go.id/Details/123'

    assert.deepEqual(readableUrls({ ...doc, url }), [url])
  })
})

describe('readDocument', () => {
  it('reads the full text from the first readable URL with the topic as the query', async () => {
    let call: { urls: string[]; query: string } | undefined
    const evidence = await readDocument(doc, async (urls, query) => {
      call = { urls, query }
      return {
        results: [
          { url: DETAIL, rawContent: 'abstrak' },
          { url: DOWNLOAD, rawContent: 'Pasal 12 GSB rumah tinggal' },
        ],
      }
    })

    assert.deepEqual(call, { urls: [DOWNLOAD, DETAIL], query: doc.topic })
    assert.equal(evidence.read, 'full_text')
    assert.equal(evidence.readUrl, DOWNLOAD)
    assert.equal(evidence.passages, 'Pasal 12 GSB rumah tinggal')
  })

  it('flags a detail page read as detail_page', async () => {
    const evidence = await readDocument(doc, async () => ({
      results: [{ url: DETAIL, rawContent: 'abstrak' }],
    }))

    assert.equal(evidence.read, 'detail_page')
  })

  it('marks the document unreadable when extract fails', async () => {
    const evidence = await readDocument(doc, async () => {
      throw new Error('extract down')
    })

    assert.equal(evidence.read, 'unreadable')
    assert.equal(evidence.passages, '')
  })
})
