import type {
  ChatSource,
  CitationMarker,
  LibrarySentence,
  LibraryChatSource,
  RetrievedLibrarySource,
  WebChatSource,
} from './types'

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

  if (
    typeof record.sentence === 'number' &&
    Number.isInteger(record.sentence) &&
    record.sentence >= 1
  ) {
    source.sentence = record.sentence
  }

  return source
}

function parseLibrarySentences(entry: unknown): LibrarySentence[] {
  if (!Array.isArray(entry)) {
    return []
  }

  const sentences: LibrarySentence[] = []

  for (const item of entry) {
    const record = asRecord(item)

    if (
      record &&
      typeof record.index === 'number' &&
      Number.isInteger(record.index) &&
      record.index >= 1 &&
      typeof record.text === 'string' &&
      record.text.trim()
    ) {
      sentences.push({ index: record.index, text: record.text })
    }
  }

  return sentences
}

/** A Passage's text: its sentences joined in order. The tool output carries only the sentences. */
export function libraryQuote(sentences: LibrarySentence[]): string {
  return sentences.map((sentence) => sentence.text).join(' ')
}

export function parseLibraryPassageSource(entry: unknown): RetrievedLibrarySource | null {
  const record = asRecord(entry)

  if (!record) {
    return null
  }

  const document = asRecord(record.document)

  if (!document) {
    return null
  }

  const sentences = parseLibrarySentences(record.sentences)
  const source = parseLibraryChatSource({
    kind: 'library',
    documentId: document.id,
    documentTitle: document.title,
    pageStart: record.pageStart,
    pageEnd: record.pageEnd,
    heading: record.heading,
    quote: libraryQuote(sentences),
    ref: record.ref,
  })

  if (!source) {
    return null
  }

  return { ...source, sentences }
}

const MARKER_ITEM = String.raw`w?\d+(?:\.\d+(?:[-–—]\d+(?:\.\d+)?)?)?`
const RANGE_SEPARATOR = /[-–—]/
const WEB_MARKER_PATTERN = /^w(\d+)$/

/**
 * [2], [2.3], [2.3-5], [2][5], and the legacy comma list [2, 5] (several Passages).
 * A sentence range [2.3-5] or [2.3-2.5] cites sentence 3, where the range starts.
 * [w1] marks a web result; webCitationRefs reads those and citationMarkers skips them.
 */
export const CITATION_MARKER_PATTERN = new RegExp(
  `\\[(${MARKER_ITEM}(?:\\s*,\\s*${MARKER_ITEM})*)\\]`,
  'g',
)

function citationMarkerOf(item: string): CitationMarker {
  const [ref, sentence] = item.trim().split('.')

  if (sentence === undefined) {
    return { ref: Number(ref) }
  }

  return { ref: Number(ref), sentence: Number(sentence.split(RANGE_SEPARATOR)[0]) }
}

export function citationMarkers(text: string): CitationMarker[] {
  const markers: CitationMarker[] = []

  for (const match of text.matchAll(CITATION_MARKER_PATTERN)) {
    for (const item of match[1].split(',')) {
      if (item.trim().startsWith('w')) {
        continue
      }

      const marker = citationMarkerOf(item)
      const seen = markers.some(
        (known) => known.ref === marker.ref && known.sentence === marker.sentence,
      )

      if (!seen) {
        markers.push(marker)
      }
    }
  }

  return markers
}

export function webCitationRefs(text: string): number[] {
  const refs: number[] = []

  for (const match of text.matchAll(CITATION_MARKER_PATTERN)) {
    for (const item of match[1].split(',')) {
      const web = WEB_MARKER_PATTERN.exec(item.trim())

      if (!web) {
        continue
      }

      const ref = Number(web[1])

      if (!refs.includes(ref)) {
        refs.push(ref)
      }
    }
  }

  return refs
}

function libraryCitation(
  passage: RetrievedLibrarySource,
  quote: string,
  sentence: number | undefined,
): LibraryChatSource {
  const source: LibraryChatSource = {
    kind: 'library',
    documentId: passage.documentId,
    documentTitle: passage.documentTitle,
    pageStart: passage.pageStart,
    pageEnd: passage.pageEnd,
    heading: passage.heading,
    quote,
  }

  if (passage.ref !== undefined) {
    source.ref = passage.ref
  }

  if (sentence !== undefined) {
    source.sentence = sentence
  }

  return source
}

export function citedLibrarySources(
  text: string,
  retrieved: RetrievedLibrarySource[],
): LibraryChatSource[] {
  const byRef = new Map(retrieved.map((passage) => [passage.ref, passage]))

  return citationMarkers(text).flatMap(({ ref, sentence }) => {
    const passage = byRef.get(ref)

    if (!passage) {
      return []
    }

    if (sentence === undefined) {
      return [libraryCitation(passage, passage.quote, undefined)]
    }

    const cited = passage.sentences.find((candidate) => candidate.index === sentence)

    return cited ? [libraryCitation(passage, cited.text, sentence)] : []
  })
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
