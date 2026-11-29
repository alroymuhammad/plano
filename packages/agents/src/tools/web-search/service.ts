import { tavily, type TavilyClient } from '@tavily/core'
import type { WebSearchResult, WebSearchSource } from '../../types'

let client: TavilyClient | undefined

export function getClient() {
  if (client) return client

  const apiKey = process.env.TAVILY_API_KEY

  if (!apiKey) throw new Error('Set TAVILY_API_KEY before using web search')

  client = tavily({ apiKey })
  return client
}

function toSource(result: { title?: string; url: string; content?: string }): WebSearchSource {
  const url = result.url.trim()
  const title = result.title?.trim() || url
  const snippet = result.content?.trim()
  const source: WebSearchSource = { title, url }

  if (snippet) {
    source.snippet = snippet
  }

  return source
}

export async function searchWebWithSources(query: string): Promise<WebSearchResult> {
  const response = await getClient().search(query, {
    searchDepth: 'basic',
    maxResults: 5,
    includeAnswer: true,
  })
  const results = response.results.map((r) => `- ${r.title} — ${r.url}\n  ${r.content}`)
  const text = [`Answer: ${response.answer ?? 'none'}`, ...results].join('\n')
  const sources = response.results.filter((r) => r.url.trim().length > 0).map(toSource)

  return { text, sources }
}

export async function searchWeb(query: string) {
  const { text } = await searchWebWithSources(query)
  return text
}
