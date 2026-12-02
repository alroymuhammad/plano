import type { McpServer, McpTool } from '@anvia/core/mcp'
import { ToolOutput } from '@anvia/core/tool'
import { McpClient, type McpClientTransport, type McpStreamableHttpTransport } from '@anvia/mcp'
import type { TavilyMcpConnection, TavilyMcpOptions } from '../types'

export const TAVILY_MCP_URL = 'https://mcp.tavily.com/mcp/'
export const TAVILY_MCP_MAX_CALLS = 6

const ALLOWED_REMOTE_TOOLS = new Set(['tavily_search', 'tavily_extract'])

function isAllowedTavilyTool(tool: McpTool): boolean {
  return ALLOWED_REMOTE_TOOLS.has(tool.mcp.remoteName)
}

function wrapWithCallCap(tool: McpTool, budget: { calls: number; maxCalls: number }): McpTool {
  return Object.freeze({
    ...tool,
    call: async (args, context) => {
      if (budget.calls >= budget.maxCalls) {
        return ToolOutput.content([
          {
            type: 'text',
            text: `Tavily MCP tool call limit of ${budget.maxCalls} reached. Answer with what you have.`,
          },
        ])
      }

      budget.calls++
      return tool.call(args, context)
    },
  })
}

function buildFilteredServer(server: McpServer, tools: readonly McpTool[]): McpServer {
  const filtered: {
    name: string
    tools: readonly McpTool[]
    serverInfo?: McpServer['serverInfo']
    capabilities?: McpServer['capabilities']
    instructions?: McpServer['instructions']
  } = {
    name: server.name,
    tools: Object.freeze([...tools]),
  }

  if (server.serverInfo !== undefined) {
    filtered.serverInfo = server.serverInfo
  }

  if (server.capabilities !== undefined) {
    filtered.capabilities = server.capabilities
  }

  if (server.instructions !== undefined) {
    filtered.instructions = server.instructions
  }

  return Object.freeze(filtered)
}

function createTavilyMcpTransport(apiKey: string): McpStreamableHttpTransport {
  return {
    type: 'streamableHttp',
    url: TAVILY_MCP_URL,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  }
}

function resolveTavilyTransport(transport?: McpClientTransport): McpClientTransport {
  if (transport) {
    return transport
  }

  const apiKey = process.env.TAVILY_API_KEY?.trim()

  if (!apiKey) {
    throw new Error('Set TAVILY_API_KEY before connecting to Tavily MCP')
  }

  return createTavilyMcpTransport(apiKey)
}

export async function connectTavilyMcp(
  options: TavilyMcpOptions = {},
): Promise<TavilyMcpConnection> {
  const maxCalls = options.maxCalls ?? TAVILY_MCP_MAX_CALLS
  const budget = { calls: 0, maxCalls }
  const client = new McpClient({
    name: 'tavily',
    versionNegotiation: { mode: 'auto' },
    transport: resolveTavilyTransport(options.transport),
  })

  try {
    const rawServer = await client.connect({ abortSignal: options.signal })
    const allowedTools = rawServer.tools
      .filter(isAllowedTavilyTool)
      .map((tool) => wrapWithCallCap(tool, budget))

    if (allowedTools.length === 0) {
      throw new Error('Tavily MCP server exposed no allowed tools (tavily_search, tavily_extract)')
    }

    return {
      server: buildFilteredServer(rawServer, allowedTools),
      close: () => client.close(),
    }
  } catch (error) {
    await client.close().catch(() => {})
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Failed to connect to Tavily MCP: ${detail}`, { cause: error })
  }
}
