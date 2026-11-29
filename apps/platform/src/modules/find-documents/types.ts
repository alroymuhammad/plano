export type JurisdictionLevel = 'national' | 'province' | 'city'

export type LevelFilter = 'all' | JurisdictionLevel

export const FIND_DOCUMENTS_STAGES = [
  'scope',
  'clarify',
  'plan',
  'queries',
  'search',
  'answer',
] as const

export type FindDocumentsStage = (typeof FIND_DOCUMENTS_STAGES)[number]

export type SourceCredibility = 'official' | 'government' | 'open_web'

export type DocumentResult = {
  title: string
  level: JurisdictionLevel
  url: string | null
  pdfUrl: string | null
  relevance: string
  sourceCredibility: SourceCredibility
}

export type EnrichedDocumentsResult = {
  status: 'found' | 'out_of_scope'
  message: string | null
  levels: { level: JurisdictionLevel; needed: boolean; reason: string }[]
  notFound: string[]
  documents: DocumentResult[]
}

export type FindDocumentsState =
  | { kind: 'empty' }
  | { kind: 'loading'; stage: FindDocumentsStage; prompt: string }
  | { kind: 'found'; result: EnrichedDocumentsResult; prompt: string }
  | { kind: 'out_of_scope'; message: string; prompt: string }
  | { kind: 'error'; message: string; prompt: string }
