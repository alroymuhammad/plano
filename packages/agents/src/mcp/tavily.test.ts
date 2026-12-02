import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { normalizeToolResultOutput, toolResultContentToText } from '@anvia/core/tool'
import { isMcpTool, type McpCustomTransport, type McpTransport } from '@anvia/mcp'
import { createChatTools } from '../tools/tools'
import {
  connectTavilyMcp,
  createTavilyMcpTransport,
  TAVILY_MCP_MAX_CALLS,
  TAVILY_MCP_URL,
} from './tavily'

type FakeToolDef = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

type FakeRemoteCall = {
  name: string
  arguments: unknown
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

function resultText(output: unknown): string {
  const normalized = normalizeToolResultOutput(output)

  if (normalized.type === 'content') {
    return toolResultContentToText(normalized.value)
  }

  if (normalized.type === 'text') {
    return normalized.value
  }

  return JSON.stringify(normalized)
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
  {
    name: 'tavily_research',
    description: 'Deep research',
    inputSchema: { type: 'object', properties: { input: { type: 'string' } } },
  },
]

describe('connectTavilyMcp', () => {
  const savedApiKey = process.env.TAVILY_API_KEY

  afterEach(() => {
    if (savedApiKey === undefined) {
      delete process.env.TAVILY_API_KEY
    } else {
      process.env.TAVILY_API_KEY = savedApiKey
    }
  })

  it('throws a clean error when TAVILY_API_KEY is missing', async () => {
    delete process.env.TAVILY_API_KEY

    await assert.rejects(() => connectTavilyMcp(), /TAVILY_API_KEY/)
  })

  it('builds a streamableHttp transport for Tavily remote MCP with Bearer auth', () => {
    const transport = createTavilyMcpTransport('tvly-secret-key')

    assert.equal(transport.type, 'streamableHttp')
    assert.equal(transport.url, TAVILY_MCP_URL)
    assert.equal(transport.url, 'https://mcp.tavily.com/mcp/')
    assert.deepEqual(transport.headers, { Authorization: 'Bearer tvly-secret-key' })
  })

  it('allowlists only search and extract tools and exposes a close handle', async () => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    const connection = await connectTavilyMcp({
      apiKey: 'tvly-test',
      transport: fake.transport,
    })

    try {
      assert.deepEqual(
        connection.server.tools.map((tool) => tool.name),
        ['tavily_search', 'tavily_extract'],
      )
      assert.ok(connection.server.tools.every((tool) => isMcpTool(tool)))
      assert.equal(fake.isClosed(), false)
    } finally {
      await connection.close()
    }

    assert.equal(fake.isClosed(), true)
  })

  it('allowlists bare search and extract names while blocking crawl and map', async () => {
    const fake = createFakeMcpTransport({
      tools: [
        { name: 'search', description: 'Search', inputSchema: { type: 'object' } },
        { name: 'extract', description: 'Extract', inputSchema: { type: 'object' } },
        { name: 'crawl', description: 'Crawl', inputSchema: { type: 'object' } },
        { name: 'map', description: 'Map', inputSchema: { type: 'object' } },
      ],
    })
    const connection = await connectTavilyMcp({
      apiKey: 'tvly-test',
      transport: fake.transport,
    })

    try {
      assert.deepEqual(
        connection.server.tools.map((tool) => tool.name),
        ['search', 'extract'],
      )
    } finally {
      await connection.close()
    }
  })

  it('surfaces a clean error when the MCP connection fails', async () => {
    const fake = createFakeMcpTransport({
      failOnStart: new Error('ECONNREFUSED'),
    })

    await assert.rejects(
      () =>
        connectTavilyMcp({
          apiKey: 'tvly-test',
          transport: fake.transport,
        }),
      /Failed to connect to Tavily MCP:.*ECONNREFUSED/,
    )
  })

  it('caps total MCP tool calls at 6 across search and extract without invoking the remote server after the cap', async () => {
    assert.equal(TAVILY_MCP_MAX_CALLS, 6)

    const fake = createFakeMcpTransport({
      tools: TAVILY_REMOTE_TOOLS,
      onCall: (call) => `remote:${call.name}:${JSON.stringify(call.arguments)}`,
    })
    const connection = await connectTavilyMcp({
      apiKey: 'tvly-test',
      transport: fake.transport,
    })

    try {
      const searchTool = connection.server.tools.find((tool) => tool.name === 'tavily_search')
      const extractTool = connection.server.tools.find((tool) => tool.name === 'tavily_extract')

      assert.ok(searchTool)
      assert.ok(extractTool)

      for (let i = 1; i <= 4; i++) {
        const out = await searchTool.call({ query: `q${i}` })
        assert.match(resultText(out), new RegExp(`remote:tavily_search:.*"q${i}"`))
      }

      for (let i = 1; i <= 2; i++) {
        const out = await extractTool.call({ urls: [`https://example.com/${i}`] })
        assert.match(resultText(out), new RegExp(`remote:tavily_extract:.*example.com/${i}`))
      }

      assert.equal(fake.remoteCalls.length, 6)

      const seventh = await searchTool.call({ query: 'q7' })
      assert.match(resultText(seventh), /limit of 6 reached/i)

      const eighth = await extractTool.call({ urls: ['https://example.com/8'] })
      assert.match(resultText(eighth), /limit of 6 reached/i)

      assert.equal(fake.remoteCalls.length, 6)
    } finally {
      await connection.close()
    }
  })

  it('does not break AI Chat tools when TAVILY_API_KEY is unset', () => {
    delete process.env.TAVILY_API_KEY

    const chatTools = createChatTools()

    assert.ok(chatTools.some((tool) => tool.name === 'webSearch'))
  })
})
