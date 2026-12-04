import { tavily, type TavilyClient } from '@tavily/core'
import type { WebSearchResult, WebSearchSource } from '../../types'

export type WebSearchResponse = {
  answer?: string | null
  results: { title?: string; url: string; content?: string }[]
}

let client: TavilyClient | undefined

export function getClient() {
  if (client) return client

  const apiKey = process.env.TAVILY_API_KEY

  if (!apiKey) throw new Error('Set TAVILY_API_KEY before using web search')

  client = tavily({ apiKey })
  return client
}

function toSource(
  result: WebSearchResponse['results'][number],
  refs: Map<string, number> | undefined,
): WebSearchSource {
  const url = result.url.trim()
  const title = result.title?.trim() || url
  const snippet = result.content?.trim()
  const source: WebSearchSource = { title, url }

  if (snippet) {
    source.snippet = snippet
  }

  if (refs) {
    const ref = refs.get(url) ?? refs.size + 1

    refs.set(url, ref)
    source.ref = ref
  }

  return source
}

export function toWebSearchResult(
  response: WebSearchResponse,
  refs?: Map<string, number>,
): WebSearchResult {
  const sources = response.results
    .filter((r) => r.url.trim().length > 0)
    .map((r) => toSource(r, refs))
  const results = sources.map((source) => {
    const label = source.ref === undefined ? '' : `[w${source.ref}] `

    return `- ${label}${source.title} — ${source.url}\n  ${source.snippet ?? ''}`
  })
  const text = [`Answer: ${response.answer ?? 'none'}`, ...results].join('\n')

  return { text, sources }
}

export function fetchWebResults(query: string): Promise<WebSearchResponse> {
  return getClient().search(query, {
    searchDepth: 'basic',
    maxResults: 5,
    includeAnswer: true,
  })
}

export async function searchWebWithSources(
  query: string,
  refs?: Map<string, number>,
): Promise<WebSearchResult> {
  return toWebSearchResult(await fetchWebResults(query), refs)
}

export const EXTRACT_CHUNKS_PER_SOURCE = 3

export type ExtractResponse = { results: { url: string; rawContent: string }[] }

export function extractPassages(urls: string[], query: string): Promise<ExtractResponse> {
  return getClient().extract(urls, { query, chunksPerSource: EXTRACT_CHUNKS_PER_SOURCE })
}
