import { createTool } from '@anvia/core'
import { z } from 'zod'
import { fetchWebResults, toWebSearchResult, type WebSearchResponse } from './service'

export const WEB_SEARCH_TOOL_NAME = 'webSearch'

export function createWebSearchTool(
  maxCalls = Infinity,
  fetchResults: (query: string) => Promise<WebSearchResponse> = fetchWebResults,
) {
  let calls = 0
  const refs = new Map<string, number>()

  return createTool({
    name: WEB_SEARCH_TOOL_NAME,
    description:
      'Search the public web. Returns a short answer and the top results with source URLs. Each result has a ref such as [w1]; cite a web claim by writing its ref as an inline marker, such as [w1], and a result keeps its ref for the whole turn.',
    inputSchema: z.object({
      query: z.string().trim().min(1),
    }),
    handler: async ({ query }) => {
      if (calls >= maxCalls) {
        return {
          text: `Search limit of ${maxCalls} reached. Answer with what you have.`,
          sources: [],
        }
      }

      calls++
      return toWebSearchResult(await fetchResults(query), refs)
    },
  })
}
