import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DocumentsResult } from '@plano/agents'
import { Hono } from 'hono'
import { createFindDocumentsRouter } from './router'
import type { EnrichedDocumentsResult } from './schema'
import type { RunFindDocuments } from './service'

type Document = DocumentsResult['documents'][number]

function document(title: string, url: string | null, pdfUrl: string | null = null): Document {
  return { title, level: 'city', url, pdfUrl, relevance: `${title} matters.` }
}

const levels: DocumentsResult['levels'] = [
  { level: 'national', needed: true, reason: 'National rules apply.' },
  { level: 'province', needed: false, reason: 'Province rules do not apply.' },
]

function found(documents: Document[]): DocumentsResult {
  return { status: 'found', message: null, levels, notFound: ['Perda 9 Tahun 2020'], documents }
}

type Frame = {
  event: string
  data: { stage?: string; message?: string; result?: EnrichedDocumentsResult }
}

function parseFrames(body: string): Frame[] {
  return body
    .split('\n\n')
    .filter(Boolean)
    .map((raw) => {
      const lines = raw.split('\n')
      const event = lines
        .find((line) => line.startsWith('event:'))!
        .slice(6)
        .trim()
      const data = lines
        .find((line) => line.startsWith('data:'))!
        .slice(5)
        .trim()

      return { event, data: JSON.parse(data) }
    })
}

function post(runFindDocuments: RunFindDocuments, body: unknown, init: RequestInit = {}) {
  const app = new Hono().route(
    '/find-documents',
    createFindDocumentsRouter({
      getSession: async (headers) =>
        headers.get('x-test-analyst') ? { user: { id: 'analyst' } } : null,
      runFindDocuments,
    }),
  )

  return app.request('/find-documents', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-analyst': 'analyst' },
    body: JSON.stringify(body),
    ...init,
  })
}

const unused: RunFindDocuments = async () => {
  throw new Error('should not run')
}

