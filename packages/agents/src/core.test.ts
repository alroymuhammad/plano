import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it, type TestContext } from 'node:test'
import { createTool, type MemoryCompactorInput } from '@anvia/core'
import type { McpServer, McpTool } from '@anvia/core/mcp'
import { ToolOutput } from '@anvia/core/tool'
import { createDb, createMemoryStore } from '@plano/db'
import { z } from 'zod'
import { DEFAULT_COMPACTION, runAgent } from './core'

type Reply = { text: string } | { tool: string; input: object }
type Request = {
  messages: { role: string; content: unknown }[]
  tools?: { type: string; function: { name: string } }[]
  max_tokens?: number
  stream?: boolean
}

function chunk(delta: object, finishReason: string | null = null) {
  return `data: ${JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`
}

function mockGateway(t: TestContext, replies: Reply[], summaryText = 'SUMMARY') {
  const requests: Request[] = []

  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const parsed: Request = JSON.parse(String(init?.body))
    requests.push(parsed)

    if (!parsed.stream) {
      return Response.json({
        id: 'chatcmpl-compaction',
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: summaryText },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      })
    }

    const reply = replies.shift()

    if (!reply) throw new Error('Unexpected model request')

    const body =
      'text' in reply
        ? chunk({ role: 'assistant', content: reply.text }) + chunk({}, 'stop')
        : chunk({
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: randomUUID(),
                type: 'function',
                function: { name: reply.tool, arguments: JSON.stringify(reply.input) },
              },
            ],
          }) + chunk({}, 'tool_calls')

    return new Response(`${body}data: [DONE]\n\n`, {
      headers: { 'content-type': 'text/event-stream' },
    })
  })

  return requests
}

function stubCompactor() {
  const calls: MemoryCompactorInput[] = []

  return {
    calls,
    compactor: async (input: MemoryCompactorInput) => {
      calls.push(input)
      return { summary: `SUMMARY ${calls.length}` }
    },
  }
}

async function drain(events: AsyncIterable<unknown>) {
  for await (const _event of events) {
  }
}

describe('runAgent compaction', () => {
  const db = createDb(process.env.DATABASE_URL!)
  const memory = createMemoryStore(db)
  const sessions: { sessionId: string; userId: string }[] = []
  const savedEnv = {
    GATEWAY_API_KEY: process.env.GATEWAY_API_KEY,
    GATEWAY_BASE_URL: process.env.GATEWAY_BASE_URL,
  }

  function newSession() {
    const session = { sessionId: randomUUID(), userId: randomUUID() }
    sessions.push(session)
    return session
  }

  before(() => {
    process.env.GATEWAY_API_KEY = 'test-gateway-key'
    process.env.GATEWAY_BASE_URL = 'https://gateway.example.test/v1'
  })

  after(async () => {
    for (const session of sessions) await memory.clear({ scope: session })

    await db.$client.end()
    Object.assign(process.env, savedEnv)
  })

  it('summarizes older turns once history crosses afterTokens and keeps the recent turns', async (t) => {
    const session = newSession()
    const { calls, compactor } = stubCompactor()
    const turns = [1, 2, 3, 4, 5].map((n) => ({
      prompt: `Fakta ${n}: ${'k'.repeat(400)}`,
      reply: `Dicatat ${n}: ${'d'.repeat(400)}`,
    }))
    const requests = mockGateway(
      t,
      [...turns, ...turns].map((turn) => ({ text: turn.reply })),
    )

    async function converse(session: { sessionId: string; userId: string }, afterTokens: number) {
      for (const turn of turns) {
        await drain(
          runAgent({
            prompt: turn.prompt,
            tools: [],
            memory,
            session,
            compaction: { afterTokens, recentTurns: 2, compactor },
          }),
        )
      }
    }

    await converse(newSession(), 100_000)

    assert.equal(calls.length, 0, 'compacted below afterTokens')

    await converse(session, 500)

    assert.ok(calls.length > 0, 'never compacted')
    assert.match(JSON.stringify(calls[0].messages), /Fakta 1:/)
    assert.doesNotMatch(JSON.stringify(calls.at(-1)!.messages), /Fakta [34]:/)

    const lastRequest = JSON.stringify(requests.at(-1)!.messages)

    assert.match(lastRequest, new RegExp(`SUMMARY ${calls.length}`))
    assert.doesNotMatch(lastRequest, /Fakta 1:|Dicatat 1:/)
    assert.match(lastRequest, /Fakta 3:.*Dicatat 3:.*Fakta 4:.*Dicatat 4:.*Fakta 5:/)

    const snapshot = await memory.compaction.snapshot({ scope: session })

    assert.equal(snapshot.messages[0].role, 'system')
    assert.ok(
      snapshot.messages.length < turns.length * 2,
      `working memory holds ${snapshot.messages.length} messages`,
    )
  })

  it('summarizes older tool results within a run and keeps the recent tool turns', async (t) => {
    const session = newSession()
    const { calls, compactor } = stubCompactor()
    const lookup = createTool({
      name: 'lookup',
      description: 'Look up a provision.',
      inputSchema: z.object({ n: z.number() }),
      handler: ({ n }) => `Hasil ${n}: ${'h'.repeat(800)}`,
    })
    const requests = mockGateway(t, [
      { tool: 'lookup', input: { n: 1 } },
      { tool: 'lookup', input: { n: 2 } },
      { tool: 'lookup', input: { n: 3 } },
      { tool: 'lookup', input: { n: 4 } },
      { text: 'Selesai' },
    ])

    await drain(
      runAgent({
        prompt: 'Cari ketentuan KDB',
        tools: [lookup],
        memory,
        session,
        compaction: { afterTokens: 500, recentToolTurns: 2, compactor },
      }),
    )

    assert.ok(calls.length > 0, 'never compacted')
    assert.match(JSON.stringify(calls[0].messages), /Hasil 1:/)

    const lastRequest = JSON.stringify(requests.at(-1)!.messages)

    assert.match(lastRequest, /SUMMARY/)
    assert.doesNotMatch(lastRequest, /Hasil 1:|Hasil 2:/)
    assert.match(lastRequest, /Hasil 3:.*Hasil 4:/)
    assert.match(lastRequest, /Cari ketentuan KDB/)
  })

  it('passes default and overridden maxTokens to the summary compactor', async (t) => {
    const turns = [1, 2, 3, 4].map((n) => ({
      prompt: `Fakta ${n}: ${'k'.repeat(400)}`,
      reply: `Dicatat ${n}: ${'d'.repeat(400)}`,
    }))
    const requests = mockGateway(
      t,
      [...turns, ...turns].map((turn) => ({ text: turn.reply })),
    )

    async function runWith(maxTokens?: number) {
      const session = newSession()

      for (const turn of turns) {
        await drain(
          runAgent({
            prompt: turn.prompt,
            tools: [],
            memory,
            session,
            compaction: { afterTokens: 500, recentTurns: 2, maxTokens },
          }),
        )
      }
    }

    await runWith()

    const defaultCompactionRequests = requests.filter((req) => !req.stream)

    assert.ok(defaultCompactionRequests.length > 0, 'never compacted with default maxTokens')
    assert.equal(defaultCompactionRequests[0].max_tokens, DEFAULT_COMPACTION.maxTokens)

    const seenBefore = defaultCompactionRequests.length

    await runWith(2_048)

    const overrideCompactionRequests = requests.filter((req) => !req.stream).slice(seenBefore)

    assert.ok(overrideCompactionRequests.length > 0, 'never compacted with overridden maxTokens')
    assert.equal(overrideCompactionRequests[0].max_tokens, 2_048)
  })
})

