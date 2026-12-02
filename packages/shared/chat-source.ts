import type { ChatSource, LibraryChatSource, WebChatSource } from './types'

export function isSafeExternalUrl(value: string) {
  try {
    const parsed = new URL(value)

    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function asRecord(entry: unknown): Record<string, unknown> | null {
  if (typeof entry !== 'object' || entry === null) {
    return null
  }

  return entry as Record<string, unknown>
}

export function parseWebChatSource(entry: unknown): WebChatSource | null {
  const record = asRecord(entry)

  if (!record) {
    return null
  }

  if (record.kind !== undefined && record.kind !== 'web') {
    return null
  }

  if (typeof record.url !== 'string') {
    return null
  }

  const url = record.url.trim()

  if (!isSafeExternalUrl(url)) {
    return null
  }

  const title = typeof record.title === 'string' && record.title.trim() ? record.title.trim() : url
  const source: WebChatSource = { kind: 'web', title, url }

  if (typeof record.snippet === 'string' && record.snippet.trim()) {
    source.snippet = record.snippet.trim()
  }

  if (typeof record.ref === 'number' && Number.isInteger(record.ref) && record.ref >= 1) {
    source.ref = record.ref
  }

  return source
}

export function parseLibraryChatSource(entry: unknown): LibraryChatSource | null {
  const record = asRecord(entry)

  if (!record) {
    return null
  }

  if (
    record.kind !== 'library' ||
    typeof record.documentId !== 'string' ||
    typeof record.documentTitle !== 'string' ||
    typeof record.pageStart !== 'number' ||
    typeof record.pageEnd !== 'number' ||
    !Number.isInteger(record.pageStart) ||
    !Number.isInteger(record.pageEnd) ||
    record.pageStart < 1 ||
    record.pageEnd < 1 ||
    typeof record.heading !== 'string' ||
    typeof record.quote !== 'string'
  ) {
    return null
  }

  const documentId = record.documentId.trim()
  const documentTitle = record.documentTitle.trim()
  const heading = record.heading.trim()
  const quote = record.quote.trim()

  if (!documentId || !documentTitle || !quote) {
    return null
  }

  const source: LibraryChatSource = {
    kind: 'library',
    documentId,
    documentTitle,
    pageStart: record.pageStart,
    pageEnd: record.pageEnd,
    heading,
    quote,
  }

  if (typeof record.ref === 'number' && Number.isInteger(record.ref) && record.ref >= 1) {
    source.ref = record.ref
  }

  return source
}

export function parseLibraryPassageSource(entry: unknown): LibraryChatSource | null {
  const record = asRecord(entry)

  if (!record) {
    return null
  }

  const document = asRecord(record.document)

  if (!document) {
    return null
  }

  return parseLibraryChatSource({
    kind: 'library',
    documentId: document.id,
    documentTitle: document.title,
    pageStart: record.pageStart,
    pageEnd: record.pageEnd,
    heading: record.heading,
    quote: record.quote,
    ref: record.ref,
  })
}

const CITATION_MARKER_PATTERN = /\[(w?\d+(?:\s*,\s*w?\d+)*)\]/g

function markerRefs(text: string, kind: 'library' | 'web'): number[] {
  const refs: number[] = []

  for (const match of text.matchAll(CITATION_MARKER_PATTERN)) {
    for (const token of match[1].split(',')) {
      const marker = token.trim()
      const isWeb = marker.startsWith('w')

      if (isWeb !== (kind === 'web')) {
        continue
      }

      const ref = Number(isWeb ? marker.slice(1) : marker)

      if (!refs.includes(ref)) {
        refs.push(ref)
      }
    }
  }

  return refs
}

export function citationRefs(text: string): number[] {
  return markerRefs(text, 'library')
}

export function webCitationRefs(text: string): number[] {
  return markerRefs(text, 'web')
}

export function citedLibrarySources(
  text: string,
  retrieved: LibraryChatSource[],
): LibraryChatSource[] {
  const byRef = new Map(retrieved.map((source) => [source.ref, source]))

  return citationRefs(text).flatMap((ref) => byRef.get(ref) ?? [])
}

export function citedWebSources(text: string, retrieved: WebChatSource[]): WebChatSource[] {
  const byRef = new Map<number, WebChatSource>()

  for (const source of retrieved) {
    if (source.ref !== undefined) {
      byRef.set(source.ref, source)
    }
  }

  return webCitationRefs(text).flatMap((ref) => byRef.get(ref) ?? [])
}

export function parseChatSource(entry: unknown): ChatSource | null {
  return parseLibraryChatSource(entry) ?? parseWebChatSource(entry)
}

export function chatSourceKey(source: ChatSource) {
  if (source.kind === 'library') {
    return `library:${source.documentId}:${source.pageStart}:${source.pageEnd}:${source.heading}:${source.quote}`
  }

  return `web:${source.url}`
}

export function appendUniqueChatSources(
  target: ChatSource[],
  seen: Set<string>,
  incoming: ChatSource[],
) {
  for (const source of incoming) {
    const key = chatSourceKey(source)

    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    target.push(source)
  }
}
