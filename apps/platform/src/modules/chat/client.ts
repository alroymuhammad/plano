import { createHttpClientTransport, type ClientStreamRequest } from '@plano/ui/lib/chat'

export const MAX_MESSAGE_LENGTH = 4000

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

export function createChatTransport(threadId: string | undefined) {
  return createHttpClientTransport({
    endpoint: '/api/chat/messages',
    format: 'sse',
    headers: { 'content-type': 'application/json' },
    body: ({ request }) => JSON.stringify({ threadId, message: lastUserText(request) }),
  })
}

export function isUnauthorized(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    error.response instanceof Response &&
    error.response.status === 401
  )
}