describe('find-documents router', () => {
  it('rejects a request without a session', async () => {
    const response = await post(unused, { prompt: 'rtrw' }, { headers: {} })

    assert.equal(response.status, 401)
  })

  it('rejects blank, whitespace-only and over-long prompts', async () => {
    const prompts = ['', '   \n', 'a'.repeat(501), undefined]

    for (const prompt of prompts) {
      const response = await post(unused, { prompt })

      assert.equal(response.status, 400, JSON.stringify(prompt))
    }
  })

  it('accepts a 500-character prompt and runs it trimmed', async () => {
    let received = ''
    const response = await post(
      async (prompt) => {
        received = prompt
        return found([])
      },
      { prompt: `  ${'a'.repeat(500)}  ` },
    )

    assert.equal(response.status, 200)
    assert.equal(received, 'a'.repeat(500))
  })

  it('streams one result with credibility and stable ranking', async () => {
    const response = await post(
      async () =>
        found([
          document('Open A', 'https://blog.example.com/a'),
          document('Gov A', 'https://dinas.surabaya.go.id/a'),
          document('Official A', 'https://jdih.surabaya.go.id/a'),
          document('Open B', null),
          document('Gov B', 'https://www.kemenkeu.go.id/b'),
          document('Official B', 'https://peraturan.bpk.go.id/b'),
          document('Mixed', 'https://blog.example.com/m', 'https://peraturan.go.id/m.pdf'),
          document('Not a URL', 'not a url'),
          document('Fake host', 'https://evilgo.id/p', 'https://peraturan.go.id.evil.com/p.pdf'),
          document('Unsafe', 'javascript:alert(1)', 'ftp://peraturan.go.id/p.pdf'),
          document('Trailing dot', 'https://peraturan.go.id./t'),
        ]),
      { prompt: 'izin PBG' },
    )
    const frames = parseFrames(await response.text())

    assert.equal(response.status, 200)
    assert.match(response.headers.get('content-type')!, /text\/event-stream/)
    assert.deepEqual(
      frames.map((frame) => frame.event),
      ['result'],
    )

    const result = frames[0].data.result!

    assert.deepEqual(
      result.documents.map((d) => [d.title, d.sourceCredibility]),
      [
        ['Official A', 'official'],
        ['Official B', 'official'],
        ['Mixed', 'official'],
        ['Trailing dot', 'official'],
        ['Gov A', 'government'],
        ['Gov B', 'government'],
        ['Open A', 'open_web'],
        ['Open B', 'open_web'],
        ['Not a URL', 'open_web'],
        ['Fake host', 'open_web'],
        ['Unsafe', 'open_web'],
      ],
    )

    const links = Object.fromEntries(result.documents.map((d) => [d.title, [d.url, d.pdfUrl]]))

    assert.deepEqual(links['Not a URL'], [null, null])
    assert.deepEqual(links['Unsafe'], [null, null])
    assert.deepEqual(links['Open B'], [null, null])
    assert.deepEqual(links['Official A'], ['https://jdih.surabaya.go.id/a', null])
    assert.deepEqual(result.levels, levels)
    assert.deepEqual(result.notFound, ['Perda 9 Tahun 2020'])
  })

  it('streams each stage in order before the result', async () => {
    const response = await post(
      async (_prompt, { onStage }) => {
        onStage('scope')
        onStage('clarify')
        await new Promise((resolve) => setTimeout(resolve, 5))
        onStage('plan')
        onStage('queries')
        await Promise.resolve()
        onStage('search')
        onStage('answer')

        return found([document('Official A', 'https://jdih.surabaya.go.id/a')])
      },
      { prompt: 'izin PBG' },
    )
    const frames = parseFrames(await response.text())

    assert.deepEqual(
      frames.map((frame) => [frame.event, frame.data.stage]),
      [
        ['stage', 'scope'],
        ['stage', 'clarify'],
        ['stage', 'plan'],
        ['stage', 'queries'],
        ['stage', 'search'],
        ['stage', 'answer'],
        ['result', undefined],
      ],
    )
    assert.equal(frames[6].data.result!.documents[0].sourceCredibility, 'official')
  })

  it('streams an out_of_scope result with the agent message', async () => {
    const outOfScope: DocumentsResult = {
      status: 'out_of_scope',
      message: 'Plano covers Kota Surabaya only.',
      levels: [],
      notFound: [],
      documents: [],
    }
    const response = await post(async () => outOfScope, { prompt: 'izin bangunan di Bandung' })
    const frames = parseFrames(await response.text())

    assert.deepEqual(frames, [{ event: 'result', data: { result: outOfScope } }])
  })

  it('streams a safe error when the workflow throws', async () => {
    const log = console.error
    console.error = () => {}

    try {
      const response = await post(
        async () => {
          throw new Error('Tavily 502 at /srv/secret/path.ts:12 key=tvly-123')
        },
        { prompt: 'izin PBG' },
      )
      const text = await response.text()
      const frames = parseFrames(text)

      assert.equal(response.status, 200)
      assert.equal(frames.length, 1)
      assert.equal(frames[0].event, 'error')
      assert.equal(typeof frames[0].data.message, 'string')
      assert.doesNotMatch(text, /Tavily|secret|tvly/)
    } finally {
      console.error = log
    }
  })

  it('streams a clear message for known failures without leaking details', async () => {
    const log = console.error
    console.error = () => {}

    const cases: [Error, string][] = [
      [
        new Error('Failed to connect to Tavily MCP: Set TAVILY_API_KEY before connecting', {
          cause: new Error('Set TAVILY_API_KEY before connecting to Tavily MCP'),
        }),
        'Find Documents isn’t set up on the server: TAVILY_API_KEY is missing.',
      ],
      [
        new Error('pipeline step failed', {
          cause: new Error('Set OPENAI_MODEL before running an agent'),
        }),
        'Find Documents isn’t set up on the server: OPENAI_MODEL is missing.',
      ],
      [
        new Error('Failed to connect to Tavily MCP: fetch failed at /srv/app.ts key=tvly-123'),
        'Couldn’t reach the Tavily search service. Try again.',
      ],
      [
        new Error('search feat is unable to proceed due to 432 key=tvly-123'),
        'The web search failed. Try again.',
      ],
    ]

    try {
      for (const [error, message] of cases) {
        const response = await post(
          async () => {
            throw error
          },
          { prompt: 'izin PBG' },
        )
        const text = await response.text()

        assert.deepEqual(parseFrames(text), [{ event: 'error', data: { message } }])
        assert.doesNotMatch(text, /srv|tvly/)
      }
    } finally {
      console.error = log
    }
  })

  it('forwards request cancellation to the workflow and ends without an error', async () => {
    const controller = new AbortController()
    let received: AbortSignal | undefined
    let started!: () => void
    const running = new Promise<void>((resolve) => {
      started = resolve
    })
    const log = console.error
    let logged = false
    console.error = () => {
      logged = true
    }
    const run: RunFindDocuments = (_prompt, { signal, onStage }) => {
      received = signal
      onStage('scope')
      started()

      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          onStage('clarify')
          reject(signal.reason)
        })
      })
    }

    try {
      const response = await post(run, { prompt: 'izin PBG' }, { signal: controller.signal })
      const body = response.text().catch(() => '')

      await running
      assert.equal(received?.aborted, false)
      controller.abort()
      assert.equal(received?.aborted, true)
      const text = await body

      assert.match(text, /"stage":"scope"/)
      assert.doesNotMatch(text, /event: (error|result)|clarify/)
      assert.equal(logged, false)
    } finally {
      console.error = log
    }
  })
})
