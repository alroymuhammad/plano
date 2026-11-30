export type ChatActivity = 'thinking' | 'searching' | 'searching_library' | 'tools' | null

export type WebChatSource = {
  kind?: 'web'
  title: string
  url: string
  snippet?: string
}

export type LibraryChatSource = {
  kind: 'library'
  documentId: string
  documentTitle: string
  pageStart: number
  pageEnd: number
  heading: string
  quote: string
}

export type ChatSource = WebChatSource | LibraryChatSource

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
  ingestStatus: 'ingesting' | 'ready' | 'failed'
}
