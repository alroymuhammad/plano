import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, it, type TestContext } from 'node:test'
import type { McpCustomTransport, McpTransport } from '@anvia/mcp'
import { connectTavilyMcp } from '../../mcp/tavily'
import { findDocuments } from './index'

type FakeToolDef = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

type FakeRemoteCall = {
  name: string
  arguments: unknown
}

type StreamReply = { text: string } | { tool: string; input: object } | { error: Error }

type GatewayRequest = {
  messages: { role: string; content: unknown }[]
  tools?: { type: string; function: { name: string } }[]
  stream?: boolean
}

function createFakeMcpTransport(options: {
  tools?: FakeToolDef[]
  failOnStart?: Error
  onCall?: (call: FakeRemoteCall) => string
}) {
  const remoteCalls: FakeRemoteCall[] = []
  let closed = false

  const transport: McpCustomTransport = {
    type: 'custom',
    create: () => {
      const inner: McpTransport = {
        async start() {
          if (options.failOnStart) {
            throw options.failOnStart
          }
        },
        async send(message) {
          const msg = message as {
            id?: string | number
            method?: string
            params?: Record<string, unknown>
          }

          if (msg.id === undefined) {
            return
          }

          if (msg.method === 'initialize') {
            queueMicrotask(() => {
              inner.onmessage?.({
                jsonrpc: '2.0',
                id: msg.id!,
                result: {
                  protocolVersion: String(msg.params?.protocolVersion ?? '2025-11-25'),
                  capabilities: { tools: {} },
                  serverInfo: { name: 'tavily-remote', version: '1.0.0' },
                },
              })
            })
            return
          }

          if (msg.method === 'tools/list') {
            queueMicrotask(() => {
              inner.onmessage?.({
                jsonrpc: '2.0',
                id: msg.id!,
                result: {
                  tools: options.tools ?? [],
                },
              })
            })
            return
          }

          if (msg.method === 'tools/call') {
            const call: FakeRemoteCall = {
              name: String(msg.params?.name),
              arguments: msg.params?.arguments,
            }
            remoteCalls.push(call)
            const text = options.onCall ? options.onCall(call) : `result:${call.name}`
            queueMicrotask(() => {
              inner.onmessage?.({
                jsonrpc: '2.0',
                id: msg.id!,
                result: {
                  content: [{ type: 'text', text }],
                },
              })
            })
            return
          }

          queueMicrotask(() => {
            inner.onmessage?.({
              jsonrpc: '2.0',
              id: msg.id!,
              error: {
                code: -32601,
                message: `Method not found: ${msg.method}`,
              },
            })
          })
        },
        async close() {
          closed = true
          inner.onclose?.()
        },
      }
      return inner
    },
  }

  return {
    transport,
    remoteCalls,
    isClosed: () => closed,
  }
}

const TAVILY_REMOTE_TOOLS: FakeToolDef[] = [
  {
    name: 'tavily_search',
    description: 'Search the web',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
  },
  {
    name: 'tavily_extract',
    description: 'Extract web page content',
    inputSchema: { type: 'object', properties: { urls: { type: 'array' } } },
  },
  {
    name: 'tavily_crawl',
    description: 'Crawl a site',
    inputSchema: { type: 'object', properties: { url: { type: 'string' } } },
  },
  {
    name: 'tavily_map',
    description: 'Map a site',
    inputSchema: { type: 'object', properties: { url: { type: 'string' } } },
  },
]

function chunk(delta: object, finishReason: string | null = null) {
  return `data: ${JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`
}

