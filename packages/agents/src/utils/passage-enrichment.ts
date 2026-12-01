import type { EnrichedPassage, PassagePayload } from '../types'

const TOPIC_LINE_PREFIX = 'Topik: '
const TAG_LINE_PREFIX = 'Tag: '

export function formatPassageText(passage: Pick<EnrichedPassage, 'heading' | 'text'>): string {
  return `${passage.heading}\n${passage.text}`
}

export function formatPassageEmbeddingText(passage: EnrichedPassage): string {
  const lines = [formatPassageText(passage)]

  if (passage.topics.length > 0) lines.push(`${TOPIC_LINE_PREFIX}${passage.topics.join(', ')}`)

  if (passage.tags.length > 0) lines.push(`${TAG_LINE_PREFIX}${passage.tags.join(', ')}`)

  return lines.join('\n')
}

function stripEnrichmentLines(
  text: string,
  enrichment: { topics?: readonly string[]; tags?: readonly string[] },
) {
  let quote = text

  if (enrichment.tags && enrichment.tags.length > 0) {
    const tagLine = `\n${TAG_LINE_PREFIX}${enrichment.tags.join(', ')}`

    if (quote.endsWith(tagLine)) {
      quote = quote.slice(0, -tagLine.length)
    }
  }

  if (enrichment.topics && enrichment.topics.length > 0) {
    const topicLine = `\n${TOPIC_LINE_PREFIX}${enrichment.topics.join(', ')}`

    if (quote.endsWith(topicLine)) {
      quote = quote.slice(0, -topicLine.length)
    }
  }

  return quote
}

export function quoteFromPassageText(storedText: string, passage: PassagePayload): string {
  const headingPrefix = `${passage.heading}\n`
  const body = storedText.startsWith(headingPrefix)
    ? storedText.slice(headingPrefix.length)
    : storedText

  return stripEnrichmentLines(body, passage)
}
