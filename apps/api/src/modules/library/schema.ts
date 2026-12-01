import {
  MAX_LIBRARY_DOCUMENTS,
  MAX_LIBRARY_TITLE_LENGTH,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_FILES,
} from '@plano/shared'
import { z } from 'zod'

export { MAX_LIBRARY_DOCUMENTS, MAX_LIBRARY_TITLE_LENGTH, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES }
export const INGESTION_CONCURRENCY = 2
export const INGESTION_TIMEOUT_MS = 20 * 60 * 1000
export const INTERRUPTED_INGEST_ERROR = 'Interrupted by server restart — retry'
export const FAILED_INGEST_ERROR = 'Couldn’t process this PDF — retry'
export const TIMED_OUT_INGEST_ERROR = 'Processing this PDF took too long — retry'
export const DELETE_INTERRUPTED_ERROR = 'Delete didn’t finish — try again'

const uploadFile = z.instanceof(File)

export const uploadInput = z.object({
  files: z
    .union([uploadFile, z.array(uploadFile)])
    .transform((files) => (Array.isArray(files) ? files : [files]))
    .pipe(
      z
        .array(uploadFile)
        .min(1, 'Choose at least one PDF')
        .max(MAX_UPLOAD_FILES, `Upload at most ${MAX_UPLOAD_FILES} PDFs at a time`),
    ),
})

export const libraryDocumentIdParam = z.object({ id: z.string().min(1) })

export const renameLibraryDocumentInput = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title can’t be empty')
    .max(MAX_LIBRARY_TITLE_LENGTH, `Title must be ${MAX_LIBRARY_TITLE_LENGTH} characters or fewer`),
})

export const libraryDocument = z.object({
  id: z.string(),
  title: z.string(),
  ingestStatus: z.enum(['ingesting', 'ready', 'failed', 'delete_failed']),
  ingestError: z.string().nullable(),
  pageCount: z.number(),
  createdAt: z.date(),
})

export const uploadResult = z.union([
  z.object({
    fileName: z.string(),
    outcome: z.enum(['queued', 'duplicate']),
    document: libraryDocument,
  }),
  z.object({ fileName: z.string(), outcome: z.literal('rejected'), error: z.string() }),
])

export type LibraryDocument = z.infer<typeof libraryDocument>
export type UploadResult = z.infer<typeof uploadResult>
