export type WebChatSource = {
  kind?: 'web'
  title: string
  url: string
  snippet?: string
  ref?: number
}

export type LibraryChatSource = {
  kind: 'library'
  documentId: string
  documentTitle: string
  pageStart: number
  pageEnd: number
  heading: string
  quote: string
  ref?: number
}

export type ChatSource = WebChatSource | LibraryChatSource
