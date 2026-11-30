import type {
  IngestDocumentInput,
  IngestDocumentOptions,
  IngestDocumentResult,
  IngestLibraryDocumentOptions,
  IngestLibraryDocumentResult,
} from '../../types'
import { createIngestDocumentPipeline, createIngestLibraryDocumentPipeline } from './pipeline'

export async function ingestDocument(
  input: IngestDocumentInput,
  options: IngestDocumentOptions,
): Promise<IngestDocumentResult> {
  const { output } = await createIngestDocumentPipeline(options).run({
    input,
    abortSignal: options.signal,
  })

  return output
}

export async function ingestLibraryDocument(
  documentId: string,
  options: IngestLibraryDocumentOptions,
): Promise<IngestLibraryDocumentResult> {
  const { output } = await createIngestLibraryDocumentPipeline(options).run({
    input: { documentId },
    abortSignal: options.signal,
  })

  return output
}
