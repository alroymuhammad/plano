export type ChatActivity = 'thinking' | 'searching' | 'tools' | null

export type ChatSource = {
  title: string
  url: string
  snippet?: string
}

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
