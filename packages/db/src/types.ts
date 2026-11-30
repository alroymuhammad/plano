import type { createDb } from './client'

export type Db = ReturnType<typeof createDb>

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
