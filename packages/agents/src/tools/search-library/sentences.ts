import type { LibrarySentence } from '@plano/shared'

const NON_BREAKING_WORDS = new Set([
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
  'km',
  'nomor',
  'no',
  'pasal',
  'prof',
  'ps',
  'pt',
  'tbk',
  'th',
  'tgl',
  'ttd',
])

function wordBeforePeriod(before: string) {
  const word = /(\S+)$/.exec(before)?.[1] ?? ''

  return { word, letters: word.replace(/[^\p{L}\p{N}]/gu, '') }
}

function endsSentence(line: string, period: number, start: number) {
  const after = /^\s+(\S)/.exec(line.slice(period + 1))

  if (!after || /\p{Ll}/u.test(after[1])) {
    return false
  }

  const before = line.slice(start, period)
  const { word, letters } = wordBeforePeriod(before)

  if (letters.length <= 1 || NON_BREAKING_WORDS.has(letters.toLowerCase())) {
    return false
  }

  const isLineNumber = /^\d+$/.test(letters) && before.trim() === word

  return !isLineNumber
}

function splitLine(line: string): string[] {
  const sentences: string[] = []
  let start = 0

  for (let index = 0; index < line.length; index += 1) {
    if (/[.!?]/.test(line[index]) && endsSentence(line, index, start)) {
      sentences.push(line.slice(start, index + 1).trim())
      start = index + 1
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
