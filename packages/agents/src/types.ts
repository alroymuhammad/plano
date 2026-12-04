import type { AgentPrompt, AnyTool, MemoryCompactor, MemoryScope, MemoryStore } from '@anvia/core'
import type { EmbeddingModel } from '@anvia/core/embeddings'
import type { McpServer } from '@anvia/core/mcp'
import type { AgentObservabilityOptions } from '@anvia/core/observability'
import type { PipelineObservabilityOptions } from '@anvia/core/pipeline'
import type { McpClientTransport } from '@anvia/mcp'
import type { LibraryStore } from '@plano/db'
import type { FileStore, LibrarySentence } from '@plano/shared'
import { z } from 'zod'
import type { PASSAGE_TOPICS } from './workflows/ingest-document/constants'

export type RunAgentOptions = {
  prompt: AgentPrompt
  instructions?: string
  tools?: AnyTool[]
  mcpServers?: readonly McpServer[]
  modelId?: string
  memory?: MemoryStore
  session?: MemoryScope
  observability?: AgentObservabilityOptions
  abortSignal?: AbortSignal
  compaction?: CompactionOptions
}

export type CompactionOptions = {
  afterTokens?: number
  recentTurns?: number
  recentToolTurns?: number
  conflictRetries?: number
  modelId?: string
  maxTokens?: number
  compactor?: MemoryCompactor
}

export type WebSearchSource = {
  title: string
  url: string
  snippet?: string
  ref?: number
}

export type WebSearchResult = {
  text: string
  sources: WebSearchSource[]
}

export type TavilyMcpOptions = {
  maxCalls?: number
  signal?: AbortSignal
  transport?: McpClientTransport
}

export type TavilyMcpConnection = {
  server: McpServer
  close: () => Promise<void>
}

export type ChatToolOptions = {
  webSearch?: boolean
  librarySearch?: boolean
  libraryScope?: LibraryScope
  analystId?: string
  searchLibraryOptions?: SearchLibraryOptions
}

export const FIND_DOCUMENTS_STAGES = [
  'scope',
  'clarify',
  'plan',
  'queries',
  'search',
  'answer',
] as const

export type FindDocumentsStage = (typeof FIND_DOCUMENTS_STAGES)[number]

export type FindDocumentsOptions = {
  observability?: PipelineObservabilityOptions
  signal?: AbortSignal
  onStage?: (stage: FindDocumentsStage) => void
  mcpTransport?: McpClientTransport
}

const LevelSchema = z.enum(['national', 'province', 'city'])

export const FindDocumentsInputSchema = z.object({
  findDocumentPrompt: z.string().trim().min(1),
})

export const ScopeSchema = z.object({
  inScope: z.boolean(),
  message: z.string(),
})

export const RulePlanSchema = z.object({
  city: z.string(),
  province: z.string(),
  levels: z.array(
    z.object({
      level: LevelSchema,
      needed: z.boolean(),
      reason: z
        .string()
        .describe('Why the applicant must or need not follow this level, in one sentence'),
    }),
  ),
  rules: z.array(
    z.object({
      level: LevelSchema,
      type: z
        .string()
        .describe('Official short type, for example UU, PP, Permen PUPR, Perda, Pergub, Perwali'),
      region: z
        .string()
        .nullable()
        .describe('Issuing region, for example "Kota Surabaya"; null for national rules'),
      number: z.string().nullable(),
      year: z.string().nullable(),
      subject: z.string().describe('What the rule is about, in a few words'),
      topic: z
        .string()
        .describe(
          'What this request needs from the rule, as a short Indonesian search phrase built from the request, for example "garis sempadan bangunan rumah tinggal"',
        ),
    }),
  ),
})

export type RulePlan = z.infer<typeof RulePlanSchema>

export const DocumentsResultSchema = z.object({
  status: z.enum(['found', 'out_of_scope']),
  message: z.string().nullable().describe('Why the request is out of scope; null when found'),
  levels: RulePlanSchema.shape.levels,
  notFound: z.array(z.string()).describe('Planned rules with no matching search result'),
  documents: z.array(
    z.object({
      title: z.string(),
      level: LevelSchema,
      url: z.string().nullable(),
      pdfUrl: z.string().nullable(),
      relevance: z.string().describe('Why this document matters for the request, in one sentence'),
    }),
  ),
})

export type DocumentsResult = z.infer<typeof DocumentsResultSchema>