function mockPipelineGateway(
  t: TestContext,
  options: {
    completions: object[]
    streamReplies: StreamReply[]
    onStreamRequest?: (req: GatewayRequest, init?: RequestInit) => void
  },
) {
  const completions = [...options.completions]
  const streamReplies = [...options.streamReplies]
  const streamRequests: GatewayRequest[] = []

  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const parsed: GatewayRequest = JSON.parse(String(init?.body))

    if (!parsed.stream) {
      const next = completions.shift()

      if (!next) {
        throw new Error('Unexpected non-streaming completion request')
      }

      return Response.json({
        id: 'chatcmpl-structured',
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: JSON.stringify(next) },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      })
    }

    streamRequests.push(parsed)
    options.onStreamRequest?.(parsed, init)

    const reply = streamReplies.shift()

    if (!reply) {
      throw new Error('Unexpected streaming agent request')
    }

    if ('error' in reply) {
      return Response.json(
        { error: { message: reply.error.message, type: 'invalid_request_error' } },
        { status: 400 },
      )
    }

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

  return { streamRequests }
}

const IN_SCOPE_RESPONSE = { inScope: true, message: '' }

const EMPTY_PLAN_RESPONSE = {
  city: 'Kota Surabaya',
  province: 'Jawa Timur',
  levels: [
    { level: 'national', needed: false, reason: 'Not needed for test.' },
    { level: 'province', needed: false, reason: 'Not needed for test.' },
    { level: 'city', needed: false, reason: 'Not needed for test.' },
  ],
  rules: [],
}

const EMPTY_ANSWER_RESPONSE = {
  levels: EMPTY_PLAN_RESPONSE.levels,
  notFound: [],
  documents: [],
}

