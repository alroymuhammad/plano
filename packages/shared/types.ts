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
  sentence?: number
}

export type LibrarySentence = {
  index: number
  text: string
}

export type RetrievedLibrarySource = LibraryChatSource & {
  sentences: LibrarySentence[]
}

export type CitationMarker = {
  ref: number
  sentence?: number
}

export type ChatSource = WebChatSource | LibraryChatSource

export type FileStore = {
  put: (key: string, bytes: Uint8Array, contentType?: string) => Promise<string>
  get: (uri: string) => Promise<Uint8Array>
  exists: (uri: string) => Promise<boolean>
  delete: (uri: string) => Promise<void>
}