describe('runAgent mcpServers', () => {
  const savedEnv = {
    GATEWAY_API_KEY: process.env.GATEWAY_API_KEY,
    GATEWAY_BASE_URL: process.env.GATEWAY_BASE_URL,
  }

  before(() => {
    process.env.GATEWAY_API_KEY = 'test-gateway-key'
    process.env.GATEWAY_BASE_URL = 'https://gateway.example.test/v1'
  })

  after(() => {
    Object.assign(process.env, savedEnv)
  })

  it('exposes MCP server tools to the model and executes an MCP tool call', async (t) => {
    const toolCalls: unknown[] = []
    const mcpTool: McpTool = {
      name: 'tavily_search',
      mcp: { serverName: 'tavily', remoteName: 'tavily_search' },
      definition: () => ({
        name: 'tavily_search',
        description: 'Search the public web.',
        parameters: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
      }),
      parseInput: (args) => args,
      call: async (args) => {
        toolCalls.push(args)
        return ToolOutput.content([
          { type: 'text', text: 'Perda Kota Surabaya Nomor 3 Tahun 2025 tentang RTRW' },
        ])
      },
    }
    const mcpServer: McpServer = {
      name: 'tavily',
      tools: [mcpTool],
    }
    const requests = mockGateway(t, [
      { tool: 'tavily_search', input: { query: 'RTRW Kota Surabaya' } },
      { text: 'Ditemukan Perda Kota Surabaya Nomor 3 Tahun 2025.' },
    ])

    const text = await runAgent({
      prompt: 'Cari RTRW Kota Surabaya',
      tools: [],
      mcpServers: [mcpServer],
    }).text

    assert.equal(text, 'Ditemukan Perda Kota Surabaya Nomor 3 Tahun 2025.')
    assert.deepEqual(toolCalls, [{ query: 'RTRW Kota Surabaya' }])
    assert.deepEqual(
      requests[0].tools?.map((tool) => tool.function.name),
      ['tavily_search'],
    )
    assert.match(
      JSON.stringify(requests[1].messages),
      /Perda Kota Surabaya Nomor 3 Tahun 2025 tentang RTRW/,
    )
  })
})
