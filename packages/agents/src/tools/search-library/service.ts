import type { TextDocument } from '@anvia/core/documents'
import { retrieveDocuments, type VectorSearchResult } from '@anvia/core/vector-store'
import type {
  PassageMetadata,
  SearchLibraryOptions,
  SearchLibraryPassage,
  SearchLibraryToolResult,
} from '../../types'
import { getEmbeddingModel } from '../../utils/embedding'
import { ensurePassageStore } from '../../utils/qdrant'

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
}): Promise<SearchLibraryPassage[]> {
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
  abortSignal,
  ...options
}: Parameters<typeof searchLibrary>[0] & {
  allowedDocumentIds?: string[] | undefined
}): Promise<SearchLibraryToolResult> {
  const scopedIds = clampDocumentIds(allowedDocumentIds, documentIds)

  if (scopedIds && scopedIds.length === 0) {
    return []
  }

  try {
    return await searchLibrary({ ...options, documentIds: scopedIds, abortSignal })
  } catch (error) {
    if (abortSignal?.aborted) {
      throw error
    }

    console.error('[searchLibrary] search failed', error)

    return {
      error: 'LIBRARY_SEARCH_UNAVAILABLE',
      message:
        'Library search is temporarily unavailable. Inform the Analyst that Library search could not be completed right now, and do not guess or fabricate citations.',
    }
  }
}

export function stripEnrichmentLines(
  text: string,
  enrichment: { topics?: readonly string[]; tags?: readonly string[] },
) {
  let quote = text

  if (enrichment.tags && enrichment.tags.length > 0) {
    const tagLine = `\nTag: ${enrichment.tags.join(', ')}`

    if (quote.endsWith(tagLine)) {
      quote = quote.slice(0, -tagLine.length)
    }
  }

  if (enrichment.topics && enrichment.topics.length > 0) {
    const topicLine = `\nTopik: ${enrichment.topics.join(', ')}`

    if (quote.endsWith(topicLine)) {
      quote = quote.slice(0, -topicLine.length)
    }
  }

  return quote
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
}: VectorSearchResult<TextDocument<PassageMetadata>, PassageMetadata>): SearchLibraryPassage {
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
