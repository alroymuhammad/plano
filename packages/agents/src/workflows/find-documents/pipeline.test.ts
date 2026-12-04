import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import {
  createFakeMcpTransport,
  mockGateway,
  restoreEnv,
  TAVILY_REMOTE_TOOLS,
} from '../../test-helpers'
import { findDocuments } from './index'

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

const EMPTY_SELECTION_RESPONSE = { notFound: [], documents: [] }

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
    restoreEnv(savedEnv)
  })

  it('exposes only search and extract MCP tools during clarify and closes the session on success', async (t) => {
    delete process.env.TAVILY_API_KEY

    const fake = createFakeMcpTransport({
      tools: TAVILY_REMOTE_TOOLS,
      onCall: (call) => `remote:${call.name}`,
    })
    const { streamRequests } = mockGateway(t, {
      completions: [
        IN_SCOPE_RESPONSE,
        EMPTY_PLAN_RESPONSE,
        EMPTY_SELECTION_RESPONSE,
        EMPTY_ANSWER_RESPONSE,
      ],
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
      mcpTransport: fake.transport,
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
    const { streamRequests } = mockGateway(t, {
      completions: [
        IN_SCOPE_RESPONSE,
        EMPTY_PLAN_RESPONSE,
        EMPTY_SELECTION_RESPONSE,
        EMPTY_ANSWER_RESPONSE,
      ],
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
      mcpTransport: fake.transport,
    })

    assert.equal(result.status, 'found')
    assert.equal(fake.remoteCalls.length, 6)
    assert.equal(fake.isClosed(), true)
    assert.match(JSON.stringify(streamRequests.at(-1)?.messages), /limit of 6 reached/i)
  })

  it('closes the MCP session in finally when the clarify agent errors', async (t) => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    mockGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [{ error: new Error('gateway exploded') }],
    })

    await assert.rejects(
      () =>
        findDocuments('RTRW Kota Surabaya', {
          mcpTransport: fake.transport,
        }),
      /gateway exploded/,
    )

    assert.equal(fake.isClosed(), true)
  })

  it('closes the MCP session in finally when cancelled via AbortSignal', async (t) => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    const controller = new AbortController()
    mockGateway(t, {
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
          mcpTransport: fake.transport,
        }),
      /user cancelled|abort/i,
    )

    assert.equal(fake.isClosed(), true)
  })

  it('surfaces a clean error when TAVILY_API_KEY is missing', async (t) => {
    delete process.env.TAVILY_API_KEY
    mockGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [],
    })

    await assert.rejects(() => findDocuments('RTRW Kota Surabaya'), /TAVILY_API_KEY/)
  })

  it('surfaces a clean error when the MCP connection fails', async (t) => {
    const fake = createFakeMcpTransport({
      failOnStart: new Error('ECONNREFUSED'),
    })
    mockGateway(t, {
      completions: [IN_SCOPE_RESPONSE],
      streamReplies: [],
    })

    await assert.rejects(
      () =>
        findDocuments('RTRW Kota Surabaya', {
          mcpTransport: fake.transport,
        }),
      /Failed to connect to Tavily MCP:.*ECONNREFUSED/,
    )
  })
})
