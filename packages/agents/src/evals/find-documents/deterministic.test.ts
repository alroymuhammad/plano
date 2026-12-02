import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { EvalCase } from '@anvia/core/evals'
import type { DocumentsResult } from '../../types'
import type { FindDocumentsExpected, FindDocumentsRun } from './cases'
import { deterministicMetrics } from './deterministic'

const signal = new AbortController().signal

function metricByName(name: string) {
  const metric = deterministicMetrics.find((m) => m.name === name)

  assert.ok(metric, `expected metric ${name}`)

  return metric
}

function makeCase(expected: FindDocumentsExpected): EvalCase<string, FindDocumentsExpected> {
  return {
    id: 'test-case',
    input: 'dokumen terkait izin pembangunan di Surabaya',
    expected,
  }
}

function makeResult(overrides: Partial<DocumentsResult> = {}): DocumentsResult {
  return {
    status: 'found',
    message: null,
    levels: [],
    notFound: [],
    documents: [],
    ...overrides,
  }
}

function makeRun(overrides: Partial<FindDocumentsRun> = {}): FindDocumentsRun {
  return {
    error: null,
    output: makeResult(),
    found: '',
    ...overrides,
  }
}

function metricArgs(testCase: EvalCase<string, FindDocumentsExpected>, output: FindDocumentsRun) {
  return { suiteName: 'find-documents', case: testCase, output, signal }
}

describe('find-documents deterministic metrics', () => {
  it('registers only status, anchors, url-in-source, and same-region', () => {
    assert.deepEqual(
      deterministicMetrics.map((m) => m.name),
      ['status', 'anchors', 'url-in-source', 'same-region'],
    )
  })

  describe('status', () => {
    const metric = metricByName('status')

    it('passes when there is no error and status matches expected', async () => {
      const outcome = await metric.evaluate(
        metricArgs(
          makeCase({ status: 'found' }),
          makeRun({ output: makeResult({ status: 'found' }) }),
        ),
      )

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when the run recorded an error', async () => {
      const outcome = await metric.evaluate(
        metricArgs(makeCase({ status: 'found' }), makeRun({ error: 'timeout' })),
      )

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /timeout/)
    })

    it('fails when actual status differs from expected', async () => {
      const outcome = await metric.evaluate(
        metricArgs(
          makeCase({ status: 'out_of_scope' }),
          makeRun({ output: makeResult({ status: 'found' }) }),
        ),
      )

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /expected out_of_scope, got found/)
    })
  })

  describe('anchors', () => {
    const metric = metricByName('anchors')

    it('passes when all expected anchors appear in returned documents', async () => {
      const testCase = makeCase({
        status: 'found',
        anchors: [
          { type: 'PP', number: '16', year: '2021' },
          { type: 'Perda', number: '3', year: '2025' },
        ],
      })
      const output = makeRun({
        output: makeResult({
          documents: [
            {
              title: 'Peraturan Pemerintah Nomor 16 Tahun 2021 tentang Bangunan Gedung',
              level: 'national',
              url: 'https://peraturan.bpk.go.id/Details/161846/pp-no-16-tahun-2021',
              pdfUrl: null,
              relevance: 'Mengatur PBG dan SLF secara nasional.',
            },
            {
              title: 'Perda Kota Surabaya No. 3 Tahun 2025 tentang RTRW',
              level: 'city',
              url: 'https://jdih.surabaya.go.id/perda-3-2025',
              pdfUrl: null,
              relevance: 'Mengatur tata ruang Kota Surabaya.',
            },
          ],
        }),
      })

      const outcome = await metric.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when an expected anchor is missing', async () => {
      const testCase = makeCase({
        status: 'found',
        anchors: [{ type: 'Perda', number: '3', year: '2025' }],
      })

      const outcome = await metric.evaluate(metricArgs(testCase, makeRun()))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /missing Perda 3\/2025/)
    })
  })

  describe('url-in-source', () => {
    const metric = metricByName('url-in-source')

    it('passes when every document url and pdfUrl appears in search output', async () => {
      const url = 'https://peraturan.bpk.go.id/Details/161846/pp-no-16-tahun-2021'
      const pdfUrl = 'https://peraturan.bpk.go.id/Download/161846/PP%2016%20Tahun%202021.pdf'
      const output = makeRun({
        found: `Source: ${url}\nPDF: ${pdfUrl}`,
        output: makeResult({
          documents: [
            {
              title: 'PP 16 Tahun 2021',
              level: 'national',
              url,
              pdfUrl,
              relevance: 'Aturan PBG nasional.',
            },
          ],
        }),
      })

      const outcome = await metric.evaluate(metricArgs(makeCase({ status: 'found' }), output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when a document url was not in search output', async () => {
      const output = makeRun({
        found: 'https://peraturan.bpk.go.id/Details/161846/pp-no-16-tahun-2021',
        output: makeResult({
          documents: [
            {
              title: 'PP 16 Tahun 2021',
              level: 'national',
              url: 'https://example.com/fabricated',
              pdfUrl: null,
              relevance: 'Aturan PBG nasional.',
            },
          ],
        }),
      })

      const outcome = await metric.evaluate(metricArgs(makeCase({ status: 'found' }), output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /not in search results/)
    })
  })

  describe('same-region', () => {
    const metric = metricByName('same-region')

    it('passes for Surabaya city, Jawa Timur province, and national documents', async () => {
      const output = makeRun({
        output: makeResult({
          documents: [
            {
              title: 'PP Nomor 16 Tahun 2021',
              level: 'national',
              url: null,
              pdfUrl: null,
              relevance: 'Nasional.',
            },
            {
              title: 'Perda Provinsi Jawa Timur Nomor 5 Tahun 2012',
              level: 'province',
              url: null,
              pdfUrl: null,
              relevance: 'Provinsi.',
            },
            {
              title: 'Perda Kota Surabaya Nomor 3 Tahun 2025',
              level: 'city',
              url: null,
              pdfUrl: null,
              relevance: 'Kota.',
            },
          ],
        }),
      })

      const outcome = await metric.evaluate(metricArgs(makeCase({ status: 'found' }), output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when a city document is from another city', async () => {
      const output = makeRun({
        output: makeResult({
          documents: [
            {
              title: 'Perda Kabupaten Sidoarjo Nomor 6 Tahun 2009',
              level: 'city',
              url: null,
              pdfUrl: null,
              relevance: 'Sidoarjo.',
            },
          ],
        }),
      })

      const outcome = await metric.evaluate(metricArgs(makeCase({ status: 'found' }), output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /city document not from the region/)
    })
  })
})
