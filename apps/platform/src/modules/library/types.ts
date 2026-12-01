export type IngestStatus = 'ingesting' | 'ready' | 'failed' | 'delete_failed'

export type LibraryDocument = {
  id: string
  title: string
  ingestStatus: IngestStatus
  ingestError: string | null
  pageCount: number
  createdAt: string
}

export type UploadResult =
  | { fileName: string; outcome: 'queued' | 'duplicate'; document: LibraryDocument }
  | { fileName: string; outcome: 'rejected'; error: string }

export type UploadNotice = { fileName: string; message: string; tone: 'info' | 'error' }
