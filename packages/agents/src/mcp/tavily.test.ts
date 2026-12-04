import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { normalizeToolResultOutput, toolResultContentToText } from '@anvia/core/tool'
import { isMcpTool, type McpCustomTransport } from '@anvia/mcp'
import { createFakeMcpTransport, restoreEnv, TAVILY_REMOTE_TOOLS } from '../test-helpers'
import { createChatTools } from '../tools/tools'
import { connectTavilyMcp, TAVILY_MCP_MAX_CALLS } from './tavily'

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

describe('connectTavilyMcp', () => {
  const savedEnv = { TAVILY_API_KEY: process.env.TAVILY_API_KEY }

  afterEach(() => {
    restoreEnv(savedEnv)
  })

  it('throws a clean error when TAVILY_API_KEY is missing', async () => {
    delete process.env.TAVILY_API_KEY

    await assert.rejects(() => connectTavilyMcp(), /TAVILY_API_KEY/)
  })

  it('allowlists only tavily_search and tavily_extract without TAVILY_API_KEY when transport is injected', async () => {
    delete process.env.TAVILY_API_KEY

    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    const connection = await connectTavilyMcp({ transport: fake.transport })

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

  it('closes the client and throws when no allowed Tavily MCP tools are exposed', async () => {
    const fake = createFakeMcpTransport({
      tools: [
        { name: 'search', description: 'Search', inputSchema: { type: 'object' } },
        { name: 'extract', description: 'Extract', inputSchema: { type: 'object' } },
        { name: 'tavily_crawl', description: 'Crawl', inputSchema: { type: 'object' } },
        { name: 'tavily_map', description: 'Map', inputSchema: { type: 'object' } },
      ],
    })

    await assert.rejects(() => connectTavilyMcp({ transport: fake.transport }), /no allowed tools/i)
    assert.equal(fake.isClosed(), true)
  })

  it('surfaces the cause chain when the MCP connection fails', async () => {
    const fake = createFakeMcpTransport({
      failOnStart: new Error('fetch failed', {
        cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
      }),
    })

    await assert.rejects(
      () => connectTavilyMcp({ transport: fake.transport }),
      /Failed to connect to Tavily MCP: fetch failed <- connect ECONNREFUSED \(ECONNREFUSED\)/,
    )
  })

  it('retries once on a network failure', async () => {
    const fake = createFakeMcpTransport({ tools: TAVILY_REMOTE_TOOLS })
    let starts = 0
    const flaky: McpCustomTransport = {
      type: 'custom',
      create: (createOptions) => {
        starts++

        if (starts === 1) {
          return createFakeMcpTransport({
            failOnStart: new Error('fetch failed', {
              cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }),
            }),
          }).transport.create(createOptions)
        }

        return fake.transport.create(createOptions)
      },
    }

    const connection = await connectTavilyMcp({ transport: flaky })
    await connection.close()

    assert.equal(starts, 2)
  })

  it('does not retry an auth failure', async () => {
    let starts = 0
    const failing = createFakeMcpTransport({ failOnStart: new Error('HTTP 401 Unauthorized') })
    const counted: McpCustomTransport = {
      type: 'custom',
      create: (createOptions) => {
        starts++
        return failing.transport.create(createOptions)
      },
    }

    await assert.rejects(() => connectTavilyMcp({ transport: counted }), /401/)
    assert.equal(starts, 1)
  })

  it('caps total MCP tool calls at 6 across search and extract without invoking the remote server after the cap', async () => {
    assert.equal(TAVILY_MCP_MAX_CALLS, 6)

    const fake = createFakeMcpTransport({
      tools: TAVILY_REMOTE_TOOLS,
      onCall: (call) => `remote:${call.name}:${JSON.stringify(call.arguments)}`,
    })
    const connection = await connectTavilyMcp({ transport: fake.transport })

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
