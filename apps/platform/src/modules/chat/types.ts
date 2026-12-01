import type { ChatSource, LibraryChatSource, WebChatSource } from '@plano/shared'

export type { ChatSource, LibraryChatSource, WebChatSource }

export type ChatActivity = 'thinking' | 'searching' | 'searching_library' | 'tools' | null

export type ChatThread = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export type ChatDocumentContext = {
  title: string
  content: string
}

export type ActiveDocumentBridge = {
  key: string
  title: string
  getContext: () => ChatDocumentContext
  appendContent: (text: string) => void
}

export type PersistedChatMessage = {
  id: string
  threadId: string
  role: 'user' | 'assistant'
  content: string
  sources: ChatSource[] | null
  createdAt: string
}

export type MentionableDocument = {
  id: string
  title: string
  ingestStatus: 'ingesting' | 'ready' | 'failed' | 'delete_failed'
}
