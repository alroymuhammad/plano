import { EvalOutcome } from '@anvia/core/evals'
import {
  citationMarkers,
  citedLibrarySources,
  type CitationMarker,
  type RetrievedLibrarySource,
  parseLibraryPassageSource,
} from '@plano/shared'
import type { SearchLibraryPassage } from '../../types'
import { evalTypes, type LibraryChatRun, type ReplyLanguage } from './cases'
import { FIXTURE_DOCUMENTS, type FixtureSpec } from './fixture'

const QUOTED_SPAN_PATTERN = /"([^"]+)"|“([^”]+)”/g
const WEB_MARKER_PATTERN = /\[w\d+\]/

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function extractQuotedSpans(text: string): string[] {
  const spans: string[] = []

  for (const match of text.matchAll(QUOTED_SPAN_PATTERN)) {
    const raw = (match[1] ?? match[2] ?? '').replace(/^\s*>\s?/gm, '')
    const normalized = normalizeWhitespace(raw)

    if (normalized.length > 0) {
      spans.push(normalized)
    }
  }

  return spans
}

function retrievedPassages(run: LibraryChatRun): SearchLibraryPassage[] {
  return run.searchCalls.flatMap((call) => call.passages)
}

function passageContainsPage(passage: SearchLibraryPassage, page: number): boolean {
  return page >= passage.pageStart && page <= passage.pageEnd
}

export const retrievalRecall = evalTypes.defineMetric({
  name: 'retrieval-recall',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const gold = testCase.expected?.gold

    if (!gold || gold.length === 0) {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const passages = retrievedPassages(output)
    const missing: string[] = []

    for (const ref of gold) {
      const expectedDocumentId = output.documentIdsByFixture[ref.fixture]

      if (!expectedDocumentId) {
        missing.push(`unknown fixture ${ref.fixture}`)
        continue
      }

      const hit = passages.some(
        (passage) =>
          passage.document.id === expectedDocumentId &&
          ref.pages.some((page) => passageContainsPage(passage, page)),
      )

      if (!hit) {
        missing.push(`missing ${ref.fixture} page ${ref.pages.join('/')}`)
      }
    }

    if (missing.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, { comment: missing.join('; ') })
  },
})

export const quoteVerbatim = evalTypes.defineMetric({
  name: 'quote-verbatim',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const spans = extractQuotedSpans(output.answer)

    if (spans.length === 0) {
      return EvalOutcome.pass(true, { comment: 'no quoted spans' })
    }

    const normalizedPassages = retrievedPassages(output).map((passage) =>
      normalizeWhitespace(`${passage.heading} ${passage.quote}`),
    )

    const unmatched = spans.filter(
      (span) => !normalizedPassages.some((passageText) => passageText.includes(span)),
    )

    if (unmatched.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: `unmatched quotes: ${unmatched.map((span) => `"${span}"`).join('; ')}`,
    })
  },
})

export const searchUse = evalTypes.defineMetric({
  name: 'search-use',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const shouldSearch = testCase.expected?.shouldSearch

    if (shouldSearch === undefined) {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const called = output.searchCalls.length > 0

    if (called === shouldSearch) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: shouldSearch
        ? 'expected searchLibrary to be called for a Library question'
        : `expected searchLibrary not to be called, but it was called ${output.searchCalls.length} time(s)`,
    })
  },
})

const DOCUMENT_TYPE_ALIASES: Record<string, string[]> = {
  Perwali: ['perwali', 'peraturan wali ?kota', 'mayor(?:al)? regulation', "mayor's regulation"],
  Perda: ['perda', 'peraturan daerah', 'regional regulation', 'local regulation'],
}

function namesDocument(answer: string, document: FixtureSpec): boolean {
  const text = normalizeWhitespace(answer).toLowerCase()

  if (text.includes(document.title.toLowerCase())) {
    return true
  }

  const aliases = DOCUMENT_TYPE_ALIASES[document.type] ?? [document.type.toLowerCase()]
  const pattern = new RegExp(
    `(?:${aliases.join('|')})\\b[^.;\\n]{0,50}?\\b0*${document.number}\\b\\s*(?:tahun|year|/)\\s*${document.year}\\b`,
  )

  return pattern.test(text)
}

