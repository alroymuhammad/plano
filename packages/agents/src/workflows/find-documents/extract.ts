import { extractPassages, type ExtractResponse } from '../../tools/web-search/service'
import type { DocumentEvidence, SelectedDocument } from '../../types'

const JDIH_SURABAYA_DETAIL =
  /^(https?:\/\/jdih\.surabaya\.go\.id\/peraturan\/)(?!download\/)([^/?#]+)\/?$/
const FULL_TEXT_URL = /\.pdf($|[?#])|\/download\//i

function sameUrl(a: string, b: string) {
  return a.replace(/\/+$/, '') === b.replace(/\/+$/, '')
}

export function readableUrls(document: SelectedDocument): string[] {
  const download = document.url?.replace(JDIH_SURABAYA_DETAIL, '$1download/$2')
  const urls = [document.pdfUrl, download, document.url].filter((url): url is string => !!url)

  return [...new Set(urls)]
}

export async function readDocument(
  document: SelectedDocument,
  extract: (urls: string[], query: string) => Promise<ExtractResponse> = extractPassages,
): Promise<DocumentEvidence> {
  const urls = readableUrls(document)
  const unreadable: DocumentEvidence = {
    ...document,
    read: 'unreadable',
    readUrl: null,
    passages: '',
  }

  if (urls.length === 0) return unreadable

  const { results } = await extract(urls, document.topic).catch(() => ({ results: [] }))

  for (const url of urls) {
    const passages = results.find((r) => sameUrl(r.url, url))?.rawContent.trim()

    if (!passages) continue

    const fullText = url !== document.url || FULL_TEXT_URL.test(url)

    return { ...document, read: fullText ? 'full_text' : 'detail_page', readUrl: url, passages }
  }

  return unreadable
}

export function formatEvidence(evidence: DocumentEvidence[]): string {
  if (evidence.length === 0) return '(no documents selected)'

  return evidence
    .map((doc, i) =>
      [
        `### ${i + 1}. ${doc.title}`,
        `level: ${doc.level}`,
        `url: ${doc.url ?? 'null'}`,
        `pdfUrl: ${doc.pdfUrl ?? 'null'}`,
        `topic: ${doc.topic}`,
        `read: ${doc.read}${doc.readUrl ? ` (from ${doc.readUrl})` : ''}`,
        `passages:\n${doc.passages || '(none)'}`,
      ].join('\n'),
    )
    .join('\n\n')
}
