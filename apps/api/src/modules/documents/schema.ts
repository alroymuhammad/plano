import { z } from 'zod'

const title = z.string().trim().min(1).max(200)

export const documentIdParam = z.object({ id: z.string().min(1) })

export const createDocumentInput = z.object({
  title,
  content: z.string().default(''),
})

export const updateDocumentInput = z
  .object({
    title: title.optional(),
    content: z.string().optional(),
  })
  .refine((input) => input.title !== undefined || input.content !== undefined, {
    message: 'Provide a title or content to update',
  })

export const analysisDocument = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const analysisDocumentSummary = analysisDocument.omit({ content: true })

export type CreateDocumentInput = z.infer<typeof createDocumentInput>
export type UpdateDocumentInput = z.infer<typeof updateDocumentInput>
export type AnalysisDocument = z.infer<typeof analysisDocument>
export type AnalysisDocumentSummary = z.infer<typeof analysisDocumentSummary>
