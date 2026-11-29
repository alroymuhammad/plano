import { z } from 'zod'

export const MAX_MESSAGE_LENGTH = 4000
export const MAX_TITLE_LENGTH = 60

export const chatTurnInput = z.object({
  threadId: z.string().min(1).optional(),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
})

export type ChatTurnInput = z.infer<typeof chatTurnInput>

export type ChatThreadRef = { id: string; title: string; isNew: boolean }