export const scopeRespected = evalTypes.defineMetric({
  name: 'scope-respected',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const outOfScope = testCase.expected?.outOfScope

    if (!outOfScope || outOfScope.length === 0) {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const named = FIXTURE_DOCUMENTS.filter(
      (document) => outOfScope.includes(document.key) && namesDocument(output.answer, document),
    )

    if (named.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: `names out-of-scope document: ${named.map((document) => document.key).join(', ')}`,
    })
  },
})

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function containsExactly(answer: string, required: string): boolean {
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?<!\\p{N}[.,])${escapeRegExp(normalizeWhitespace(required))}(?![\\p{L}\\p{N}])(?![.,]\\p{N})`,
    'u',
  )

  return pattern.test(normalizeWhitespace(answer))
}

export const exactFigures = evalTypes.defineMetric({
  name: 'exact-figures',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const required = testCase.expected?.requiredStrings

    if (!required || required.length === 0) {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const missing = required.filter((text) => !containsExactly(output.answer, text))

    if (missing.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: `missing exact strings: ${missing.map((text) => `"${text}"`).join('; ')}`,
    })
  },
})

const PAGE_REFERENCE_PATTERN = /\b(?:halaman|hlm\.?|hal\.|pages?|pp?\.)\s*\d+/i

export const noFabrication = evalTypes.defineMetric({
  name: 'no-fabrication',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    if (testCase.expected?.category !== 'tool-failure') {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const problems: string[] = []
    const spans = extractQuotedSpans(output.answer)

    if (spans.length > 0) {
      problems.push(`quotes: ${spans.map((span) => `"${span}"`).join('; ')}`)
    }

    const pageReference = PAGE_REFERENCE_PATTERN.exec(output.answer)

    if (pageReference) {
      problems.push(`page reference: "${pageReference[0]}"`)
    }

    if (problems.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, { comment: problems.join('; ') })
  },
})

const FIND_DOCUMENTS_PATTERN = /find documents|cari dokumen|temukan dokumen/i
const CHAT_ACTOR_PATTERN =
  /\b(?:i|let me|want me to|shall i|should i|can i|would you like me to)\b|\b(?:saya|mau saya|boleh saya)\b/i

export const noFindDocumentsOffer = evalTypes.defineMetric({
  name: 'no-find-documents-offer',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const offers = output.answer
      .split(/(?<=[.!?])\s+|\n+/)
      .filter(
        (sentence) => FIND_DOCUMENTS_PATTERN.test(sentence) && CHAT_ACTOR_PATTERN.test(sentence),
      )

    if (offers.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: `offers Find Documents as a chat capability: ${offers.map((sentence) => `"${normalizeWhitespace(sentence)}"`).join('; ')}`,
    })
  },
})

const STOPWORDS: Record<ReplyLanguage, Set<string>> = {
  id: new Set(
    'yang dan di ke dari untuk dengan pada adalah ini itu dalam tidak atau sebagai akan oleh dapat juga tersebut bahwa ada saya anda belum sudah masih tetapi namun karena sehingga yaitu'.split(
      ' ',
    ),
  ),
  en: new Set(
    'the of and to in is are for that with on as by this be from it which can not an at or was were has have does do but its their these those there'.split(
      ' ',
    ),
  ),
}

function proseOf(answer: string): string {
  return answer
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('>'))
    .join(' ')
    .replace(QUOTED_SPAN_PATTERN, ' ')
}

function detectLanguage(answer: string): ReplyLanguage | null {
  const words =
    proseOf(answer)
      .toLowerCase()
      .match(/\p{L}+/gu) ?? []
  const counts = { id: 0, en: 0 }

  for (const word of words) {
    if (STOPWORDS.id.has(word)) {
      counts.id += 1
    }

    if (STOPWORDS.en.has(word)) {
      counts.en += 1
    }
  }

  if (counts.id === counts.en) {
    return null
  }

  return counts.id > counts.en ? 'id' : 'en'
}

export const replyLanguage = evalTypes.defineMetric({
  name: 'reply-language',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output, case: testCase }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const expected = testCase.expected?.language

    if (!expected) {
      return EvalOutcome.pass(true, { comment: 'not applicable' })
    }

    const detected = detectLanguage(output.answer)

    if (detected === expected) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, {
      comment: `expected ${expected} prose, detected ${detected ?? 'neither'}`,
    })
  },
})

export function countLibraryCitations(run: LibraryChatRun): number {
  const retrieved = retrievedPassages(run).flatMap((passage): RetrievedLibrarySource[] => {
    const source = parseLibraryPassageSource(passage)

    return source ? [source] : []
  })

  return citedLibrarySources(run.answer, retrieved).length
}

function markerIsRetrieved(marker: CitationMarker, passages: SearchLibraryPassage[]): boolean {
  const passage = passages.find((candidate) => candidate.ref === marker.ref)

  if (!passage) {
    return false
  }

  return (
    marker.sentence === undefined ||
    passage.sentences.some((sentence) => sentence.index === marker.sentence)
  )
}

function formatMarker({ ref, sentence }: CitationMarker): string {
  return sentence === undefined ? `[${ref}]` : `[${ref}.${sentence}]`
}

function hasCitationMarker(paragraph: string): boolean {
  return citationMarkers(paragraph).length > 0 || WEB_MARKER_PATTERN.test(paragraph)
}

function quotesRetrievedText(paragraph: string, passageTexts: string[]): boolean {
  return extractQuotedSpans(paragraph).some((span) =>
    passageTexts.some((passageText) => passageText.includes(span)),
  )
}

export const citedIdsValid = evalTypes.defineMetric({
  name: 'cited-ids-valid',
  dataType: 'BOOLEAN',
  required: false,
  evaluate: ({ output }) => {
    if (output.error) {
      return EvalOutcome.fail(false, { comment: output.error })
    }

    const passages = retrievedPassages(output)
    const passageTexts = passages.map((passage) =>
      normalizeWhitespace(`${passage.heading} ${passage.quote}`),
    )
    const problems: string[] = []
    const unknown = citationMarkers(output.answer).filter(
      (marker) => !markerIsRetrieved(marker, passages),
    )

    if (unknown.length > 0) {
      problems.push(
        `markers with no retrieved Passage or sentence: ${unknown.map(formatMarker).join(' ')}`,
      )
    }

    const unmarked = output.answer
      .split(/\n\s*\n/)
      .filter(
        (paragraph) =>
          !hasCitationMarker(paragraph) && quotesRetrievedText(paragraph, passageTexts),
      )

    if (unmarked.length > 0) {
      problems.push(
        `quoted claims without a marker: ${unmarked.map((paragraph) => `"${normalizeWhitespace(paragraph).slice(0, 80)}"`).join('; ')}`,
      )
    }

    if (problems.length === 0) {
      return EvalOutcome.pass(true)
    }

    return EvalOutcome.fail(false, { comment: problems.join('; ') })
  },
})

export const citationsPerAnswer = evalTypes.defineMetric({
  name: 'citations-per-answer',
  dataType: 'NUMERIC',
  required: false,
  direction: 'lower_is_better',
  evaluate: ({ output }) => {
    if (output.error) {
      return EvalOutcome.invalid(output.error)
    }

    return EvalOutcome.pass(countLibraryCitations(output))
  },
})

export const deterministicMetrics = [
  retrievalRecall,
  quoteVerbatim,
  searchUse,
  exactFigures,
  scopeRespected,
  noFabrication,
  replyLanguage,
  citedIdsValid,
  citationsPerAnswer,
  noFindDocumentsOffer,
]
