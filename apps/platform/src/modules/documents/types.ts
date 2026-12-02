export type AnalysisDocumentSummary = {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export type AnalysisDocument = AnalysisDocumentSummary & {
  content: string
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
