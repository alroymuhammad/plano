import type { UIMessage } from '@plano/ui/chat'
import {
  CITATION_MARKER_PATTERN,
  citedLibrarySources,
  citedWebSources,
  citationMarkers,
  parseLibraryPassageSource,
  parseWebChatSource,
  subheadingMarkdown,
  webCitationRefs,
  type ChatSource,
  type LibraryChatSource,
  type RetrievedLibrarySource,
  type WebChatSource,
} from '@plano/shared'

export type CitationSegment =
  | { kind: 'text'; text: string }
  | { kind: 'chip'; sources: LibraryChatSource[] }
  | { kind: 'web'; source: WebChatSource }

const HALF_TYPED_MARKER = /\[[\dw.,\s–-]*$/
const LIBRARY_SEARCH_TOOL = 'searchLibrary'
const WEB_SEARCH_TOOL = 'webSearch'
const CHIP_HREF = /^#citation-(\d+)$/
const WEB_CHIP_HREF = /^#web-citation-(\d+)$/
const PASAL = /Pasal\s+(\d+[A-Za-z]?)/g
const AYAT_IN_HEADING = /ayat\s*\((\d+)\)/i
const AYAT_AT_QUOTE_START = /^\((\d+)\)/

const DOCUMENT_TYPES: [RegExp, string][] = [
  [/\bRDTR\b/, 'RDTR'],
  [/\bRTRW\b/, 'RTRW'],
  [/\bRPJMD\b/, 'RPJMD'],
  [/\bRPJPD\b/, 'RPJPD'],
  [/\bPerwali\b|Peraturan Wali ?Kota/i, 'Perwali'],
  [/\bPerbup\b|Peraturan Bupati/i, 'Perbup'],
  [/\bPerda\b|Peraturan Daerah/i, 'Perda'],
  [/\bPermen\b|Peraturan Menteri/i, 'Permen'],
  [/\bPP\b|Peraturan Pemerintah/, 'PP'],
  [/\bUU\b|Undang-Undang/, 'UU'],
]

function hasRef(source: ChatSource) {
  return source.ref !== undefined
}

function isWebSource(source: ChatSource): source is WebChatSource {
  return source.kind !== 'library'
}

function addText(segments: CitationSegment[], text: string) {
  if (text.length === 0) {
    return
  }

  const last = segments.at(-1)

  if (last?.kind === 'text') {
    last.text += text
    return
  }

  segments.push({ kind: 'text', text })
}

function citedSources(bracket: string, library: LibraryChatSource[]) {
  return citationMarkers(bracket).flatMap((marker) => {
    const source = library.find(
      (candidate) => candidate.ref === marker.ref && candidate.sentence === marker.sentence,
    )

    return source ? [source] : []
  })
}

function citedWebSourcesOf(bracket: string, web: WebChatSource[]) {
  return webCitationRefs(bracket).flatMap((ref) => {
    const source = web.find((candidate) => candidate.ref === ref)

    return source ? [source] : []
  })
}

export function citationSegments(
  text: string,
  sources: ChatSource[],
  options: { streaming: boolean },
): CitationSegment[] {
  const library = sources.filter((source): source is LibraryChatSource => source.kind === 'library')
  const web = sources.filter(isWebSource)

  const visible = options.streaming ? text.replace(HALF_TYPED_MARKER, '') : text

  if (!sources.some(hasRef)) {
    return [
      {
        kind: 'text',
        text: options.streaming ? visible.replace(CITATION_MARKER_PATTERN, '') : visible,
      },
    ]
  }

  const segments: CitationSegment[] = []
  let cursor = 0
  let previousEnd = -1

  for (const match of visible.matchAll(CITATION_MARKER_PATTERN)) {
    const start = match.index ?? 0
    const end = start + match[0].length

    addText(segments, visible.slice(cursor, start))
    cursor = end

    const found = citedSources(match[0], library)
    const last = segments.at(-1)

    if (start === previousEnd && last?.kind === 'chip') {
      for (const source of found) {
        if (!last.sources.includes(source)) {
          last.sources.push(source)
        }
      }
    } else if (found.length > 0) {
      segments.push({ kind: 'chip', sources: found })
    }

    for (const source of citedWebSourcesOf(match[0], web)) {
      segments.push({ kind: 'web', source })
    }

    previousEnd = end
  }

  addText(segments, visible.slice(cursor))

  return segments
}

function toolOutputs(parts: UIMessage['parts'], toolName: string): unknown[] {
  return parts.flatMap((part) =>
    part.type === 'tool' && part.toolName === toolName && part.state === 'output-available'
      ? [part.output]
      : [],
  )
}

function retrievedPassages(output: unknown): RetrievedLibrarySource[] {
  if (!Array.isArray(output)) {
    return []
  }

  return output.flatMap((entry) => parseLibraryPassageSource(entry) ?? [])
}

function retrievedWebSources(output: unknown): WebChatSource[] {
  if (typeof output !== 'object' || output === null || !('sources' in output)) {
    return []
  }

  const raw = Array.isArray(output.sources) ? output.sources : []

  return raw.flatMap((entry) => parseWebChatSource(entry) ?? [])
}

/**
 * The parts of the turn up to and including a message. A turn can span several assistant messages,
 * and the search results its markers cite can sit on an earlier one than the text.
 */
export function partsOfTurn(messages: readonly UIMessage[], messageId: string): UIMessage['parts'] {
  const index = messages.findIndex((message) => message.id === messageId)

  if (index === -1) {
    return []
  }

  let start = index

  while (start > 0 && messages[start - 1].role !== 'user') {
    start -= 1
  }

  return messages.slice(start, index + 1).flatMap((message) => message.parts)
}

/**
 * Sources for a message whose sources part has not arrived yet (it is sent when the turn ends).
 * Search tool results stream as tool parts before that, so the cited sources resolve from them.
 */
export function streamedSources(text: string, parts: UIMessage['parts']): ChatSource[] {
  const passages = toolOutputs(parts, LIBRARY_SEARCH_TOOL).flatMap(retrievedPassages)
  const web = toolOutputs(parts, WEB_SEARCH_TOOL).flatMap(retrievedWebSources)

  return [...citedLibrarySources(text, passages), ...citedWebSources(text, web)]
}

export function citationHref(index: number) {
  return `#citation-${index}`
}

export function citationChipIndex(href: string | undefined) {
  const match = CHIP_HREF.exec(href ?? '')

  return match ? Number(match[1]) : undefined
}

export function webCitationHref(index: number) {
  return `#web-citation-${index}`
}

export function webCitationChipIndex(href: string | undefined) {
  const match = WEB_CHIP_HREF.exec(href ?? '')

  return match ? Number(match[1]) : undefined
}

export function citationMarkdown(segments: CitationSegment[]) {
  let chips = 0
  let webChips = 0

  return segments
    .map((segment) => {
      if (segment.kind === 'text') {
        return segment.text
      }

      if (segment.kind === 'web') {
        const link = `[cite](${webCitationHref(webChips)})`

        webChips += 1

        return link
      }

      const link = `[cite](${citationHref(chips)})`

      chips += 1

      return link
    })
    .join('')
}

export function needsSourcesCard(sources: ChatSource[]) {
  return sources.some((source) => !hasRef(source))
}

export function hostnameOf(url: string) {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '')

    return hostname || url
  } catch {
    return url
  }
}

