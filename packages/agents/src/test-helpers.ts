import { createHash, randomUUID } from 'node:crypto'
import type { TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { EmbeddingModel } from '@anvia/core/embeddings'
import type { McpCustomTransport, McpTransport } from '@anvia/mcp'
import type { PassageEnricher, PassageTopic } from './types'

const QDRANT_URL = process.env.QDRANT_URL || 'http://localhost:6333'

export const OCR_DATA_DIR = fileURLToPath(new URL('../data/tessdata', import.meta.url))

export function fakeEmbeddingModel({ fail = false }: { fail?: boolean } = {}): EmbeddingModel {
  return {
    provider: 'fake',
    modelId: 'fake-1536',
    dimensions: 1536,
    maxBatchSize: 100,
    async embedTexts(texts) {
      if (fail) throw new Error('Embedding failed (test)')

      return texts.map((document) => {
        const digest = createHash('sha256').update(document).digest()

        return {
          document,
          vector: Array.from({ length: 1536 }, (_, i) => 1 + digest[i % digest.length] / 255),
        }
      })
    },
  }
}

export function fakeEnricher({
  topics = [],
  tags = [],
}: {
  topics?: PassageTopic[]
  tags?: string[]
} = {}): PassageEnricher {
  return async (passages) => passages.map((passage) => ({ index: passage.index, topics, tags }))
}

export async function qdrantRest(method: string, path: string, body?: object) {
  const headers: Record<string, string> = { 'content-type': 'application/json' }

  if (process.env.QDRANT_API_KEY) headers['api-key'] = process.env.QDRANT_API_KEY

  const response = await fetch(`${QDRANT_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(`${method} ${path} failed: ${response.status} ${await response.text()}`)
  }

  return (await response.json()).result
}

export function textPdf(pages: string[][]): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]

  pages.forEach((lines, i) => {
    const text = lines.map((line) => `(${line.replace(/[\\()]/g, '\\$&')}) Tj T*`).join('\n')
    const content = `BT /F1 12 Tf 56 780 Td 14 TL\n${text}\nET`

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    )
  })

  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xrefAt = pdf.length

  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  pdf += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`

  return Buffer.from(pdf, 'latin1')
}

export type FakeToolDef = {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export type FakeRemoteCall = {
  name: string
  arguments: unknown
}

export const TAVILY_REMOTE_TOOLS: FakeToolDef[] = [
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

export function createFakeMcpTransport(options: {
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

export type SseReply = { text: string } | { tool: string; input: object }

export function sseChunk(delta: object, finishReason: string | null = null) {
  return `data: ${JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion.chunk',
    created: 0,
    model: 'test',
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`
}

export function sseReplyResponse(reply: SseReply) {
  const body =
    'text' in reply
      ? sseChunk({ role: 'assistant', content: reply.text }) + sseChunk({}, 'stop')
      : sseChunk({
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: randomUUID(),
              type: 'function',
              function: { name: reply.tool, arguments: JSON.stringify(reply.input) },
            },
          ],
        }) + sseChunk({}, 'tool_calls')

  return new Response(`${body}data: [DONE]\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  })
}

export function restoreEnv(saved: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
}

export type GatewayRequest = {
  messages: { role: string; content: unknown }[]
  tools?: { type: string; function: { name: string } }[]
  max_tokens?: number
  stream?: boolean
}

export type GatewayStreamReply = SseReply | { error: Error }

export function mockGateway(
  t: TestContext,
  options: {
    streamReplies: GatewayStreamReply[]
    completions?: object[]
    summaryText?: string
    onStreamRequest?: (req: GatewayRequest, init?: RequestInit) => void
  },
) {
  const completions = options.completions ? [...options.completions] : undefined
  const streamReplies = [...options.streamReplies]
  const requests: GatewayRequest[] = []
  const streamRequests: GatewayRequest[] = []

  t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const parsed: GatewayRequest = JSON.parse(String(init?.body))
    requests.push(parsed)

    if (!parsed.stream) {
      let content = options.summaryText ?? 'SUMMARY'

      if (completions) {
        const next = completions.shift()

        if (!next) {
          throw new Error('Unexpected non-streaming completion request')
        }

        content = JSON.stringify(next)
      }

      return Response.json({
        id: 'chatcmpl-test',
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content },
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
      throw new Error('Unexpected model request')
    }

    if ('error' in reply) {
      return Response.json(
        { error: { message: reply.error.message, type: 'invalid_request_error' } },
        { status: 400 },
      )
    }

    return sseReplyResponse(reply)
  })

  return { requests, streamRequests }
}
