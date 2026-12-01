import { useChat, type UIMessage } from '@plano/ui/chat'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { notifyUnauthorized } from '../../../lib/api'
import { createChatTransport, getChatThread, threadFromData, toUIMessage } from '../client'
import { canSend, failureOf, idleTurn, isRetriable, turnReducer, turnToSend } from '../turn'
import type { ActiveDocumentBridge, ChatActivity, ChatThread, MentionableDocument } from '../types'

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
    if (part.toolName === 'webSearch') {
      return 'searching'
    }

    if (part.toolName === 'searchLibrary') {
      return 'searching_library'
    }

    return 'tools'
  }

  if (part?.type === 'text') {
    return null
  }

  return 'thinking'
}

export function useChatSession({
  onThreadSaved,
  activeDocument = null,
  libraryDocuments = null,
}: {
  onThreadSaved?: (thread: ChatThread) => void
  activeDocument?: ActiveDocumentBridge | null
  libraryDocuments?: MentionableDocument[] | null
} = {}) {
  const [threadId, setThreadId] = useState<string>()
  const [webSearch, setWebSearch] = useState(true)
  const [librarySearchPreference, setLibrarySearchPreference] = useState<boolean | null>(null)
  const [documentDismissed, setDocumentDismissed] = useState(false)
  const [loadingThread, setLoadingThread] = useState(false)
  const [loadError, setLoadError] = useState<unknown>(null)
  const loadRequestId = useRef(0)
  const [turn, dispatchTurn] = useReducer(turnReducer, idleTurn)
  const onThreadSavedRef = useRef(onThreadSaved)
  const activeKey = activeDocument?.key ?? null
  const [dismissedForKey, setDismissedForKey] = useState(activeKey)

  if (activeKey !== null && activeKey !== dismissedForKey) {
    setDismissedForKey(activeKey)
    setDocumentDismissed(false)
  }

  const [mentionedIds, setMentionedIds] = useState<string[]>([])
  const readyDocuments = useMemo(
    () => (libraryDocuments ?? []).filter((document) => document.ingestStatus === 'ready'),
    [libraryDocuments],
  )
  const hasReadyLibraryDocuments = readyDocuments.length > 0
  const mentionedDocuments = useMemo(() => {
    const mentioned: MentionableDocument[] = []

    for (const id of mentionedIds) {
      const document = readyDocuments.find((candidate) => candidate.id === id)

      if (document) {
        mentioned.push(document)
      }
    }

    return mentioned
  }, [mentionedIds, readyDocuments])
  const mentionKey = mentionedDocuments.map((document) => document.id).join(',')

  const mentionDocument = useCallback((id: string) => {
    setMentionedIds((current) => (current.includes(id) ? current : [...current, id]))
  }, [])
  const unmentionDocument = useCallback((id: string) => {
    setMentionedIds((current) => current.filter((candidate) => candidate !== id))
  }, [])

  const librarySearch = hasReadyLibraryDocuments && (librarySearchPreference ?? true)
  const setLibrarySearch = useCallback((next: boolean) => {
    setLibrarySearchPreference(next)
  }, [])

  const documentAttached = Boolean(activeDocument) && !documentDismissed
  const getDocumentContext = documentAttached ? activeDocument?.getContext : undefined

  useEffect(() => {
    onThreadSavedRef.current = onThreadSaved
  }, [onThreadSaved])

  const transport = useMemo(
    () =>
      createChatTransport(
        threadId,
        { webSearch, librarySearch },
        getDocumentContext,
        mentionKey ? mentionKey.split(',') : [],
      ),
    [threadId, webSearch, librarySearch, getDocumentContext, mentionKey],
  )
  const [draft, setDraft] = useState('')
  const chat = useChat({
    transport,
    onError: (error) => {
      const next = failureOf(error)

      if (next.kind === 'documents_gone') {
        setMentionedIds((current) => current.filter((id) => !next.documentIds.includes(id)))
      }

      dispatchTurn({ type: 'failed', failure: next })
    },
    onEvent: (event) => {
      if (event.type === 'run_end' && event.status === 'completed') {
        dispatchTurn({ type: 'succeeded' })
      }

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
  const { setMessages, status, stop: stopChat, reset: resetChat } = chat
  const failure = turn.phase === 'failed' ? turn.failure : null

  useEffect(() => {
    if (!failure) {
      return
    }

    setMessages(withoutPartialReply)

    if (failure.kind === 'session_expired') {
      notifyUnauthorized()
    }
  }, [failure, setMessages])

  const turnObservedActiveRef = useRef(false)

  useEffect(() => {
    if (turn.phase !== 'running') {
      turnObservedActiveRef.current = false

      return
    }

    if (status === 'submitted' || status === 'streaming') {
      turnObservedActiveRef.current = true

      return
    }

    if (turnObservedActiveRef.current && status === 'ready') {
      turnObservedActiveRef.current = false
      dispatchTurn({ type: 'failed', failure: { kind: 'retryable', error: undefined } })
    }
  }, [turn.phase, status])

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim()

      if (turn.phase === 'running' || !canSend(turn) || trimmed.length === 0) {
        return
      }

      const next = turnToSend(turn, trimmed, crypto.randomUUID())

      if (turn.phase === 'failed') {
        setMessages((current) => {
          const index = lastUserIndex(current)

          return index === -1 ? current : current.slice(0, index)
        })
      }

      dispatchTurn({ type: 'send', turn: next })
      await chat.sendMessage({ text: trimmed, metadata: { turnId: next.id } })
    },
    [turn, setMessages, chat],
  )

  const retry = useCallback(async () => {
    if (turn.phase !== 'failed' || !isRetriable(turn.failure)) {
      return
    }

    dispatchTurn({ type: 'retry' })
    await chat.regenerate()
  }, [turn, chat])

  const stop = useCallback(() => {
    stopChat()

    if (turn.phase !== 'running') {
      return
    }

    const index = lastUserIndex(chat.messages)

    setDraft(turn.turn.text)

    if (index !== -1) {
      setMessages(chat.messages.slice(0, index))
    }

    dispatchTurn({ type: 'stopped' })
  }, [turn, chat.messages, stopChat, setMessages])

  const newChat = useCallback(() => {
    loadRequestId.current++
    resetChat()
    dispatchTurn({ type: 'reset' })
    setThreadId(undefined)
    setDraft('')
    setMentionedIds([])
    setLoadingThread(false)
    setLoadError(null)
  }, [resetChat])

  const openThread = useCallback(
    async (id: string) => {
      const current = ++loadRequestId.current

      stopChat()
      resetChat()
      dispatchTurn({ type: 'reset' })
      setThreadId(id)
      setDraft('')
      setMentionedIds([])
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
    [stopChat, resetChat, setMessages],
  )

  const retryOpenThread = useCallback(() => {
    if (threadId) {
      return openThread(threadId)
    }
  }, [openThread, threadId])

  const startOver = useCallback(() => {
    const text = turn.phase === 'failed' ? turn.turn.text : ''

    newChat()
    setDraft((current) => current || text)
  }, [turn, newChat])

  const dismissDocumentContext = useCallback(() => setDocumentDismissed(true), [])
  const restoreDocumentContext = useCallback(() => setDocumentDismissed(false), [])
  const document = activeDocument
    ? { title: activeDocument.title, appendContent: activeDocument.appendContent }
    : null

  return {
    chat,
    draft,
    setDraft,
    send,
    stop,
    retry,
    startOver,
    turn: { busy: turn.phase === 'running', failure, canSend: canSend(turn) },
    activity: activityOf(status, chat.messages),
    thread: {
      id: threadId,
      loading: loadingThread,
      error: loadError,
      reset: newChat,
      open: openThread,
      retryOpen: retryOpenThread,
    },
    mentions: {
      documents: libraryDocuments ?? [],
      mentioned: mentionedDocuments,
      add: mentionDocument,
      remove: unmentionDocument,
    },
    tools: {
      webSearch,
      setWebSearch,
      librarySearch,
      setLibrarySearch,
      hasReadyLibraryDocuments,
    },
    document: {
      active: document,
      attached: documentAttached,
      dismiss: dismissDocumentContext,
      restore: restoreDocumentContext,
    },
  }
}

export type ChatSession = ReturnType<typeof useChatSession>
