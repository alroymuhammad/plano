import type { DocumentsResult, FindDocumentsStage } from '@plano/agents'
import { z } from 'zod'

export const findDocumentsInput = z.object({
  prompt: z.string().trim().min(1).max(500),
})

export const SOURCE_CREDIBILITIES = ['official', 'government', 'open_web'] as const

export type SourceCredibility = (typeof SOURCE_CREDIBILITIES)[number]

export type DocumentResult = DocumentsResult['documents'][number] & {
  sourceCredibility: SourceCredibility
}

export type EnrichedDocumentsResult = Omit<DocumentsResult, 'documents'> & {
  documents: DocumentResult[]
}

export type FindDocumentsEvent =
  | { event: 'stage'; data: { stage: FindDocumentsStage } }
  | { event: 'result'; data: { result: EnrichedDocumentsResult } }
  | { event: 'error'; data: { message: string } }