export function documentTypeOf(title: string) {
  return DOCUMENT_TYPES.find(([pattern]) => pattern.test(title))?.[1] ?? null
}

export function shortenTitle(title: string, max = 28) {
  if (title.length <= max) {
    return title
  }

  const cut = title.slice(0, max)
  const boundary = cut.lastIndexOf(' ')

  return `${cut.slice(0, boundary > 0 ? boundary : max).trimEnd()}…`
}

export function pasalAyatOf(source: LibraryChatSource) {
  const pasal = [...source.heading.matchAll(PASAL)].at(-1)?.[1]

  if (!pasal) {
    return null
  }

  const ayat =
    AYAT_IN_HEADING.exec(source.heading)?.[1] ?? AYAT_AT_QUOTE_START.exec(source.quote)?.[1]

  return ayat ? `Ps. ${pasal}(${ayat})` : `Ps. ${pasal}`
}

export function formatPageSpan(pageStart: number, pageEnd: number) {
  if (pageStart === pageEnd) {
    return `p. ${pageStart}`
  }

  return `pp. ${pageStart}–${pageEnd}`
}

export function citationLabel(source: LibraryChatSource) {
  const type = documentTypeOf(source.documentTitle) ?? shortenTitle(source.documentTitle)
  const parts = [type, pasalAyatOf(source), formatPageSpan(source.pageStart, source.pageEnd)]

  return parts.filter((part): part is string => part !== null).join(' · ')
}

