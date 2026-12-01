import {
  MAX_LIBRARY_MENTIONS,
  type ChatSource,
  type LibraryChatSource,
  type WebChatSource,
} from '@plano/shared'
import { z } from 'zod'

export { MAX_LIBRARY_MENTIONS }
export type { ChatSource, LibraryChatSource, WebChatSource }

export const MAX_MESSAGE_LENGTH = 4000
export const MAX_AUTO_TITLE_LENGTH = 60
export const MAX_THREAD_TITLE_LENGTH = 200
export const MAX_DOCUMENT_TITLE_LENGTH = 200
export const MAX_DOCUMENT_CONTEXT_LENGTH = 12_000

export const threadIdParam = z.object({ id: z.string().min(1) })

export const chatToolsInput = z.object({
  webSearch: z.boolean().default(true),
  librarySearch: z.boolean().default(false),
})

export const documentContextInput = z.object({
  title: z.string().max(MAX_DOCUMENT_TITLE_LENGTH).default(''),
  content: z.string().max(MAX_DOCUMENT_CONTEXT_LENGTH),
})

export const chatTurnInput = z.object({
  turnId: z.uuid().optional(),
  threadId: z.string().min(1).optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  tools: chatToolsInput.default({ webSearch: true, librarySearch: false }),
  documentContext: documentContextInput.optional(),
  libraryDocumentIds: z
    .array(z.string().min(1))
    .max(MAX_LIBRARY_MENTIONS)
    .transform((ids) => [...new Set(ids)])
    .optional(),
})

export const renameThreadInput = z.object({
  title: z.string().trim().min(1).max(MAX_THREAD_TITLE_LENGTH),
})

export const chatThreadSchema = z.object({
  id: z.string(),
  title: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const chatMessageSchema = z.object({
  id: z.string(),
  threadId: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  sources: z.custom<ChatSource[]>().nullable(),
  createdAt: z.date(),
})

export type ChatToolsInput = z.infer<typeof chatToolsInput>
export type DocumentContext = z.infer<typeof documentContextInput>
export type ChatTurnInput = z.infer<typeof chatTurnInput>
export type RenameThreadInput = z.infer<typeof renameThreadInput>
export type ChatThread = z.infer<typeof chatThreadSchema>
export type ChatMessage = z.infer<typeof chatMessageSchema>

export type StoredTurn = {
  threadId: string
  title: string
  reply: string
  sources: ChatSource[] | null
}

export type ChatThreadRef = { id: string; title: string; isNew: boolean }
