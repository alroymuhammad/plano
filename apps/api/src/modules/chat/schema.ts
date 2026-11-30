import { z } from 'zod'

export const MAX_MESSAGE_LENGTH = 4000
export const MAX_AUTO_TITLE_LENGTH = 60
export const MAX_THREAD_TITLE_LENGTH = 200
export const MAX_DOCUMENT_TITLE_LENGTH = 200
export const MAX_DOCUMENT_CONTEXT_LENGTH = 12_000
export const MAX_LIBRARY_MENTIONS = 30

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

export const webChatSourceSchema = z.object({
  kind: z.literal('web').optional(),
  title: z.string(),
  url: z.string(),
  snippet: z.string().optional(),
})

export const libraryChatSourceSchema = z.object({
  kind: z.literal('library'),
  documentId: z.string(),
  documentTitle: z.string(),
  pageStart: z.number().int(),
  pageEnd: z.number().int(),
  heading: z.string(),
  quote: z.string(),
})

export const chatSourceSchema = z.union([webChatSourceSchema, libraryChatSourceSchema])

export const webSourceInput = z.object({
  url: z
    .string()
    .trim()
    .pipe(z.url({ protocol: /^https?$/ })),
  title: z.string().trim().optional().catch(undefined),
  snippet: z.string().trim().optional().catch(undefined),
})

export const libraryPassageInput = z.object({
  document: z.object({
    id: z.string().trim().min(1),
    title: z.string().trim().min(1),
  }),
  pageStart: z.number().int().min(1),
  pageEnd: z.number().int().min(1),
  heading: z.string().trim(),
  quote: z.string().trim().min(1),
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
  sources: z.array(chatSourceSchema).nullable(),
  createdAt: z.date(),
})

export type ChatToolsInput = z.infer<typeof chatToolsInput>
export type DocumentContext = z.infer<typeof documentContextInput>

export type ChatTurnInput = z.infer<typeof chatTurnInput>
export type RenameThreadInput = z.infer<typeof renameThreadInput>
export type WebChatSource = z.infer<typeof webChatSourceSchema>
export type LibraryChatSource = z.infer<typeof libraryChatSourceSchema>
export type ChatSource = z.infer<typeof chatSourceSchema>
export type ChatThread = z.infer<typeof chatThreadSchema>
export type ChatMessage = z.infer<typeof chatMessageSchema>

export type ChatThreadRef = { id: string; title: string; isNew: boolean }
