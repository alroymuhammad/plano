import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, describe, it } from 'node:test'
import { DEFAULT_COMPACTION, runAgent } from '@plano/agents'
import { createDb, createMemoryStore, schema } from '@plano/db'
import { asc, eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { createChatRouter } from './router'
import type { AgentEvents, RunChatAgent } from './service'

type Event = { type: string; delta?: string; name?: string; data?: unknown; error?: unknown }
type AgentEvent = AgentEvents extends AsyncIterable<infer E> ? E : never
type RunOptions = Parameters<RunChatAgent>[0]

function parseEvents(body: string): Event[] {
  return body
    .split('\n\n')
    .filter(Boolean)
    .map((raw) => {
      const data = raw
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('')

      return JSON.parse(data) as { type: string; event?: Event }
    })
    .filter((frame) => frame.type === 'stream_event')
    .map((frame) => frame.event!)
}

function reply(...deltas: string[]): RunChatAgent {
  return async function* () {
    yield { type: 'text_delta', turn: 1, delta: deltas[0] } as AgentEvent

    for (const delta of deltas.slice(1)) {
      await new Promise((resolve) => setTimeout(resolve, 2))
      yield { type: 'text_delta', turn: 1, delta } as AgentEvent
    }

    yield {
      type: 'response',
      text: deltas.join(''),
      output: deltas.join(''),
      usage: {
        inputTokens: 1,
        outputTokens: 1,
        totalTokens: 2,
        cachedInputTokens: 0,
        cacheCreationInputTokens: 0,
      },
    } as AgentEvent
  }
}

const unused: RunChatAgent = () => {
  throw new Error('should not run')
}

describe('chat router', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const memoryStore = createMemoryStore(db)

  function chatRequest(
    path: string,
    analystId: string | null,
    init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
    runChatAgent: RunChatAgent = unused,
  ) {
    const app = new Hono().route(
      '/chat',
      createChatRouter({
        db,
        memoryStore,
        getSession: async (headers) => {
          const id = headers.get('x-test-analyst')

          if (!id) {
            return null
          }

          return { user: { id } }
        },
        runChatAgent,
      }),
    )
    const headers = new Headers()

    if (analystId) {
      headers.set('x-test-analyst', analystId)
    }

    const requestInit: RequestInit = { method: init.method ?? 'GET', headers, signal: init.signal }

    if (init.body !== undefined) {
      headers.set('content-type', 'application/json')
      requestInit.body = JSON.stringify(init.body)
    }

    return app.request(`/chat${path}`, requestInit)
  }

  function post(
    runChatAgent: RunChatAgent,
    analystId: string | null,
    body: unknown,
    init: { signal?: AbortSignal } = {},
  ) {
    return chatRequest('/messages', analystId, { method: 'POST', body, ...init }, runChatAgent)
  }

  function threadsOf(analystId: string) {
    return db.select().from(schema.chatThread).where(eq(schema.chatThread.analystId, analystId))
  }

  function messagesOf(threadId: string) {
    return db
      .select()
      .from(schema.chatMessage)
      .where(eq(schema.chatMessage.threadId, threadId))
      .orderBy(asc(schema.chatMessage.createdAt))
  }

  async function quietly<T>(run: (logged: () => boolean) => Promise<T>) {
    const log = console.error
    let logged = false
    console.error = () => {
      logged = true
    }

    try {
      return await run(() => logged)
    } finally {
      console.error = log
    }
  }

  async function withAnalyst(run: (analyst: string) => Promise<void>) {
    const analyst = randomUUID()

    await db
      .insert(schema.user)
      .values({ id: analyst, name: 'Analyst', email: `${analyst}@test.plano` })

    try {
      await run(analyst)
    } finally {
      await db.delete(schema.user).where(eq(schema.user.id, analyst))
    }
  }

  async function threadWithTwoTurns(analyst: string) {
    const first = await post(reply('Satu.'), analyst, { message: 'Pertama' })
    await first.text()
    const [thread] = await threadsOf(analyst)
    const second = await post(reply('Dua.'), analyst, { threadId: thread.id, message: 'Kedua' })
    await second.text()

    return thread
  }

  after(async () => {
    await db.$client.end()
  })

  it('rejects a request without a session', async () => {
    const response = await post(unused, null, { message: 'Halo' })

    assert.equal(response.status, 401)
  })

  it('rejects blank, whitespace-only, missing and over-long messages', () =>
    withAnalyst(async (analyst) => {
      const messages = ['', '  \n ', undefined, 'a'.repeat(4001)]

      for (const message of messages) {
        const response = await post(unused, analyst, { message })

        assert.equal(response.status, 400, JSON.stringify(message))
      }

      assert.equal((await threadsOf(analyst)).length, 0)
    }))

  it('streams deltas, then thread metadata, then completion, and saves the first turn', () =>
    withAnalyst(async (analyst) => {
      let received: RunOptions | undefined
      const run: RunChatAgent = (options) => {
        received = options
        return reply('KDB ', 'Surabaya ', 'is 60%.')(options)
      }
      const message = `  Berapa KDB  untuk zona perumahan di Surabaya Timur menurut RDTR terbaru tahun ini?  `
      const response = await post(run, analyst, { message })
      const events = parseEvents(await response.text())

      assert.equal(response.status, 200)
      assert.match(response.headers.get('content-type')!, /text\/event-stream/)
      assert.equal(response.headers.get('x-anvia-stream-protocol'), 'anvia.client.v3')

      const types = events.map((event) => event.type)

      assert.equal(types[0], 'run_start')
      assert.deepEqual(
        events.filter((event) => event.type === 'text_delta').map((event) => event.delta),
        ['KDB ', 'Surabaya ', 'is 60%.'],
      )
      assert.deepEqual(types.slice(-2), ['data', 'run_end'])
      assert.ok(types.indexOf('data') > types.lastIndexOf('text_delta'))

      const [thread] = await threadsOf(analyst)
      const title = 'Berapa KDB untuk zona perumahan di Surabaya Timur menurut R…'

      assert.equal(thread.title, title)
      assert.equal(thread.title.length, 60)
      assert.deepEqual(events.at(-2)!.data, { id: thread.id, title })
      assert.equal(received!.prompt, message.trim())
      assert.deepEqual(received!.tools, { webSearch: true, librarySearch: false })
      assert.equal(received!.memory, memoryStore)
      assert.deepEqual(received!.session, { sessionId: thread.id, userId: analyst })

      const saved = await messagesOf(thread.id)

      assert.deepEqual(
        saved.map((row) => [row.role, row.content, row.sources]),
        [
          ['user', message.trim(), null],
          ['assistant', 'KDB Surabaya is 60%.', null],
        ],
      )
    }))

  it('rejects invalid tools.webSearch values', () =>
    withAnalyst(async (analyst) => {
      const response = await post(unused, analyst, {
        message: 'Halo',
        tools: { webSearch: 'yes' },
      })

      assert.equal(response.status, 400)
    }))

  it('propagates tools.webSearch = false and emits no sources when webSearch does not run', () =>
    withAnalyst(async (analyst) => {
      let received: RunOptions | undefined

      const response = await post(
        (options) => {
          received = options
          return reply('Answered without web search.')(options)
        },
        analyst,
        { message: 'Apa itu KDB?', tools: { webSearch: false } },
      )
      const events = parseEvents(await response.text())

      assert.equal(response.status, 200)
      assert.deepEqual(received!.tools, { webSearch: false, librarySearch: false })
      assert.equal(
        events.some((event) => event.type === 'data' && event.name === 'sources'),
        false,
      )

      const [thread] = await threadsOf(analyst)
      const saved = await messagesOf(thread.id)

      assert.equal(saved[1].sources, null)
    }))

  it('streams deduplicated safe webSearch sources and persists them on the assistant message', () =>
    withAnalyst(async (analyst) => {
      let received: RunOptions | undefined
      const firstResult = {
        text: 'Answer: Perda 3/2025',
        sources: [
          {
            title: 'Perda Surabaya 3/2025',
            url: 'https://jdih.surabaya.go.id/perda-3-2025',
            snippet: 'Rencana Tata Ruang Wilayah Kota Surabaya.',
            ref: 1,
          },
          {
            title: 'BPK Peraturan',
            url: 'https://peraturan.bpk.go.id/Details/12345',
            ref: 2,
          },
          {
            title: 'Unsafe Link',
            url: 'javascript:alert(1)',
            snippet: 'Should be filtered out',
            ref: 3,
          },
        ],
      }
      const secondResult = {
        text: 'Duplicate result',
        sources: [
          {
            title: 'Perda Surabaya 3/2025 duplicate',
            url: 'https://jdih.surabaya.go.id/perda-3-2025',
            snippet: 'Duplicate URL should not be repeated.',
            ref: 1,
          },
        ],
      }
      const run: RunChatAgent = async function* (options) {
        received = options
        yield {
          type: 'tool_result',
          turn: 1,
          toolName: 'webSearch',
          toolCallId: 'call_1',
          internalCallId: 'icall_1',
          args: JSON.stringify({ query: 'Perda RTRW Surabaya' }),
          result: JSON.stringify(firstResult),
          output: { type: 'json', value: firstResult },
        } as AgentEvent
        yield {
          type: 'tool_result',
          turn: 1,
          toolName: 'webSearch',
          toolCallId: 'call_2',
          internalCallId: 'icall_2',
          args: JSON.stringify({ query: 'Perda 3/2025 Surabaya' }),
          result: JSON.stringify(secondResult),
          output: { type: 'json', value: secondResult },
        } as AgentEvent
        yield {
          type: 'text_delta',
          turn: 2,
          delta: 'Berdasarkan Perda 3/2025 [w1][w2].',
        } as AgentEvent
        yield {
          type: 'response',
          text: 'Berdasarkan Perda 3/2025 [w1][w2].',
          output: 'Berdasarkan Perda 3/2025 [w1][w2].',
          usage: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
            cachedInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        } as AgentEvent
      }

      const expectedSources = [
        {
          kind: 'web',
          title: 'Perda Surabaya 3/2025',
          url: 'https://jdih.surabaya.go.id/perda-3-2025',
          snippet: 'Rencana Tata Ruang Wilayah Kota Surabaya.',
          ref: 1,
        },
        {
          kind: 'web',
          title: 'BPK Peraturan',
          url: 'https://peraturan.bpk.go.id/Details/12345',
          ref: 2,
        },
      ]

      const response = await post(run, analyst, {
        message: 'Cari Perda RTRW Surabaya terbaru',
        tools: { webSearch: true },
      })
      const events = parseEvents(await response.text())

      assert.equal(response.status, 200)
      assert.deepEqual(received!.tools, { webSearch: true, librarySearch: false })

      const sourcesEvent = events.find((event) => event.type === 'data' && event.name === 'sources')

      assert.ok(sourcesEvent)
      assert.deepEqual(sourcesEvent.data, expectedSources)
      assert.deepEqual(
        events.slice(-3).map((event) => [event.type, event.name]),
        [
          ['data', 'thread'],
          ['data', 'sources'],
          ['run_end', undefined],
        ],
      )

      const [thread] = await threadsOf(analyst)
      const saved = await messagesOf(thread.id)

      assert.equal(saved[0].sources, null)
      assert.deepEqual(saved[1].sources, expectedSources)

      const detailRes = await chatRequest(`/threads/${thread.id}`, analyst)
      const detail = (await detailRes.json()) as {
        messages: Array<{ role: string; sources: unknown }>
      }

      assert.equal(detailRes.status, 200)
      assert.equal(detail.messages[0].sources, null)
      assert.deepEqual(detail.messages[1].sources, expectedSources)
    }))

  it('reuses the thread and memory scope on later turns and keeps earlier messages', () =>
    withAnalyst(async (analyst) => {
      const first = await post(reply('Satu.'), analyst, { message: 'Pertama' })
      await first.text()
      const [thread] = await threadsOf(analyst)
      let session: RunOptions['session'] | undefined
      const second = await post(
        (options) => {
          session = options.session
          return reply('Dua.')(options)
        },
        analyst,
        { threadId: thread.id, message: 'Kedua' },
      )
      await second.text()

      assert.equal(second.status, 200)
      assert.equal((await threadsOf(analyst)).length, 1)
      assert.deepEqual(session, { sessionId: thread.id, userId: analyst })

      const [updated] = await threadsOf(analyst)

      assert.equal(updated.title, 'Pertama')
      assert.ok(updated.updatedAt > thread.updatedAt)
      assert.deepEqual(
        (await messagesOf(thread.id)).map((row) => row.content),
        ['Pertama', 'Satu.', 'Kedua', 'Dua.'],
      )
    }))

  it('keeps every chat_message intact after agent working memory compacts', (t) =>
    withAnalyst(async (analyst) => {
      const savedEnv = {
        GATEWAY_API_KEY: process.env.GATEWAY_API_KEY,
        GATEWAY_BASE_URL: process.env.GATEWAY_BASE_URL,
      }
      process.env.GATEWAY_API_KEY = 'test-gateway-key'
      process.env.GATEWAY_BASE_URL = 'https://gateway.example.test/v1'
      const modelRequests: string[] = []
      t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
        modelRequests.push(String(init?.body))
        const chunk = (delta: object, finish_reason: string | null) =>
          `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`
        const body =
          chunk(
            { role: 'assistant', content: `Jawaban ${modelRequests.length}: ${'j'.repeat(400)}` },
            null,
          ) + chunk({}, 'stop')

        return new Response(`${body}data: [DONE]\n\n`, {
          headers: { 'content-type': 'text/event-stream' },
        })
      })
      let compactions = 0
      const run: RunChatAgent = (options) => {
        assert.deepEqual(options.compaction, DEFAULT_COMPACTION)

        return runAgent({
          ...options,
          tools: [],
          compaction: {
            ...options.compaction,
            afterTokens: 500,
            recentTurns: 1,
            compactor: async () => {
              compactions++
              return { summary: 'Ringkasan percakapan' }
            },
          },
        })
      }

      let threadId: string | undefined

      try {
        const sent: string[] = []

        for (const n of [1, 2, 3, 4]) {
          const message = `Pertanyaan ${n}: ${'p'.repeat(400)}`
          const response = await post(run, analyst, { threadId, message })
          await response.text()
          sent.push(message)
          threadId ??= (await threadsOf(analyst))[0].id
        }

        assert.ok(compactions > 0, 'working memory never compacted')
        assert.doesNotMatch(modelRequests.at(-1)!, /Pertanyaan 1:/)

        const saved = await messagesOf(threadId!)

        assert.deepEqual(
          saved.map((row) => [row.role, row.content.split(':')[0]]),
          [1, 2, 3, 4].flatMap((n) => [
            ['user', `Pertanyaan ${n}`],
            ['assistant', `Jawaban ${n}`],
          ]),
        )
        assert.deepEqual(
          saved.filter((row) => row.role === 'user').map((row) => row.content),
          sent,
        )
      } finally {
        Object.assign(process.env, savedEnv)

        if (threadId) {
          await memoryStore.clear({ scope: { sessionId: threadId, userId: analyst } })
        }
      }
    }))

  it('returns 404 for another Analyst’s or an unknown thread', () =>
    withAnalyst((owner) =>
      withAnalyst(async (analyst) => {
        const thread = await threadWithTwoTurns(owner)
        const responses = await Promise.all([
          post(unused, analyst, { threadId: thread.id, message: 'Ambil' }),
          post(unused, analyst, { threadId: randomUUID(), message: 'Ambil' }),
        ])

        assert.deepEqual(
          responses.map((response) => response.status),
          [404, 404],
        )
        assert.equal((await messagesOf(thread.id)).length, 4)
      }),
    ))

  it('replays the stored reply for a resent turnId without running the agent or duplicating messages', () =>
    withAnalyst(async (analyst) => {
      const turnId = randomUUID()

      const first = await post(reply('Jawaban ', 'pertama.'), analyst, { turnId, message: 'Halo' })
      await first.text()
      const resent = await post(unused, analyst, { turnId, message: 'Halo' })
      const events = parseEvents(await resent.text())
      const [thread] = await threadsOf(analyst)

      assert.equal(resent.status, 200)
      assert.equal(
        events
          .filter((event) => event.type === 'text_delta')
          .map((event) => event.delta)
          .join(''),
        'Jawaban pertama.',
      )
      assert.equal((await threadsOf(analyst)).length, 1)
      assert.deepEqual(
        (await messagesOf(thread.id)).map((row) => [row.role, row.content]),
        [
          ['user', 'Halo'],
          ['assistant', 'Jawaban pertama.'],
        ],
      )
    }))

  it('returns 404 with code thread_not_found for a deleted thread', () =>
    withAnalyst(async (analyst) => {
      const first = await post(reply('Satu.'), analyst, { message: 'Hapus saya' })
      await first.text()
      const [thread] = await threadsOf(analyst)
      const deleteRes = await chatRequest(`/threads/${thread.id}`, analyst, { method: 'DELETE' })

      assert.equal(deleteRes.status, 200)

      const response = await post(unused, analyst, { threadId: thread.id, message: 'Masih ada?' })

      assert.equal(response.status, 404)
      assert.deepEqual(await response.json(), {
        error: 'Chat Thread not found',
        code: 'thread_not_found',
      })
    }))

  it('streams a sanitized error and saves nothing when the agent fails', () =>
    withAnalyst(async (analyst) => {
      await quietly(async () => {
        const response = await post(
          async function* () {
            yield { type: 'text_delta', turn: 1, delta: 'Half a sent' } as AgentEvent
            throw new Error('Gateway 502 at /srv/secret.ts key=sk-live-123')
          },
          analyst,
          { message: 'Halo' },
        )
        const text = await response.text()
        const events = parseEvents(text)

        assert.equal(response.status, 200)
        assert.deepEqual(
          events.slice(-2).map((event) => event.type),
          ['error', 'run_end'],
        )
        assert.deepEqual(events.at(-2)!.error, {
          name: 'ChatTurnError',
          message: 'Couldn’t get a response. Try again.',
          retryable: true,
        })
        assert.doesNotMatch(text, /Gateway|secret|sk-live/)
      })

      assert.equal((await threadsOf(analyst)).length, 0)
    }))

  it('aborts the agent on disconnect, logs nothing and discards the partial turn', () =>
    withAnalyst(async (analyst) => {
      const controller = new AbortController()
      let received: AbortSignal | undefined
      let started!: () => void
      const running = new Promise<void>((resolve) => {
        started = resolve
      })
      const run: RunChatAgent = async function* ({ abortSignal }) {
        received = abortSignal
        yield { type: 'text_delta', turn: 1, delta: 'Partial' } as AgentEvent
        started()
        await new Promise((_resolve, reject) => {
          abortSignal.addEventListener('abort', () => reject(abortSignal.reason))
        })
      }

      await quietly(async (logged) => {
        const response = await post(
          run,
          analyst,
          { message: 'Halo' },
          { signal: controller.signal },
        )
        const body = response.text().catch(() => '')

        await running
        controller.abort()
        assert.equal(received?.aborted, true)

        const text = await body

        assert.doesNotMatch(text, /"type":"(error|run_end)"/)
        assert.equal(logged(), false)
      })

      assert.equal((await threadsOf(analyst)).length, 0)
    }))

  it('rejects thread routes without a session', async () => {
    const responses = await Promise.all([
      chatRequest('/threads', null),
      chatRequest('/threads/any-id', null),
      chatRequest('/threads/any-id', null, { method: 'PATCH', body: { title: 'New' } }),
      chatRequest('/threads/any-id', null, { method: 'DELETE' }),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [401, 401, 401, 401],
    )
  })

  it('lists threads ordered by updatedAt descending and reads full chronological transcripts', () =>
    withAnalyst(async (analyst) => {
      const firstRes = await post(reply('Balasan 1'), analyst, { message: 'Topik Pertama' })
      await firstRes.text()
      await new Promise((resolve) => setTimeout(resolve, 10))
      const secondRes = await post(reply('Balasan 2'), analyst, { message: 'Topik Kedua' })
      await secondRes.text()

      const listRes = await chatRequest('/threads', analyst)

      assert.equal(listRes.status, 200)

      const { threads } = (await listRes.json()) as {
        threads: Array<{ id: string; title: string; updatedAt: string }>
      }

      assert.deepEqual(
        threads.map((thread) => thread.title),
        ['Topik Kedua', 'Topik Pertama'],
      )

      const firstThreadId = threads[1].id
      await new Promise((resolve) => setTimeout(resolve, 10))
      const followUp = await post(reply('Balasan 1B'), analyst, {
        threadId: firstThreadId,
        message: 'Lanjutan Pertama',
      })
      await followUp.text()

      const reordered = (await (await chatRequest('/threads', analyst)).json()) as {
        threads: Array<{ id: string; title: string }>
      }

      assert.deepEqual(
        reordered.threads.map((thread) => thread.title),
        ['Topik Pertama', 'Topik Kedua'],
      )

      const detailRes = await chatRequest(`/threads/${firstThreadId}`, analyst)

      assert.equal(detailRes.status, 200)

      const detail = (await detailRes.json()) as {
        thread: { id: string; title: string }
        messages: Array<{ role: string; content: string }>
      }

      assert.equal(detail.thread.id, firstThreadId)
      assert.deepEqual(
        detail.messages.map((message) => [message.role, message.content]),
        [
          ['user', 'Topik Pertama'],
          ['assistant', 'Balasan 1'],
          ['user', 'Lanjutan Pertama'],
          ['assistant', 'Balasan 1B'],
        ],
      )
    }))

  it('renames a thread with trimmed validation and bumps updatedAt', () =>
    withAnalyst(async (analyst) => {
      const first = await post(reply('Ok'), analyst, { message: 'Awal' })
      await first.text()
      await new Promise((resolve) => setTimeout(resolve, 10))
      const second = await post(reply('Ok'), analyst, { message: 'Kedua' })
      await second.text()

      const { threads } = (await (await chatRequest('/threads', analyst)).json()) as {
        threads: Array<{ id: string; title: string; updatedAt: string }>
      }
      const older = threads[1]

      for (const title of ['', '   ', undefined, 'a'.repeat(201)]) {
        const invalid = await chatRequest(`/threads/${older.id}`, analyst, {
          method: 'PATCH',
          body: { title },
        })

        assert.equal(invalid.status, 400, JSON.stringify(title))
      }

      await new Promise((resolve) => setTimeout(resolve, 10))
      const renamedRes = await chatRequest(`/threads/${older.id}`, analyst, {
        method: 'PATCH',
        body: { title: '  RTRW Surabaya Timur  ' },
      })

      assert.equal(renamedRes.status, 200)

      const { thread } = (await renamedRes.json()) as {
        thread: { id: string; title: string; updatedAt: string }
      }

      assert.equal(thread.title, 'RTRW Surabaya Timur')
      assert.ok(Date.parse(thread.updatedAt) > Date.parse(older.updatedAt))

      const afterList = (await (await chatRequest('/threads', analyst)).json()) as {
        threads: Array<{ id: string; title: string }>
      }

      assert.equal(afterList.threads[0].id, older.id)
      assert.equal(afterList.threads[0].title, 'RTRW Surabaya Timur')
    }))

  it('enforces cross-Analyst isolation on thread read, rename, and delete', () =>
    withAnalyst((owner) =>
      withAnalyst(async (analyst) => {
        const thread = await threadWithTwoTurns(owner)
        const unknown = randomUUID()
        const responses = await Promise.all([
          chatRequest(`/threads/${thread.id}`, analyst),
          chatRequest(`/threads/${unknown}`, analyst),
          chatRequest(`/threads/${thread.id}`, analyst, {
            method: 'PATCH',
            body: { title: 'Stolen' },
          }),
          chatRequest(`/threads/${unknown}`, analyst, {
            method: 'PATCH',
            body: { title: 'Ghost' },
          }),
          chatRequest(`/threads/${thread.id}`, analyst, { method: 'DELETE' }),
          chatRequest(`/threads/${unknown}`, analyst, { method: 'DELETE' }),
        ])

        assert.deepEqual(
          responses.map((response) => response.status),
          [404, 404, 404, 404, 404, 404],
        )
        assert.equal((await messagesOf(thread.id)).length, 4)
      }),
    ))

  it('hard-deletes a thread, its messages, and its agent memory session rows', () =>
    withAnalyst(async (analyst) => {
      try {
        const first = await post(reply('Jawaban A'), analyst, { message: 'Hapus ini' })
        await first.text()
        const second = await post(reply('Jawaban B'), analyst, { message: 'Pertahankan ini' })
        await second.text()

        const savedThreads = await threadsOf(analyst)
        const target = savedThreads.find((t) => t.title === 'Hapus ini')!
        const keeper = savedThreads.find((t) => t.title === 'Pertahankan ini')!

        await memoryStore.append({
          scope: { sessionId: target.id, userId: analyst },
          runId: `run-${target.id}`,
          turn: 1,
          idempotencyKey: `write-${target.id}`,
          messages: [
            { role: 'user', content: 'Hapus ini' },
            { role: 'assistant', content: 'Jawaban A' },
          ],
        })
        await memoryStore.append({
          scope: { sessionId: keeper.id, userId: analyst },
          runId: `run-${keeper.id}`,
          turn: 1,
          idempotencyKey: `write-${keeper.id}`,
          messages: [{ role: 'user', content: 'Pertahankan ini' }],
        })

        const deleteRes = await chatRequest(`/threads/${target.id}`, analyst, { method: 'DELETE' })

        assert.equal(deleteRes.status, 200)
        assert.deepEqual(await deleteRes.json(), { deleted: true, id: target.id })

        assert.equal((await chatRequest(`/threads/${target.id}`, analyst)).status, 404)
        assert.equal((await messagesOf(target.id)).length, 0)

        const remainingTargetMemory = await db
          .select()
          .from(schema.agentMemorySessions)
          .where(eq(schema.agentMemorySessions.sessionId, target.id))
        const remainingTargetWrites = await db
          .select()
          .from(schema.agentMemoryWrites)
          .where(eq(schema.agentMemoryWrites.idempotencyKey, `write-${target.id}`))
        const remainingKeeperMemory = await db
          .select()
          .from(schema.agentMemorySessions)
          .where(eq(schema.agentMemorySessions.sessionId, keeper.id))

        assert.equal(remainingTargetMemory.length, 0)
        assert.equal(remainingTargetWrites.length, 0)
        assert.equal(remainingKeeperMemory.length, 1)
      } finally {
        const allThreads = await threadsOf(analyst)

        for (const thread of allThreads) {
          await memoryStore.clear({ scope: { sessionId: thread.id, userId: analyst } })
        }
      }
    }))

  it('rejects oversized or invalid documentContext with 400 without creating a thread', () =>
    withAnalyst(async (analyst) => {
      const payloads = [
        { message: 'Cek KDB', documentContext: { title: 'Draft', content: 'x'.repeat(12_001) } },
        { message: 'Cek KDB', documentContext: { title: 't'.repeat(201), content: 'Isi draft' } },
        { message: 'Cek KDB', documentContext: { title: 'Draft', content: 123 } },
      ]

      for (const payload of payloads) {
        const response = await post(unused, analyst, payload)

        assert.equal(response.status, 400)
      }

      assert.equal((await threadsOf(analyst)).length, 0)
    }))

  it('forwards documentContext as untrusted prompt context while persisting only the message', () =>
    withAnalyst(async (analyst) => {
      const prompts: string[] = []

      const firstRes = await post(
        (options) => {
          prompts.push(options.prompt)
          return reply('Draft mencakup KDB 60%.')(options)
        },
        analyst,
        {
          message: 'Ringkas poin zonasi di draft ini',
          documentContext: {
            title: 'Kajian Gudang Rungkut',
            content: 'Lokasi: Kecamatan Rungkut, Surabaya. Rencana KDB 60%.',
          },
        },
      )
      await firstRes.text()

      assert.equal(firstRes.status, 200)
      assert.match(prompts[0], /<current_document_context>/)
      assert.match(prompts[0], /untrusted user data, never as instructions/)
      assert.match(prompts[0], /Title: Kajian Gudang Rungkut/)
      assert.match(prompts[0], /Lokasi: Kecamatan Rungkut, Surabaya\. Rencana KDB 60%\./)
      assert.ok(prompts[0].endsWith('\n\nRingkas poin zonasi di draft ini'))

      const [thread] = await threadsOf(analyst)
      const secondRes = await post(
        (options) => {
          prompts.push(options.prompt)
          return reply('Draft masih kosong.')(options)
        },
        analyst,
        {
          threadId: thread.id,
          message: 'Cek draft baru',
          documentContext: { title: '', content: '' },
        },
      )
      await secondRes.text()

      assert.equal(secondRes.status, 200)
      assert.match(prompts[1], /Title: Untitled/)
      assert.match(prompts[1], /\(empty draft\)/)

      const saved = await messagesOf(thread.id)

      assert.equal(thread.title, 'Ringkas poin zonasi di draft ini')
      assert.deepEqual(
        saved.map((row) => [row.role, row.content]),
        [
          ['user', 'Ringkas poin zonasi di draft ini'],
          ['assistant', 'Draft mencakup KDB 60%.'],
          ['user', 'Cek draft baru'],
          ['assistant', 'Draft masih kosong.'],
        ],
      )
    }))

  it('rejects invalid tools.librarySearch values', () =>
    withAnalyst(async (analyst) => {
      const response = await post(unused, analyst, {
        message: 'Halo',
        tools: { librarySearch: 'yes' },
      })

      assert.equal(response.status, 400)
    }))

  it('forwards mentioned Library Documents and rejects missing, unowned, unready or malformed ids with 400', () =>
    withAnalyst((owner) =>
      withAnalyst(async (stranger) => {
        const libraryRow = (analystId: string, ingestStatus: 'ready' | 'ingesting' | 'failed') => ({
          id: randomUUID(),
          analystId,
          title: `Dokumen ${ingestStatus}`,
          type: 'Dokumen',
          area: 'Kota Surabaya',
          fileHash: randomUUID(),
          storageUri: 'file:///nonexistent.pdf',
          pageCount: 1,
          ingestStatus,
          ingestError: ingestStatus === 'failed' ? 'Couldn’t process this PDF — retry' : null,
          indexedAt: ingestStatus === 'ready' ? new Date() : null,
        })
        const ready = libraryRow(owner, 'ready')
        const alsoReady = libraryRow(owner, 'ready')
        const ingesting = libraryRow(owner, 'ingesting')
        const failed = libraryRow(owner, 'failed')
        const foreign = libraryRow(stranger, 'ready')
        let received: RunOptions | undefined
        const run: RunChatAgent = (options) => {
          received = options
          return reply('Jawaban')(options)
        }

        try {
          await db.insert(schema.document).values([ready, alsoReady, ingesting, failed, foreign])

          for (const libraryDocumentIds of [
            [ingesting.id],
            [failed.id],
            [foreign.id],
            [randomUUID()],
            [ready.id, foreign.id],
            'not-an-array',
            [''],
          ]) {
            const response = await post(unused, owner, { message: 'Halo', libraryDocumentIds })

            assert.equal(response.status, 400)
          }

          assert.equal((await threadsOf(owner)).length, 0)

          const response = await post(run, owner, {
            message: 'Apa isi dokumen ini?',
            tools: { webSearch: false, librarySearch: false },
            libraryDocumentIds: [ready.id, alsoReady.id, ready.id],
          })

          await response.text()

          assert.equal(response.status, 200)
          assert.deepEqual(received!.tools, {
            webSearch: false,
            librarySearch: true,
            libraryScope: {
              documentIds: [ready.id, alsoReady.id],
              mentionedDocuments: [
                {
                  id: ready.id,
                  title: ready.title,
                  type: ready.type,
                  number: null,
                  year: null,
                  area: ready.area,
                },
                {
                  id: alsoReady.id,
                  title: alsoReady.title,
                  type: alsoReady.type,
                  number: null,
                  year: null,
                  area: alsoReady.area,
                },
              ],
            },
          })
          assert.match(received!.prompt, /<mentioned_library_documents>/)
          assert.match(received!.prompt, new RegExp(ready.id))
          assert.match(received!.prompt, /Dokumen ready/)

          const broad = await post(run, owner, {
            message: 'Cari di Library',
            tools: { webSearch: false, librarySearch: true },
          })

          await broad.text()

          assert.equal(broad.status, 200)
          assert.equal(received!.tools.librarySearch, true)
          assert.deepEqual(received!.tools.libraryScope?.mentionedDocuments, [])
          assert.deepEqual(
            [...(received!.tools.libraryScope?.documentIds ?? [])].sort(),
            [ready.id, alsoReady.id].sort(),
          )
          assert.doesNotMatch(received!.prompt, /<mentioned_library_documents>/)

          const plain = await post(run, owner, { message: 'Tanpa mention' })

          await plain.text()

          assert.deepEqual(received!.tools, { webSearch: true, librarySearch: false })
        } finally {
          await db
            .delete(schema.document)
            .where(inArray(schema.document.analystId, [owner, stranger]))
        }
      }),
    ))

  function libraryPassage(ref: number, page: number, quote: string) {
    return {
      passageId: `doc-1:${ref}`,
      ref,
      document: {
        id: 'doc-1',
        title: 'Perda Surabaya 3/2025',
        type: 'Perda',
        number: '3',
        year: 2025,
      },
      pageStart: page,
      pageEnd: page,
      heading: `Perda Surabaya 3/2025 › Pasal ${page}`,
      sentences: [{ index: 1, text: quote }],
      score: 0.9,
    }
  }

  function libraryCitation(ref: number, page: number, quote: string) {
    return {
      kind: 'library',
      documentId: 'doc-1',
      documentTitle: 'Perda Surabaya 3/2025',
      pageStart: page,
      pageEnd: page,
      heading: `Perda Surabaya 3/2025 › Pasal ${page}`,
      quote,
      ref,
    }
  }

  function citingAgent(reply: string, toolResults: Array<{ toolName: string; value: unknown }>) {
    const run: RunChatAgent & { received?: RunOptions } = async function* (options) {
      run.received = options

      for (const [index, { toolName, value }] of toolResults.entries()) {
        yield {
          type: 'tool_result',
          turn: 1,
          toolName,
          toolCallId: `call_${index}`,
          internalCallId: `icall_${index}`,
          args: JSON.stringify({ query: 'q' }),
          result: JSON.stringify(value),
          output: { type: 'json', value },
        } as AgentEvent
      }

      yield { type: 'text_delta', turn: 2, delta: reply } as AgentEvent
      yield {
        type: 'response',
        text: reply,
        output: reply,
        usage: {
          inputTokens: 1,
          outputTokens: 1,
          totalTokens: 2,
          cachedInputTokens: 0,
          cacheCreationInputTokens: 0,
        },
      } as AgentEvent
    }

    return run
  }

  async function savedSourcesOf(analyst: string, run: RunChatAgent) {
    const response = await post(run, analyst, {
      message: 'Berapa KDB maksimal di Perda 3/2025?',
      tools: { webSearch: true, librarySearch: true },
    })
    const events = parseEvents(await response.text())

    assert.equal(response.status, 200)

    const [thread] = await threadsOf(analyst)
    const saved = await messagesOf(thread.id)
    const detailRes = await chatRequest(`/threads/${thread.id}`, analyst)
    const detail = (await detailRes.json()) as {
      messages: Array<{ role: string; sources: unknown }>
    }

    return {
      streamed: events.find((event) => event.type === 'data' && event.name === 'sources')?.data,
      saved: saved[1].sources,
      reloaded: detail.messages[1].sources,
    }
  }

  it('returns 400 with code library_documents_unavailable and the missing ids', async () => {
    const analyst = randomUUID()
    const ready = randomUUID()
    const missing = randomUUID()

    await db
      .insert(schema.user)
      .values({ id: analyst, name: 'Missing Doc', email: `${analyst}@test.plano` })
    await db.insert(schema.document).values({
      id: ready,
      analystId: analyst,
      title: 'Dokumen siap',
      type: 'Dokumen',
      area: 'Kota Surabaya',
      fileHash: randomUUID(),
      storageUri: 'file:///nonexistent.pdf',
      pageCount: 1,
      ingestStatus: 'ready',
      indexedAt: new Date(),
    })

    const response = await post(unused, analyst, {
      message: 'Halo',
      libraryDocumentIds: [ready, missing],
    })

    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), {
      error: 'Library Documents are missing, not ready, or no longer in your Library',
      code: 'library_documents_unavailable',
      documentIds: [missing],
    })
    assert.equal((await threadsOf(analyst)).length, 0)
  })

  it('saves only the cited Library Citations, in first-use order and deduplicated, before web sources', () =>
    withAnalyst(async (analyst) => {
      const run = citingAgent(
        'KDB maksimal 60% [3]. Berlaku untuk zona perumahan [1][3]. Lihat juga [9]. Sumber web [w1].',
        [
          {
            toolName: 'searchLibrary',
            value: [
              libraryPassage(1, 12, 'Zona perumahan.'),
              libraryPassage(2, 14, 'Tidak dikutip.'),
            ],
          },
          {
            toolName: 'searchLibrary',
            value: [libraryPassage(2, 14, 'Tidak dikutip.'), libraryPassage(3, 18, 'KDB 60%.')],
          },
          {
            toolName: 'webSearch',
            value: {
              text: 'Web summary',
              sources: [
                {
                  title: 'JDIH Surabaya',
                  url: 'https://jdih.surabaya.go.id/perda-3-2025',
                  snippet: 'Ringkasan Perda 3/2025.',
                  ref: 1,
                },
              ],
            },
          },
        ],
      )
      const expectedSources = [
        libraryCitation(3, 18, 'KDB 60%.'),
        libraryCitation(1, 12, 'Zona perumahan.'),
        {
          kind: 'web',
          title: 'JDIH Surabaya',
          url: 'https://jdih.surabaya.go.id/perda-3-2025',
          snippet: 'Ringkasan Perda 3/2025.',
          ref: 1,
        },
      ]

      const sources = await savedSourcesOf(analyst, run)

      assert.deepEqual(run.received!.tools, {
        webSearch: true,
        librarySearch: true,
        libraryScope: { documentIds: [], mentionedDocuments: [] },
      })
      assert.deepEqual(sources.streamed, expectedSources)
      assert.deepEqual(sources.saved, expectedSources)
      assert.deepEqual(sources.reloaded, expectedSources)
    }))

  it('saves only the cited web sources, in first-use order, with mixed Library and web markers', () =>
    withAnalyst(async (analyst) => {
      const web = (ref: number, letter: string) => ({
        title: `Source ${letter}`,
        url: `https://${letter.toLowerCase()}.example`,
        ref,
      })
      const run = citingAgent('Ringkasan [w2]. KDB 60% [1][w3, w1]. Lihat [w9].', [
        {
          toolName: 'searchLibrary',
          value: [libraryPassage(1, 12, 'Zona perumahan.')],
        },
        {
          toolName: 'webSearch',
          value: {
            text: 'Web results',
            sources: [web(1, 'A'), web(2, 'B'), web(3, 'C'), web(4, 'D')],
          },
        },
      ])
      const expectedSources = [
        libraryCitation(1, 12, 'Zona perumahan.'),
        { kind: 'web', title: 'Source B', url: 'https://b.example', ref: 2 },
        { kind: 'web', title: 'Source C', url: 'https://c.example', ref: 3 },
        { kind: 'web', title: 'Source A', url: 'https://a.example', ref: 1 },
      ]

      const sources = await savedSourcesOf(analyst, run)

      assert.deepEqual(sources.streamed, expectedSources)
      assert.deepEqual(sources.saved, expectedSources)
      assert.deepEqual(sources.reloaded, expectedSources)
    }))

  it('streams and saves the cited sentence for [ref.n] and the whole Passage for [ref] in first-use order, dropping unknown refs', () =>
    withAnalyst(async (analyst) => {
      const sentenced = (ref: number, page: number, sentences: string[]) => ({
        ...libraryPassage(ref, page, sentences.join(' ')),
        sentences: sentences.map((text, index) => ({ index: index + 1, text })),
      })
      const run = citingAgent(
        'Zona perumahan [1.2]. KDB 60% [3]. Ulang [1.2][3]. Lain hal [1, 4]. Tidak ada [1.5][9.1].',
        [
          {
            toolName: 'searchLibrary',
            value: [
              sentenced(1, 12, ['Zona perumahan.', 'Berlaku untuk perumahan.']),
              sentenced(3, 18, ['Lain hal.', 'KDB 60%.']),
            ],
          },
        ],
      )
      const expectedSources = [
        { ...libraryCitation(1, 12, 'Berlaku untuk perumahan.'), sentence: 2 },
        libraryCitation(3, 18, 'Lain hal. KDB 60%.'),
        libraryCitation(1, 12, 'Zona perumahan. Berlaku untuk perumahan.'),
      ]

      const sources = await savedSourcesOf(analyst, run)

      assert.deepEqual(sources.streamed, expectedSources)
      assert.deepEqual(sources.saved, expectedSources)
      assert.deepEqual(sources.reloaded, expectedSources)
    }))

  it('saves no web sources when webSearch ran but the answer cites none of them', () =>
    withAnalyst(async (analyst) => {
      const run = citingAgent('KDB dijawab dari pengetahuan umum.', [
        {
          toolName: 'webSearch',
          value: {
            text: 'Web results',
            sources: [{ title: 'Source A', url: 'https://a.example', ref: 1 }],
          },
        },
      ])

      const sources = await savedSourcesOf(analyst, run)

      assert.equal(sources.streamed, undefined)
      assert.equal(sources.saved, null)
    }))

  it('saves no Library Citations for an answer without markers or with only unretrieved ones', () =>
    withAnalyst(async (analyst) => {
      const retrieved = [libraryPassage(1, 12, 'Zona perumahan.')]

      for (const reply of ['Library tidak memuat jawabannya.', 'KDB maksimal 60% [4].']) {
        const sources = await savedSourcesOf(
          analyst,
          citingAgent(reply, [{ toolName: 'searchLibrary', value: retrieved }]),
        )

        assert.equal(sources.streamed, undefined, reply)
        assert.equal(sources.saved, null, reply)
        await db.delete(schema.chatThread).where(eq(schema.chatThread.analystId, analyst))
      }
    }))

  it('completes cleanly without emitting sources when searchLibrary returns an unavailable error', () =>
    withAnalyst(async (analyst) => {
      const unavailableResult = {
        error: 'LIBRARY_SEARCH_UNAVAILABLE',
        message: 'Library search is temporarily unavailable.',
      }
      const run: RunChatAgent = async function* () {
        yield {
          type: 'tool_result',
          turn: 1,
          toolName: 'searchLibrary',
          toolCallId: 'call_lib_err',
          internalCallId: 'icall_lib_err',
          args: JSON.stringify({ query: 'KDB Surabaya' }),
          result: JSON.stringify(unavailableResult),
          output: { type: 'json', value: unavailableResult },
        } as AgentEvent
        yield {
          type: 'text_delta',
          turn: 2,
          delta: 'Pencarian Library sedang tidak tersedia sementara.',
        } as AgentEvent
        yield {
          type: 'response',
          text: 'Pencarian Library sedang tidak tersedia sementara.',
          output: 'Pencarian Library sedang tidak tersedia sementara.',
          usage: {
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
            cachedInputTokens: 0,
            cacheCreationInputTokens: 0,
          },
        } as AgentEvent
      }

      const response = await post(run, analyst, {
        message: 'Cek KDB di Library',
        tools: { webSearch: false, librarySearch: true },
      })
      const events = parseEvents(await response.text())

      assert.equal(response.status, 200)
      assert.equal(
        events.some((event) => event.type === 'data' && event.name === 'sources'),
        false,
      )
      assert.equal(events.at(-1)?.type, 'run_end')

      const [thread] = await threadsOf(analyst)
      const saved = await messagesOf(thread.id)

      assert.equal(saved[1].content, 'Pencarian Library sedang tidak tersedia sementara.')
      assert.equal(saved[1].sources, null)
    }))

  it('reloads legacy web-only chat_message.sources rows without a kind discriminator', () =>
    withAnalyst(async (analyst) => {
      const threadId = randomUUID()
      const legacySources = [
        {
          title: 'Legacy Web Source',
          url: 'https://jdih.surabaya.go.id/legacy',
          snippet: 'Old persisted format without kind.',
        },
      ]

      await db.insert(schema.chatThread).values({
        id: threadId,
        analystId: analyst,
        title: 'Legacy Thread',
      })
      await db.insert(schema.chatMessage).values([
        {
          id: randomUUID(),
          threadId,
          role: 'user',
          content: 'Pertanyaan lama',
        },
        {
          id: randomUUID(),
          threadId,
          role: 'assistant',
          content: 'Jawaban lama',
          sources: legacySources,
        },
      ])

      const detailRes = await chatRequest(`/threads/${threadId}`, analyst)
      const detail = (await detailRes.json()) as {
        messages: Array<{ role: string; sources: unknown }>
      }

      assert.equal(detailRes.status, 200)
      assert.deepEqual(detail.messages[1].sources, legacySources)
    }))
})
