import { messageText, useChat, type UIMessage } from '@plano/ui/lib/chat'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createChatTransport } from '../client'
import type { ChatActivity } from '../types'

function lastUserIndex(messages: readonly UIMessage[]) {
  return messages.map((message) => message.role).lastIndexOf('user')
}

function withoutPartialReply(messages: readonly UIMessage[]) {
  const index = lastUserIndex(messages)

  if (index === -1) {
    return messages
  }

  return messages.slice(0, index + 1)
}

function activityOf(status: string, messages: readonly UIMessage[]): ChatActivity {
  if (status === 'submitted') {
    return 'thinking'
  }

  if (status !== 'streaming') {
    return null
  }

  const last = messages.at(-1)

  if (last?.role !== 'assistant') {
    return 'thinking'
  }

  const part = last.parts.at(-1)

  if (part?.type === 'tool' && part.state !== 'output-available' && part.state !== 'error') {
    return part.toolName === 'webSearch' ? 'searching' : 'tools'
  }

  if (part?.type === 'text') {
    return null
  }

  return 'thinking'
}

export function useChatSession() {
  const [threadId, setThreadId] = useState<string>()
  const transport = useMemo(() => createChatTransport(threadId), [threadId])
  const [draft, setDraft] = useState('')
  const chat = useChat({
    transport,
    onEvent: (event) => {
      if (event.type === 'data' && event.name === 'thread') {
        setThreadId((event.data as { id: string }).id)
      }
    },
  })
  const { setMessages, status } = chat

  useEffect(() => {
    if (status === 'error') {
      setMessages(withoutPartialReply)
    }
  }, [status, setMessages])

  const stop = useCallback(() => {
    const index = lastUserIndex(chat.messages)

    chat.stop()

    if (index === -1) {
      return
    }

    setDraft(messageText(chat.messages[index]))
    setMessages(chat.messages.slice(0, index))
  }, [chat, setMessages])

  const newChat = useCallback(() => {
    chat.reset()
    setThreadId(undefined)
    setDraft('')
  }, [chat])

  return {
    chat,
    draft,
    setDraft,
    stop,
    newChat,
    retry: chat.regenerate,
    activity: activityOf(status, chat.messages),
  }
}

export type ChatSession = ReturnType<typeof useChatSession>
