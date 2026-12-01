export type AnalysisDocument = {
  id: string
  title: string
  content: string
  createdAt: string
  updatedAt: string
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'
