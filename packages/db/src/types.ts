import type { createDb } from './client'

export type Db = ReturnType<typeof createDb>
export type { ChatSource, LibraryChatSource, WebChatSource } from '@plano/shared'
