import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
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
  const analystA = randomUUID()
  const analystB = randomUUID()

  function post(runChatAgent: RunChatAgent, analystId: string | null, body: unknown, init = {}) {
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
    const headers = new Headers({ 'content-type': 'application/json' })

    if (analystId) {
      headers.set('x-test-analyst', analystId)
    }

    return app.request('/chat/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      ...init,
    })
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

  before(async () => {
    await db.insert(schema.user).values([
      { id: analystA, name: 'Analyst A', email: `${analystA}@test.plano` },
      { id: analystB, name: 'Analyst B', email: `${analystB}@test.plano` },
    ])
  })

  after(async () => {
    await db.delete(schema.user).where(inArray(schema.user.id, [analystA, analystB]))
    await db.$client.end()
  })

  it('rejects a request without a session', async () => {
    const response = await post(unused, null, { message: 'Halo' })

    assert.equal(response.status, 401)
  })

  it('rejects blank, whitespace-only, missing and over-long messages', async () => {
    const messages = ['', '  \n ', undefined, 'a'.repeat(4001)]

    for (const message of messages) {
      const response = await post(unused, analystA, { message })

      assert.equal(response.status, 400, JSON.stringify(message))
    }

    assert.equal((await threadsOf(analystA)).length, 0)
  })

  it('streams deltas, then thread metadata, then completion, and saves the first turn', async () => {
    let received: RunOptions | undefined
    const run: RunChatAgent = (options) => {
      received = options
      return reply('KDB ', 'Surabaya ', 'is 60%.')(options)
    }
    const message = `  Berapa KDB  untuk zona perumahan di Surabaya Timur menurut RDTR terbaru tahun ini?  `
    const response = await post(run, analystA, { message })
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

    const [thread] = await threadsOf(analystA)
    const title = 'Berapa KDB untuk zona perumahan di Surabaya Timur menurut R…'

    assert.equal(thread.title, title)
    assert.equal(thread.title.length, 60)
    assert.deepEqual(events.at(-2)!.data, { id: thread.id, title })
    assert.equal(received!.prompt, message.trim())
    assert.equal(received!.memory, memoryStore)
    assert.deepEqual(received!.session, { sessionId: thread.id, userId: analystA })

    const saved = await messagesOf(thread.id)

    assert.deepEqual(
      saved.map((row) => [row.role, row.content]),
      [
        ['user', message.trim()],
        ['assistant', 'KDB Surabaya is 60%.'],
      ],
    )
  })

  it('reuses the thread and memory scope on later turns and keeps earlier messages', async () => {
    const first = await post(reply('Satu.'), analystB, { message: 'Pertama' })
    await first.text()
    const [thread] = await threadsOf(analystB)
    let session: RunOptions['session'] | undefined
    const second = await post(
      (options) => {
        session = options.session
        return reply('Dua.')(options)
      },
      analystB,
      { threadId: thread.id, message: 'Kedua' },
    )
    await second.text()

    assert.equal(second.status, 200)
    assert.equal((await threadsOf(analystB)).length, 1)
    assert.deepEqual(session, { sessionId: thread.id, userId: analystB })

    const [updated] = await threadsOf(analystB)

    assert.equal(updated.title, 'Pertama')
    assert.ok(updated.updatedAt > thread.updatedAt)
    assert.deepEqual(
      (await messagesOf(thread.id)).map((row) => row.content),
      ['Pertama', 'Satu.', 'Kedua', 'Dua.'],
    )
  })

  it('keeps every chat_message intact after agent working memory compacts', async (t) => {
    const analyst = randomUUID()
    await db.insert(schema.user).values({ id: analyst, name: 'E', email: `${analyst}@test.plano` })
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

      await db.delete(schema.user).where(eq(schema.user.id, analyst))
    }
  })

  it('returns 404 for another Analyst’s or an unknown thread', async () => {
    const [thread] = await threadsOf(analystB)
    const responses = await Promise.all([
      post(unused, analystA, { threadId: thread.id, message: 'Ambil' }),
      post(unused, analystA, { threadId: randomUUID(), message: 'Ambil' }),
    ])

    assert.deepEqual(
      responses.map((response) => response.status),
      [404, 404],
    )
    assert.equal((await messagesOf(thread.id)).length, 4)
  })

  it('streams a sanitized error and saves nothing when the agent fails', async () => {
    const analyst = randomUUID()
    await db.insert(schema.user).values({ id: analyst, name: 'C', email: `${analyst}@test.plano` })

    try {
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
          message: 'Couldn’t get a response. Try again.',
          retryable: true,
        })
        assert.doesNotMatch(text, /Gateway|secret|sk-live/)
      })

      assert.equal((await threadsOf(analyst)).length, 0)
    } finally {
      await db.delete(schema.user).where(eq(schema.user.id, analyst))
    }
  })

  it('aborts the agent on disconnect, logs nothing and discards the partial turn', async () => {
    const analyst = randomUUID()
    await db.insert(schema.user).values({ id: analyst, name: 'D', email: `${analyst}@test.plano` })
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

    try {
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
    } finally {
      await db.delete(schema.user).where(eq(schema.user.id, analyst))
    }
  })
})
