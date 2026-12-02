import { createTool } from '@anvia/core'
import { z } from 'zod'
import type { LibraryScope, SearchLibraryOptions, SearchLibraryToolResult } from '../../types'
import { searchLibraryForTool } from './service'

export const SEARCH_LIBRARY_TOOL_NAME = 'searchLibrary'

const DEFAULT_TOP_K = 8
const MAX_TOP_K = 20

function describeTool(scope: LibraryScope | undefined) {
  const base =
    "Search the Analyst's Library of ready Library Documents. Returns the best matching Passages, each with its document, pages, heading, a ref number, and numbered sentences. Cite the sentence a claim relies on as [ref.n], such as [3.2] for sentence 2 of Passage 3; cite a whole Passage as [ref], such as [3]. Write several markers side by side, such as [3.2][5], never as a comma list such as [3,5]. A Passage keeps its ref for the whole turn."

  if (!scope || scope.mentionedDocuments.length === 0) {
    return base
  }

  const titles = scope.mentionedDocuments.map((document) => `"${document.title}"`).join(', ')

  return `${base} This turn is limited to the Library Documents the Analyst mentioned: ${titles}. Every search covers only these documents, so search them directly without asking about Area or period.`
}

function describeDocumentIds(scope: LibraryScope | undefined) {
  if (scope && scope.mentionedDocuments.length > 0) {
    return 'Narrow the search to some of the mentioned Library Document IDs. Leave out to search all mentioned documents'
  }

  return 'Limit the search to these document IDs. A document ID is the part of a passageId before its colon. Leave out to search every document'
}

export function createSearchLibraryTool(
  analystId: string,
  { scope, ...options }: SearchLibraryOptions = {},
) {
  const refs = new Map<string, number>()

  return createTool({
    name: SEARCH_LIBRARY_TOOL_NAME,
    description: describeTool(scope),
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(1)
        .describe('What to find, as a question or keywords, in the language of the documents'),
      documentIds: z
        .array(z.string().trim().min(1))
        .min(1)
        .optional()
        .describe(describeDocumentIds(scope)),
      topK: z
        .number()
        .int()
        .min(1)
        .max(MAX_TOP_K)
        .optional()
        .describe(`How many Passages to return, 1 to ${MAX_TOP_K}. Leave out for ${DEFAULT_TOP_K}`),
    }),
    handler: (
      { query, documentIds, topK = DEFAULT_TOP_K },
      { abortSignal },
    ): Promise<SearchLibraryToolResult> =>
      searchLibraryForTool({
        ...options,
        analystId,
        query,
        documentIds,
        allowedDocumentIds: scope?.documentIds,
        refs,
        topK,
        abortSignal,
      }),
  })
}
