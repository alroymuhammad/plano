import type { createDb } from './client'
import type { createLibraryStore } from './library'

export type Db = ReturnType<typeof createDb>
export type LibraryStore = ReturnType<typeof createLibraryStore>
export type { ChatSource, LibraryChatSource, WebChatSource } from '@plano/shared'
