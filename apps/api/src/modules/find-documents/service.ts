import type { DocumentsResult, FindDocumentsStage } from '@plano/agents'
import {
  SOURCE_CREDIBILITIES,
  type EnrichedDocumentsResult,
  type SourceCredibility,
} from './schema'

export type FindDocumentsRunOptions = {
  signal: AbortSignal
  onStage: (stage: FindDocumentsStage) => void
}

export type RunFindDocuments = (
  prompt: string,
  options: FindDocumentsRunOptions,
) => Promise<DocumentsResult>

export class FindDocumentsFailedError extends Error {
  override readonly name = 'FindDocumentsFailedError'
}

// Only these fixed messages reach the Analyst; the raw error may hold paths or keys.
function failureMessage(error: unknown): string {
  const messages: string[] = []

  for (let current = error; current instanceof Error; current = current.cause) {
    messages.push(current.message)
  }

  const text = messages.join('\n')
  const missingEnv = /Set ([A-Z][A-Z0-9_]*) before/.exec(text)?.[1]

  if (missingEnv) {
    return `Find Documents isn’t set up on the server: ${missingEnv} is missing.`
  }

  if (text.includes('Failed to connect to Tavily MCP')) {
    return 'Couldn’t reach the Tavily search service. Try again.'
  }

  if (text.includes('search feat is unable to proceed')) {
    return 'The web search failed. Try again.'
  }

  return 'Couldn’t complete the search. Try again.'
}

const OFFICIAL_HOSTS = new Set(['peraturan.go.id', 'peraturan.bpk.go.id'])

function webUrl(url: string | null) {
  if (!url) {
    return null
  }

  try {
    const parsed = new URL(url.trim())

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }

    return parsed
  } catch {
    return null
  }
}

function hostOf(url: URL | null) {
  if (!url) {
    return null
  }

  return url.hostname
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '')
}

function credibilityOfHost(host: string | null): SourceCredibility {
  if (!host) {
    return 'open_web'
  }

  if (OFFICIAL_HOSTS.has(host) || host.startsWith('jdih.') || host.includes('.jdih.')) {
    return 'official'
  }

  if (host.endsWith('.go.id')) {
    return 'government'
  }

  return 'open_web'
}

function classifySource(urls: (URL | null)[]): SourceCredibility {
  const ranks = urls.map((url) => SOURCE_CREDIBILITIES.indexOf(credibilityOfHost(hostOf(url))))

  return SOURCE_CREDIBILITIES[Math.min(...ranks)] ?? 'open_web'
}

export async function findDocuments(
  runFindDocuments: RunFindDocuments,
  prompt: string,
  options: FindDocumentsRunOptions,
): Promise<EnrichedDocumentsResult> {
  let result: DocumentsResult

  try {
    result = await runFindDocuments(prompt, options)
  } catch (cause) {
    throw new FindDocumentsFailedError(failureMessage(cause), { cause })
  }

  const documents = result.documents
    .map((document) => {
      const pdfUrl = webUrl(document.pdfUrl)
      const url = webUrl(document.url)

      return {
        ...document,
        pdfUrl: pdfUrl?.href ?? null,
        url: url?.href ?? null,
        sourceCredibility: classifySource([pdfUrl, url]),
      }
    })
    .sort(
      (a, b) =>
        SOURCE_CREDIBILITIES.indexOf(a.sourceCredibility) -
        SOURCE_CREDIBILITIES.indexOf(b.sourceCredibility),
    )

  return { ...result, documents }
}
