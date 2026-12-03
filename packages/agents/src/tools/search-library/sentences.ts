import type { LibrarySentence } from '@plano/shared'

const NON_BREAKING_WORDS = new Set([
  'an',
  'ayat',
  'bab',
  'dll',
  'dr',
  'dsb',
  'dst',
  'hal',
  'hlm',
  'ir',
  'jo',
  'kab',
  'kec',
  'kel',
  'kep',
  'km',
  'mh',
  'nomor',
  'no',
  'pasal',
  'pem',
  'prof',
  'prov',
  'ps',
  'pt',
  'sd',
  'sh',
  'tbk',
  'th',
  'tgl',
  'ttd',
  'ub',
])

const TERMINATOR = /[.!?]/
const CLOSING = /["'”’)\]]/

function wordBeforePeriod(before: string) {
  const word = /(\S+)$/.exec(before)?.[1] ?? ''

  return { word, letters: word.replace(/[^\p{L}\p{N}]/gu, '') }
}

function closingEnd(line: string, terminator: number) {
  let end = terminator + 1

  while (end < line.length && CLOSING.test(line[end])) {
    end += 1
  }

  return end
}

function endsSentence(line: string, terminator: number, start: number) {
  const after = /^\s+(\S)/.exec(line.slice(closingEnd(line, terminator)))

  if (!after || /\p{Ll}/u.test(after[1])) {
    return false
  }

  const before = line.slice(start, terminator)
  const { word, letters } = wordBeforePeriod(before)

  if (!letters || /^\p{L}$/u.test(letters) || NON_BREAKING_WORDS.has(letters.toLowerCase())) {
    return false
  }

  const isLineNumber = /^\d+$/.test(letters) && before.trim() === word

  return !isLineNumber
}

function splitLine(line: string): string[] {
  const sentences: string[] = []
  let start = 0

  for (let index = 0; index < line.length; index += 1) {
    if (TERMINATOR.test(line[index]) && endsSentence(line, index, start)) {
      const end = closingEnd(line, index)

      sentences.push(line.slice(start, end).trim())
      start = end
    }
  }

  sentences.push(line.slice(start).trim())

  return sentences.filter((sentence) => sentence.length > 0)
}

export function splitSentences(text: string): string[] {
  return text.split('\n').flatMap(splitLine)
}

export function numberSentences(text: string): LibrarySentence[] {
  return splitSentences(text).map((sentence, index) => ({ index: index + 1, text: sentence }))
}
