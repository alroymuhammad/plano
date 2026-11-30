import type { EnrichedPassage } from '../types'

const TOPIC_LINE_PREFIX = 'Topik: '
const TAG_LINE_PREFIX = 'Tag: '

export function formatPassageEmbeddingText(passage: EnrichedPassage): string {
  const lines = [`${passage.heading}\n${passage.text}`]

  if (passage.topics.length > 0) lines.push(`${TOPIC_LINE_PREFIX}${passage.topics.join(', ')}`)

  if (passage.tags.length > 0) lines.push(`${TAG_LINE_PREFIX}${passage.tags.join(', ')}`)

  return lines.join('\n')
}

export function stripEnrichmentLines(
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
