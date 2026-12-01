import type { TextDocument } from '@anvia/core/documents'
import { retrieveDocuments, type VectorSearchResult } from '@anvia/core/vector-store'
import type {
  PassageMetadata,
  SearchLibraryError,
  SearchLibraryOptions,
  SearchLibraryPassage,
  SearchLibraryToolResult,
} from '../../types'
import { getEmbeddingModel } from '../../utils/embedding'
import { stripEnrichmentLines } from '../../utils/passage-enrichment'
import { ensurePassageStore } from '../../utils/qdrant'

export const LIBRARY_SEARCH_UNAVAILABLE_RESULT: SearchLibraryError = {
  error: 'LIBRARY_SEARCH_UNAVAILABLE',
  message:
    'Library search is temporarily unavailable. Inform the Analyst that Library search could not be completed right now, and do not guess or fabricate citations.',
}

export async function searchLibrary({
  analystId,
  query,
  documentIds,
  topK,
  embeddingModel,
  collectionName,
  abortSignal,
}: SearchLibraryOptions & {
  analystId: string
  query: string
  documentIds?: string[] | undefined
  topK: number
  abortSignal?: AbortSignal | undefined
}): Promise<Omit<SearchLibraryPassage, 'ref'>[]> {
  const libraryScope = { analystId, confirmed: true, status: 'active' }
  const filter = documentIds ? { ...libraryScope, documentId: { in: documentIds } } : libraryScope

  const results = await retrieveDocuments<TextDocument<PassageMetadata>, PassageMetadata>({
    model: embeddingModel ?? getEmbeddingModel(),
    store: await ensurePassageStore(collectionName),
    query,
    topK,
    filter,
    abortSignal,
  })

  return results.map(toPassage)
}

export function clampDocumentIds(allowed: string[] | undefined, requested: string[] | undefined) {
  if (!allowed) {
    return requested
  }

  const narrowed = requested?.filter((id) => allowed.includes(id))

  return narrowed && narrowed.length > 0 ? narrowed : allowed
}

export async function searchLibraryForTool({
  allowedDocumentIds,
  documentIds,
  refs,
  abortSignal,
  ...options
}: Parameters<typeof searchLibrary>[0] & {
  allowedDocumentIds?: string[] | undefined
  refs: Map<string, number>
}): Promise<SearchLibraryToolResult> {
  const scopedIds = clampDocumentIds(allowedDocumentIds, documentIds)

  if (scopedIds && scopedIds.length === 0) {
    return []
  }

  try {
    const passages = await searchLibrary({ ...options, documentIds: scopedIds, abortSignal })

    return passages.map((passage) => {
      const ref = refs.get(passage.passageId) ?? refs.size + 1
      refs.set(passage.passageId, ref)

      return { ...passage, ref }
    })
  } catch (error) {
    if (abortSignal?.aborted) {
      throw error
    }

    console.error('[searchLibrary] search failed', error)

    return LIBRARY_SEARCH_UNAVAILABLE_RESULT
  }
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }

  const items = value.filter((item): item is string => typeof item === 'string')

  return items.length > 0 ? items : undefined
}

function toPassage({
  id,
  score,
  document,
  metadata,
}: VectorSearchResult<TextDocument<PassageMetadata>, PassageMetadata>): Omit<
  SearchLibraryPassage,
  'ref'
> {
  if (!metadata) throw new Error(`Passage ${id} has no payload in Qdrant`)

  const headingPrefix = `${metadata.heading}\n`
  const rawQuote = document.text.startsWith(headingPrefix)
    ? document.text.slice(headingPrefix.length)
    : document.text
  const payload = metadata as Record<string, unknown>

  return {
    passageId: id,
    document: {
      id: metadata.documentId,
      title: metadata.title,
      type: metadata.type,
      number: metadata.number ?? null,
      year: metadata.year ?? null,
    },
    pageStart: metadata.pageStart,
    pageEnd: metadata.pageEnd,
    heading: metadata.heading,
    quote: stripEnrichmentLines(rawQuote, {
      topics: readStringArray(payload.topics),
      tags: readStringArray(payload.tags),
    }),
    score,
  }
}
