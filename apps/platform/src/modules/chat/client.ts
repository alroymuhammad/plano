import { createHttpClientTransport, type ClientStreamRequest, type UIMessage } from '@plano/ui/chat'
import { apiFetch } from '../../lib/api'
import type {
  ChatDocumentContext,
  ChatSource,
  ChatThread,
  LibraryChatSource,
  PersistedChatMessage,
  WebChatSource,
} from './types'

export const MAX_MESSAGE_LENGTH = 4000
export const MAX_THREAD_TITLE_LENGTH = 200
export const MAX_DOCUMENT_TITLE_LENGTH = 200
export const MAX_DOCUMENT_CONTEXT_LENGTH = 12_000

export class ChatRequestError extends Error {
  status: number

  constructor(status: number) {
    super(`Chat request failed with status ${status}`)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(`/api/chat${path}`, {
    ...init,
    headers: { 'content-type': 'application/json' },
  })

  if (!response.ok) {
    throw new ChatRequestError(response.status)
  }

  return response.json()
}

export async function listChatThreads(): Promise<ChatThread[]> {
  return (await request<{ threads: ChatThread[] }>('/threads')).threads
}

export async function getChatThread(
  id: string,
): Promise<{ thread: ChatThread; messages: PersistedChatMessage[] }> {
  return request<{ thread: ChatThread; messages: PersistedChatMessage[] }>(
    `/threads/${encodeURIComponent(id)}`,
  )
}

export async function renameChatThread(id: string, title: string): Promise<ChatThread> {
  const body = JSON.stringify({ title })

  return (
    await request<{ thread: ChatThread }>(`/threads/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
    })
  ).thread
}

export async function deleteChatThread(id: string): Promise<void> {
  await request<{ deleted: true; id: string }>(`/threads/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

function lastUserText(request: ClientStreamRequest) {
  if (request.type !== 'messages') {
    return ''
  }

  const content = request.messages.filter((message) => message.role === 'user').at(-1)?.content

  if (typeof content === 'string') {
    return content
  }

  return (content ?? [])
    .map((part) => ('text' in part && typeof part.text === 'string' ? part.text : ''))
    .join('')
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
        threadId?: string
        message: string
        tools: { webSearch: boolean; librarySearch: boolean }
        documentContext?: ChatDocumentContext
        libraryDocumentIds?: string[]
      } = {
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

export function isSafeExternalUrl(value: string) {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function parseLibrarySource(record: Record<string, unknown>): LibraryChatSource | null {
  if (
    record.kind !== 'library' ||
    typeof record.documentId !== 'string' ||
    typeof record.documentTitle !== 'string' ||
    typeof record.pageStart !== 'number' ||
    typeof record.pageEnd !== 'number' ||
    typeof record.heading !== 'string' ||
    typeof record.quote !== 'string'
  ) {
    return null
  }

  const documentId = record.documentId.trim()
  const documentTitle = record.documentTitle.trim()
  const heading = record.heading.trim()
  const quote = record.quote.trim()

  if (!documentId || !documentTitle || !quote) {
    return null
  }

  return {
    kind: 'library',
    documentId,
    documentTitle,
    pageStart: record.pageStart,
    pageEnd: record.pageEnd,
    heading,
    quote,
  }
}

function parseWebSource(record: Record<string, unknown>): WebChatSource | null {
  if (record.kind !== undefined && record.kind !== 'web') {
    return null
  }

  if (typeof record.url !== 'string') {
    return null
  }

  const url = record.url.trim()

  if (!isSafeExternalUrl(url)) {
    return null
  }

  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : url
  const source: WebChatSource = { kind: 'web', title, url }

  if (typeof record.snippet === 'string' && record.snippet.trim()) {
    source.snippet = record.snippet.trim()
  }

  return source
}

export function sourcesFromMessage(message: UIMessage): ChatSource[] {
  const sources: ChatSource[] = []
  const seen = new Set<string>()

  for (const part of message.parts) {
    if (part.type !== 'data' || part.name !== 'sources' || !Array.isArray(part.data)) {
      continue
    }

    for (const entry of part.data) {
      if (typeof entry !== 'object' || entry === null) {
        continue
      }

      const record = entry as Record<string, unknown>
      const librarySource = parseLibrarySource(record)

      if (librarySource) {
        const key = `library:${librarySource.documentId}:${librarySource.pageStart}:${librarySource.pageEnd}:${librarySource.heading}:${librarySource.quote}`

        if (!seen.has(key)) {
          seen.add(key)
          sources.push(librarySource)
        }

        continue
      }

      const webSource = parseWebSource(record)

      if (webSource) {
        const key = `web:${webSource.url}`

        if (!seen.has(key)) {
          seen.add(key)
          sources.push(webSource)
        }
      }
    }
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

export function isUnauthorized(error: unknown) {
  if (error instanceof ChatRequestError) {
    return error.status === 401
  }

  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    error.response instanceof Response &&
    error.response.status === 401
  )
}
