import type { DocumentsResult, FindDocumentsOptions } from '../../types'
import { createFindDocumentsPipeline, createStageObserver } from './pipeline'

export async function findDocuments(
  findDocumentPrompt: string,
  options: FindDocumentsOptions = {},
): Promise<DocumentsResult> {
  const { output } = await createFindDocumentsPipeline(options).run({
    input: { findDocumentPrompt },
    abortSignal: options.signal,
    observer: createStageObserver(options.onStage),
  })

  return output
}