const AYAT_SUFFIX = /\((\d+)\)$/
const MARKER_SEPARATOR = String.raw`[ \t]*[-–—,]?[ \t]*`
const MARKER_CHAIN = new RegExp(
  `([ \\t]*)((?:${CITATION_MARKER_PATTERN.source})(?:${MARKER_SEPARATOR}(?:${CITATION_MARKER_PATTERN.source}))*)`,
  'g',
)

function readablePasal(source: LibraryChatSource) {
  const pasal = pasalAyatOf(source)

  return pasal ? pasal.replace(AYAT_SUFFIX, ' ayat ($1)') : null
}

function readableLibraryCitation(source: LibraryChatSource) {
  const type = documentTypeOf(source.documentTitle) ?? shortenTitle(source.documentTitle)

  return [type, readablePasal(source), formatPageSpan(source.pageStart, source.pageEnd)]
    .filter((part): part is string => part !== null)
    .join(', ')
}

/** Sentences of one source and Pasal (ayat included) share one parenthetical, with the combined page span. */
function mergedLibraryCitations(sources: LibraryChatSource[]): string[] {
  const groups = new Map<string, LibraryChatSource>()

  for (const source of sources) {
    const pasal = readablePasal(source)
    const key = pasal
      ? `${source.documentId}|${pasal}`
      : `${source.documentId}|${source.ref}|${source.sentence}`
    const group = groups.get(key)

    if (!group) {
      groups.set(key, source)
      continue
    }

    groups.set(key, {
      ...group,
      pageStart: Math.min(group.pageStart, source.pageStart),
      pageEnd: Math.max(group.pageEnd, source.pageEnd),
    })
  }

  return [...groups.values()].map(readableLibraryCitation)
}

function readableChain(
  chain: string,
  librarySources: LibraryChatSource[],
  webSources: WebChatSource[],
): string[] {
  const library = citationMarkers(chain).flatMap((marker) => {
    const source = librarySources.find(
      (candidate) => candidate.ref === marker.ref && candidate.sentence === marker.sentence,
    )

    return source ? [source] : []
  })
  const web = webCitationRefs(chain).flatMap((ref) => {
    const source = webSources.find((candidate) => candidate.ref === ref)

    return source ? [source] : []
  })

  return [
    ...new Set([
      ...mergedLibraryCitations(library),
      ...web.map((source) => hostnameOf(source.url)),
    ]),
  ]
}

/** Message text for Copy and "Add to document": chips become parenthetical citations, web markers become hostnames, and every heading becomes a level-2 heading. */
export function readableText(
  text: string,
  librarySources: LibraryChatSource[],
  webSources: WebChatSource[],
): string {
  const cited = text.replace(MARKER_CHAIN, (_match, space: string, chain: string) => {
    const parts = readableChain(chain, librarySources, webSources)

    return parts.length > 0 ? `${space}(${parts.join('; ')})` : ''
  })

  return subheadingMarkdown(cited)
}
