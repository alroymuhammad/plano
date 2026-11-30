import { messageText, useChat, type UIMessage } from '@plano/ui/chat'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { notifyUnauthorized } from '../../../lib/api'
import {
  createChatTransport,
  getChatThread,
  isUnauthorized,
  threadFromData,
  toUIMessage,
} from '../client'
import type { ActiveDocumentBridge, ChatActivity, ChatThread } from '../types'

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

export function useChatSession({
  onThreadSaved,
  activeDocument = null,
}: {
  onThreadSaved?: (thread: ChatThread) => void
  activeDocument?: ActiveDocumentBridge | null
} = {}) {
  const [threadId, setThreadId] = useState<string>()
  const [webSearch, setWebSearch] = useState(true)
  const [documentDismissed, setDocumentDismissed] = useState(false)
  const [loadingThread, setLoadingThread] = useState(false)
  const [loadError, setLoadError] = useState<unknown>(null)
  const loadRequestId = useRef(0)
  const onThreadSavedRef = useRef(onThreadSaved)
  const activeKey = activeDocument?.key ?? null
  const [dismissedForKey, setDismissedForKey] = useState(activeKey)

  if (activeKey !== null && activeKey !== dismissedForKey) {
    setDismissedForKey(activeKey)
    setDocumentDismissed(false)
  }

  const documentAttached = Boolean(activeDocument) && !documentDismissed
  const getDocumentContext = documentAttached ? activeDocument?.getContext : undefined

  useEffect(() => {
    onThreadSavedRef.current = onThreadSaved
  }, [onThreadSaved])

  const transport = useMemo(
    () => createChatTransport(threadId, webSearch, getDocumentContext),
    [threadId, webSearch, getDocumentContext],
  )
  const [draft, setDraft] = useState('')
  const chat = useChat({
    transport,
    onEvent: (event) => {
      if (event.type !== 'data' || event.name !== 'thread') {
        return
      }

      const saved = threadFromData(event.data)

      if (!saved) {
        return
      }

      const now = new Date().toISOString()

      setThreadId(saved.id)
      onThreadSavedRef.current?.({ ...saved, createdAt: now, updatedAt: now })
    },
  })
  const { setMessages, status, error: chatError } = chat

  useEffect(() => {
    if (status !== 'error') {
      return
    }

    if (isUnauthorized(chatError)) {
      notifyUnauthorized()
    }

    setMessages((messages) => {
      const index = lastUserIndex(messages)

      if (index !== -1) {
        const failed = messageText(messages[index])
        setDraft((current) => current || failed)
      }

      return withoutPartialReply(messages)
    })
  }, [status, chatError, setMessages])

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
    loadRequestId.current++
    chat.reset()
    setThreadId(undefined)
    setDraft('')
    setLoadingThread(false)
    setLoadError(null)
  }, [chat])

  const openThread = useCallback(
    async (id: string) => {
      const current = ++loadRequestId.current

      chat.stop()
      chat.reset()
      setThreadId(id)
      setDraft('')
      setLoadingThread(true)
      setLoadError(null)

      try {
        const { messages } = await getChatThread(id)

        if (current !== loadRequestId.current) {
          return
        }

        setMessages(messages.map(toUIMessage))
      } catch (caught) {
        if (current !== loadRequestId.current) {
          return
        }

        setLoadError(caught)
      } finally {
        if (current === loadRequestId.current) {
          setLoadingThread(false)
        }
      }
    },
    [chat, setMessages],
  )

  const retryOpenThread = useCallback(() => {
    if (threadId) {
      return openThread(threadId)
    }
  }, [openThread, threadId])

  const dismissDocumentContext = useCallback(() => setDocumentDismissed(true), [])
  const restoreDocumentContext = useCallback(() => setDocumentDismissed(false), [])
  const document = activeDocument
    ? { title: activeDocument.title, appendContent: activeDocument.appendContent }
    : null

  return {
    chat,
    threadId,
    draft,
    setDraft,
    webSearch,
    setWebSearch,
    document,
    documentAttached,
    dismissDocumentContext,
    restoreDocumentContext,
    loadingThread,
    loadError,
    stop,
    newChat,
    openThread,
    retryOpenThread,
    retry: chat.regenerate,
    activity: activityOf(status, chat.messages),
  }
}

export type ChatSession = ReturnType<typeof useChatSession>