export const DocumentSelectionSchema = z.object({
  notFound: DocumentsResultSchema.shape.notFound,
  documents: z.array(
    DocumentsResultSchema.shape.documents.element
      .omit({ relevance: true })
      .extend({ topic: z.string().describe("The planned rule's topic, copied exactly") }),
  ),
})

export type SelectedDocument = z.infer<typeof DocumentSelectionSchema>['documents'][number]

export type DocumentEvidence = SelectedDocument & {
  read: 'full_text' | 'detail_page' | 'unreadable'
  readUrl: string | null
  passages: string
}

const DocumentStatusSchema = z.enum(['active', 'superseded', 'revoked'])

export const IngestDocumentInputSchema = z.object({
  path: z.string().trim().min(1).describe('Absolute path to the PDF on this machine'),
  title: z.string().trim().min(1),
  type: z.string().trim().min(1).describe('For example Perda, Perwali, RTRW, RDTR, RPJMD'),
  number: z.string().trim().min(1).nullable().default(null),
  year: z.number().int().nullable().default(null),
  area: z.string().trim().min(1).describe('Area the document covers, for example Kota Surabaya'),
  status: DocumentStatusSchema.default('active'),
})

export type IngestDocumentInput = z.input<typeof IngestDocumentInputSchema>

export type IngestDocumentOptions = {
  library: LibraryStore
  analystId: string
  storageDir: string
  ocrDataDir: string
  embeddingModel?: EmbeddingModel
  enricher?: PassageEnricher
  collectionName?: string
  observability?: PipelineObservabilityOptions
  signal?: AbortSignal
}

export type IngestLibraryDocumentOptions = Omit<
  IngestDocumentOptions,
  'analystId' | 'storageDir'
> & {
  fileStore?: FileStore
}

export type IngestLibraryDocumentResult = {
  documentId: string
  pageCount: number
  ocrPages: number[]
  passageCount: number
}

export type PassageMetadata = {
  analystId: string
  documentId: string
  confirmed: boolean
  status: 'active' | 'superseded' | 'revoked'
  title: string
  type: string
  number?: string
  year?: number
  heading: string
  pageStart: number
  pageEnd: number
}

export type PassagePayload = PassageMetadata & {
  topics?: PassageTopic[]
  tags?: string[]
}

export type SearchLibraryPassage = {
  passageId: string
  ref: number
  document: {
    id: string
    title: string
    type: string
    number: string | null
    year: number | null
  }
  pageStart: number
  pageEnd: number
  heading: string
  quote: string
  sentences: LibrarySentence[]
  score: number
}

export type SearchLibraryError = {
  error: 'LIBRARY_SEARCH_UNAVAILABLE'
  message: string
}

/** A Passage as the model reads it: the sentences carry the text, so the full quote is left out. */
export type SearchLibraryToolPassage = Omit<SearchLibraryPassage, 'quote'>

export type SearchLibraryToolResult = SearchLibraryToolPassage[] | SearchLibraryError

export type MentionedLibraryDocument = {
  id: string
  title: string
  type: string
  number: string | null
  year: number | null
  area: string
}

export type LibraryScope = {
  documentIds: string[]
  mentionedDocuments: MentionedLibraryDocument[]
}

export type SearchLibraryOptions = {
  embeddingModel?: EmbeddingModel
  collectionName?: string
  scope?: LibraryScope
}

export type ExtractedPage = { page: number; text: string; ocr: boolean }

export type PassageDraft = {
  index: number
  heading: string
  text: string
  pageStart: number
  pageEnd: number
}

export type PassageTopic = (typeof PASSAGE_TOPICS)[number]

export type PassageEnrichment = {
  topics: PassageTopic[]
  tags: string[]
}

export type PassageEnrichmentItem = { index: number; topics: string[]; tags: string[] }

export type EnrichedPassage = PassageDraft & PassageEnrichment

export type PassageEnrichContext = {
  title: string
  type: string
  area: string
  abortSignal?: AbortSignal
}

export type PassageEnricher = (
  passages: PassageDraft[],
  context: PassageEnrichContext,
) => Promise<PassageEnrichmentItem[]>

export type IngestDocumentResult =
  | { documentId: string; skipped: true }
  | {
      documentId: string
      skipped: false
      pageCount: number
      ocrPages: number[]
      passageCount: number
    }