describe('findDocuments Tavily MCP clarify step', () => {
  const savedEnv = {
    GATEWAY_API_KEY: process.env.GATEWAY_API_KEY,
    GATEWAY_BASE_URL: process.env.GATEWAY_BASE_URL,
    TAVILY_API_KEY: process.env.TAVILY_API_KEY,
  }

  beforeEach(() => {
    process.env.GATEWAY_API_KEY = 'test-gateway-key'
    process.env.GATEWAY_BASE_URL = 'https://gateway.example.test/v1'
  })

  afterEach(() => {
    if (savedEnv.GATEWAY_API_KEY === undefined) {
      delete process.env.GATEWAY_API_KEY
    } else {
      process.env.GATEWAY_API_KEY = savedEnv.GATEWAY_API_KEY
    }

    if (savedEnv.GATEWAY_BASE_URL === undefined) {
      delete process.env.GATEWAY_BASE_URL
    } else {
      process.env.GATEWAY_BASE_URL = savedEnv.GATEWAY_BASE_URL
    }

    if (savedEnv.TAVILY_API_KEY === undefined) {
      delete process.env.TAVILY_API_KEY
    } else {
      process.env.TAVILY_API_KEY = savedEnv.TAVILY_API_KEY
    }
  })

  it('exposes only search and extract MCP tools during clarify and closes the session on success', async (t) => {
    const fake = createFakeMcpTransport({
      tools: TAVILY_REMOTE_TOOLS,
      onCall: (call) => `remote:${call.name}`,
    })
    const { streamRequests } = mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE, EMPTY_PLAN_RESPONSE, EMPTY_ANSWER_RESPONSE],
      streamReplies: [
        { tool: 'tavily_search', input: { query: 'RTRW Kota Surabaya' } },
        {
          tool: 'tavily_extract',
          input: { urls: ['https://peraturan.bpk.go.id/Details/123'] },
        },
        { text: 'Perda Kota Surabaya Nomor 3 Tahun 2025 berlaku.' },
      ],
    })

    const result = await findDocuments('RTRW Kota Surabaya', {
      connectMcp: (mcpOptions) =>
        connectTavilyMcp({
          ...mcpOptions,
          apiKey: 'tvly-test',
          transport: fake.transport,
        }),
    })

    assert.equal(result.status, 'found')
    assert.equal(fake.isClosed(), true)
    assert.deepEqual(
      streamRequests[0].tools?.map((tool) => tool.function.name),
      ['tavily_search', 'tavily_extract'],
    )
    assert.deepEqual(
      fake.remoteCalls.map((call) => call.name),
      ['tavily_search', 'tavily_extract'],
    )
    const instructionsText = JSON.stringify(streamRequests[0].messages)
    assert.match(instructionsText, /peraturan\.go\.id/)
    assert.match(instructionsText, /peraturan\.bpk\.go\.id/)
    assert.match(instructionsText, /JDIH/i)
    assert.match(instructionsText, /extract/i)
  })

  it('enforces the 6-call MCP cap during clarify without invoking the remote server after 6 calls', async (t) => {
    const fake = createFakeMcpTransport({
      tools: TAVILY_REMOTE_TOOLS,
      onCall: (call) => `remote:${call.name}:${JSON.stringify(call.arguments)}`,
    })
    const { streamRequests } = mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE, EMPTY_PLAN_RESPONSE, EMPTY_ANSWER_RESPONSE],
      streamReplies: [
        { tool: 'tavily_search', input: { query: 'q1' } },
        { tool: 'tavily_search', input: { query: 'q2' } },
        { tool: 'tavily_search', input: { query: 'q3' } },
        { tool: 'tavily_search', input: { query: 'q4' } },
        { tool: 'tavily_extract', input: { urls: ['https://peraturan.bpk.go.id/Details/1'] } },
        { tool: 'tavily_extract', input: { urls: ['https://peraturan.bpk.go.id/Details/2'] } },
        { tool: 'tavily_search', input: { query: 'q7-over-cap' } },
        { text: 'Clarified with capped results.' },
      ],
    })

    const result = await findDocuments('PBG gedung kantor di Surabaya', {
      connectMcp: (mcpOptions) =>
        connectTavilyMcp({
          ...mcpOptions,
          apiKey: 'tvly-test',
          transport: fake.transport,
        }),
    })

    assert.equal(result.status, 'found')
    assert.equal(fake.remoteCalls.length, 6)
    assert.equal(fake.isClosed(), true)
    assert.match(JSON.stringify(streamRequests.at(-1)?.messages), /limit of 6 reached/i)
  })

  it('closes the MCP session in finally when the clarify agent errors', async (t) => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [{ error: new Error('gateway exploded') }],
    })

    await assert.rejects(
      () =>
        findDocuments('RTRW Kota Surabaya', {
          connectMcp: (mcpOptions) =>
            connectTavilyMcp({
              ...mcpOptions,
              apiKey: 'tvly-test',
              transport: fake.transport,
            }),
        }),
      /gateway exploded/,
    )

    assert.equal(fake.isClosed(), true)
  })

  it('closes the MCP session in finally when cancelled via AbortSignal', async (t) => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    const controller = new AbortController()
    mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [{ text: 'should not be returned' }],
      onStreamRequest: (_req, init) => {
        controller.abort(new Error('user cancelled'))

        if (init?.signal?.aborted) {
          throw init.signal.reason
        }
      },
    })

    await assert.rejects(
      () =>
        findDocuments('RTRW Kota Surabaya', {
          signal: controller.signal,
          connectMcp: (mcpOptions) =>
            connectTavilyMcp({
              ...mcpOptions,
              apiKey: 'tvly-test',
              transport: fake.transport,
            }),
        }),
      /user cancelled|abort/i,
    )

    assert.equal(fake.isClosed(), true)
  })

  it('surfaces a clean error when TAVILY_API_KEY is missing', async (t) => {
    delete process.env.TAVILY_API_KEY
    mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [],
    })

    await assert.rejects(() => findDocuments('RTRW Kota Surabaya'), /TAVILY_API_KEY/)
  })

  it('surfaces a clean error when the MCP connection fails', async (t) => {
    const fake = createFakeMcpTransport({
      failOnStart: new Error('ECONNREFUSED'),
    })
    mockPipelineGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [],
    })

    await assert.rejects(
      () =>
        findDocuments('RTRW Kota Surabaya', {
          connectMcp: (mcpOptions) =>
            connectTavilyMcp({
              ...mcpOptions,
              apiKey: 'tvly-test',
              transport: fake.transport,
            }),
        }),
      /Failed to connect to Tavily MCP:.*ECONNREFUSED/,
    )
  })
})
