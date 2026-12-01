import { appendUniqueChatSources, isSafeExternalUrl, parseChatSource } from '@plano/shared'
import { createHttpClientTransport, type ClientStreamRequest, type UIMessage } from '@plano/ui/chat'
import { apiJson } from '../../lib/api'
import type { ChatDocumentContext, ChatSource, ChatThread, PersistedChatMessage } from './types'

export { isSafeExternalUrl }

export const MAX_MESSAGE_LENGTH = 4000
export const MAX_THREAD_TITLE_LENGTH = 200
export const MAX_DOCUMENT_TITLE_LENGTH = 200
export const MAX_DOCUMENT_CONTEXT_LENGTH = 12_000

export async function listChatThreads(): Promise<ChatThread[]> {
  return (await apiJson<{ threads: ChatThread[] }>('/api/chat/threads')).threads
}

export async function getChatThread(
  id: string,
): Promise<{ thread: ChatThread; messages: PersistedChatMessage[] }> {
  return apiJson<{ thread: ChatThread; messages: PersistedChatMessage[] }>(
    `/api/chat/threads/${encodeURIComponent(id)}`,
  )
}

export async function renameChatThread(id: string, title: string): Promise<ChatThread> {
  const body = JSON.stringify({ title })

  return (
    await apiJson<{ thread: ChatThread }>(`/api/chat/threads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body,
    })
  ).thread
}

export async function deleteChatThread(id: string): Promise<void> {
  await apiJson<{ deleted: true; id: string }>(`/api/chat/threads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

function lastUserMessage(request: ClientStreamRequest) {
  if (request.type !== 'messages') {
    return undefined
  }

  return request.messages.filter((message) => message.role === 'user').at(-1)
}

function lastUserText(request: ClientStreamRequest) {
  const content = lastUserMessage(request)?.content

  if (typeof content === 'string') {
    return content
  }

  return (content ?? [])
    .map((part) => ('text' in part && typeof part.text === 'string' ? part.text : ''))
    .join('')
}

// The turn id travels as metadata on the user message, so a retry resends the same id.
function lastUserTurnId(request: ClientStreamRequest) {
  const turnId = lastUserMessage(request)?.metadata?.turnId

  return typeof turnId === 'string' ? turnId : undefined
}

export function createChatTransport(
  threadId: string | undefined,
  tools: { webSearch: boolean; librarySearch: boolean },
  getDocumentContext?: () => ChatDocumentContext | undefined,
  libraryDocumentIds: string[] = [],
) {
  return createHttpClientTransport({
    endpoint: '/api/chat/messages',
    format: 'sse',
    headers: { 'content-type': 'application/json' },
    body: ({ request }) => {
      const payload: {
        turnId?: string
        threadId?: string
        message: string
        tools: { webSearch: boolean; librarySearch: boolean }
        documentContext?: ChatDocumentContext
        libraryDocumentIds?: string[]
      } = {
        turnId: lastUserTurnId(request),
        threadId,
        message: lastUserText(request),
        tools,
      }
      const context = getDocumentContext?.()

      if (libraryDocumentIds.length > 0) {
        payload.libraryDocumentIds = libraryDocumentIds
      }

      if (context) {
        payload.documentContext = {
          title: context.title.slice(0, MAX_DOCUMENT_TITLE_LENGTH),
          content: context.content.slice(0, MAX_DOCUMENT_CONTEXT_LENGTH),
        }
      }

      return JSON.stringify(payload)
    },
  })
}

export function sourcesFromMessage(message: UIMessage): ChatSource[] {
  const sources: ChatSource[] = []
  const seen = new Set<string>()

  for (const part of message.parts) {
    if (part.type !== 'data' || part.name !== 'sources' || !Array.isArray(part.data)) {
      continue
    }

    const parsed: ChatSource[] = []

    for (const entry of part.data) {
      const source = parseChatSource(entry)

      if (source) {
        parsed.push(source)
      }
    }

    appendUniqueChatSources(sources, seen, parsed)
  }

  return sources
}

export function toUIMessage(row: {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: ChatSource[] | null
}): UIMessage {
  const parts: UIMessage['parts'] = [{ id: `${row.id}:text`, type: 'text', text: row.content }]

  if (row.role === 'assistant' && row.sources && row.sources.length > 0) {
    return {
      id: row.id,
      role: row.role,
      parts: [
        ...parts,
        { id: `${row.id}:sources`, type: 'data', name: 'sources', data: row.sources },
      ],
    }
  }

  return { id: row.id, role: row.role, parts }
}

export function threadFromData(data: unknown): { id: string; title: string } | null {
  if (typeof data !== 'object' || data === null) {
    return null
  }

  const record = data as Record<string, unknown>

  if (typeof record.id !== 'string' || typeof record.title !== 'string') {
    return null
  }

  return { id: record.id, title: record.title }
}

export function isChatTurnError(error: unknown) {
  return error instanceof Error && error.name === 'ChatTurnError'
}
