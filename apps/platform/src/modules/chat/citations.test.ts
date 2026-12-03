import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { UIMessage } from '@plano/ui/chat'
import type { ChatSource, LibraryChatSource, WebChatSource } from '@plano/shared'
import {
  citationChipIndex,
  citationLabel,
  citationMarkdown,
  citationSegments,
  needsSourcesCard,
  partsOfTurn,
  readableText,
  streamedSources,
  webCitationChipIndex,
} from './citations'

function library(overrides: Partial<LibraryChatSource> = {}): LibraryChatSource {
  return {
    kind: 'library',
    documentId: 'doc-rdtr',
    documentTitle: 'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR dan Peraturan Zonasi',
    pageStart: 42,
    pageEnd: 42,
    heading:
      'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR dan Peraturan Zonasi › BAB IV › Pasal 12',
    quote: '(3) KDB paling tinggi 60 persen dari luas persil.',
    ref: 2,
    sentence: 3,
    ...overrides,
  }
}

function webSource(overrides: Partial<WebChatSource> = {}): WebChatSource {
  return {
    kind: 'web',
    title: 'Peta RTRW Surabaya',
    url: 'https://www.example.go.id/rtrw',
    ref: 1,
    ...overrides,
  }
}

const first = library({ ref: 1, sentence: undefined, quote: 'Whole Passage one.' })
const second = library({
  ref: 2,
  sentence: 3,
  pageStart: 43,
  pageEnd: 44,
  quote: 'KDB paling tinggi 60 persen.',
})

describe('citationSegments', () => {
  it('turns one marker into a text and chip segment', () => {
    assert.deepEqual(citationSegments('KDB is 60 percent [2.3].', [second], { streaming: false }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
      { kind: 'chip', sources: [second] },
      { kind: 'text', text: '.' },
    ])
  })

  it('merges side by side markers into one chip group and drops unknown ones', () => {
    const segments = citationSegments('A [1][9][2.3] B', [first, second], { streaming: false })

    assert.deepEqual(segments, [
      { kind: 'text', text: 'A ' },
      { kind: 'chip', sources: [first, second] },
      { kind: 'text', text: ' B' },
    ])
  })

  it('drops a marker whose sentence was not returned, leaving no raw bracket', () => {
    assert.deepEqual(citationSegments('Claim [2.7].', [second], { streaming: false }), [
      { kind: 'text', text: 'Claim.' },
    ])
  })

  it('turns a web marker into a web segment for the cited web source', () => {
    const web = webSource()

    assert.deepEqual(citationSegments('Web says [w1].', [web], { streaming: false }), [
      { kind: 'text', text: 'Web says ' },
      { kind: 'web', source: web },
      { kind: 'text', text: '.' },
    ])
  })

  it('drops a web marker that no cited web source matches', () => {
    assert.deepEqual(citationSegments('Claim [w9].', [webSource()], { streaming: false }), [
      { kind: 'text', text: 'Claim.' },
    ])
  })

  it('segments Library and web markers side by side in one answer', () => {
    const web = webSource({ ref: 2 })

    assert.deepEqual(
      citationSegments('Lib [2.3] and web [w2].', [second, web], { streaming: false }),
      [
        { kind: 'text', text: 'Lib ' },
        { kind: 'chip', sources: [second] },
        { kind: 'text', text: ' and web ' },
        { kind: 'web', source: web },
        { kind: 'text', text: '.' },
      ],
    )
  })

  it('reads the legacy comma list as several sources', () => {
    const segments = citationSegments('Both [1, 2.3].', [first, second], { streaming: false })

    assert.deepEqual(segments, [
      { kind: 'text', text: 'Both ' },
      { kind: 'chip', sources: [first, second] },
      { kind: 'text', text: '.' },
    ])
  })

  it('holds back a half-typed marker at the end of a streaming message', () => {
    assert.deepEqual(citationSegments('KDB is 60 percent [2.', [second], { streaming: true }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
    ])
    assert.deepEqual(citationSegments('Web text [w', [second], { streaming: true }), [
      { kind: 'text', text: 'Web text ' },
    ])
    assert.deepEqual(citationSegments('Open [', [second], { streaming: true }), [
      { kind: 'text', text: 'Open ' },
    ])
  })

  it('holds back a half-typed sentence range while streaming', () => {
    assert.deepEqual(citationSegments('KDB is 60 percent [2.3-', [second], { streaming: true }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
    ])
    assert.deepEqual(citationSegments('KDB is 60 percent [2.3–6', [second], { streaming: true }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
    ])
  })

  it('turns a sentence range into a chip for its first sentence, with either dash', () => {
    assert.deepEqual(citationSegments('KDB [2.3-4].', [second], { streaming: false }), [
      { kind: 'text', text: 'KDB ' },
      { kind: 'chip', sources: [second] },
      { kind: 'text', text: '.' },
    ])
    assert.deepEqual(citationSegments('KDB [2.3–4].', [second], { streaming: false }), [
      { kind: 'text', text: 'KDB ' },
      { kind: 'chip', sources: [second] },
      { kind: 'text', text: '.' },
    ])
  })

  it('turns a sentence range whose end is written with its passage as a chip for its first sentence', () => {
    assert.deepEqual(citationSegments('KDB [2.3-2.4].', [second], { streaming: false }), [
      { kind: 'text', text: 'KDB ' },
      { kind: 'chip', sources: [second] },
      { kind: 'text', text: '.' },
    ])
    assert.equal(
      readableText('KDB [2.3-2.4].', [library()], []),
      readableText('KDB [2.3].', [library()], []),
    )
  })

  it('shows a half-typed marker once the message is no longer streaming', () => {
    assert.deepEqual(citationSegments('Open [2.', [second], { streaming: false }), [
      { kind: 'text', text: 'Open [2.' },
    ])
  })

  it('leaves text untouched when no Library source has a ref (legacy message)', () => {
    const legacy = library({ ref: undefined, sentence: undefined })

    assert.deepEqual(citationSegments('Old claim [1].', [legacy], { streaming: false }), [
      { kind: 'text', text: 'Old claim [1].' },
    ])
  })
})

describe('citationSegments on Markdown code and links', () => {
  it('leaves a marker inside an inline code span alone and cites the one outside it', () => {
    assert.deepEqual(citationSegments('Use `[1]` here [1].', [first], { streaming: false }), [
      { kind: 'text', text: 'Use `[1]` here ' },
      { kind: 'chip', sources: [first] },
      { kind: 'text', text: '.' },
    ])
  })

  it('leaves a Markdown link with a marker as its label untouched', () => {
    assert.deepEqual(
      citationSegments('See [1](https://example.com)', [first], { streaming: false }),
      [{ kind: 'text', text: 'See [1](https://example.com)' }],
    )
  })

  it('leaves markers inside a fenced code block alone', () => {
    assert.deepEqual(citationSegments('```\n[1]\n```\nClaim [1].', [first], { streaming: false }), [
      { kind: 'text', text: '```\n[1]\n```\nClaim ' },
      { kind: 'chip', sources: [first] },
      { kind: 'text', text: '.' },
    ])
  })
})

describe('an em dash sentence range', () => {
  const sentenceTwo = library({ ref: 1, sentence: 2, quote: 'Bangunan wajib mengikuti sempadan.' })

  it('renders as a chip for its first sentence', () => {
    assert.deepEqual(citationSegments('Claim [1.2—3].', [sentenceTwo], { streaming: false }), [
      { kind: 'text', text: 'Claim ' },
      { kind: 'chip', sources: [sentenceTwo] },
      { kind: 'text', text: '.' },
    ])
  })

  it('reads as the first sentence in Copy and Add to document, with no raw marker', () => {
    assert.equal(
      readableText('Claim [1.2—3].', [sentenceTwo], []),
      readableText('Claim [1.2].', [sentenceTwo], []),
    )
    assert.doesNotMatch(readableText('Claim [1.2—3].', [sentenceTwo], []), /\[1\.2/)
  })

  it('holds back a half-typed em dash range while streaming', () => {
    assert.deepEqual(citationSegments('KDB is 60 percent [2.3—6', [second], { streaming: true }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
    ])
  })
})

describe('an unknown marker next to punctuation', () => {
  it('leaves no space before the punctuation in chat segments', () => {
    assert.deepEqual(citationSegments('Claim [9].', [second], { streaming: false }), [
      { kind: 'text', text: 'Claim.' },
    ])
  })

  it('drops a leading unknown marker and the space after it in chat segments', () => {
    assert.deepEqual(citationSegments('[9] Claim.', [second], { streaming: false }), [
      { kind: 'text', text: 'Claim.' },
    ])
  })

  it('drops a leading unknown marker and the space after it in readableText', () => {
    assert.equal(readableText('[9] Claim.', [second], []), 'Claim.')
  })

  it('keeps the space after an unknown marker that is followed by more words', () => {
    assert.equal(readableText('Claim [9] more.', [second], []), 'Claim more.')
  })
})

describe('citationSegments while streaming', () => {
  it('holds back a lone bracket when the message has no source yet', () => {
    assert.deepEqual(citationSegments('Open [', [], { streaming: true }), [
      { kind: 'text', text: 'Open ' },
    ])
  })

  it('holds back a half-typed marker even when no cited source has a ref yet', () => {
    assert.deepEqual(citationSegments('Open [1.', [], { streaming: true }), [
      { kind: 'text', text: 'Open ' },
    ])
  })
})

describe('streamedSources', () => {
  const passage = {
    id: 'part-1',
    type: 'tool',
    toolName: 'searchLibrary',
    toolCallId: 'call-1',
    state: 'output-available',
    input: {},
    output: [
      {
        document: { id: 'doc-rdtr', title: 'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR' },
        pageStart: 42,
        pageEnd: 42,
        heading: 'BAB IV › Pasal 12',
        sentences: [
          { index: 2, text: 'Bangunan wajib mengikuti garis sempadan.' },
          { index: 3, text: 'KDB paling tinggi 60 persen dari luas persil.' },
        ],
        ref: 2,
      },
    ],
  } as const

  it('resolves the cited sentence from a search result that is still streaming', () => {
    const text = 'KDB is 60 percent [2.3].'
    const sources = streamedSources(text, [passage])
    const cited: LibraryChatSource = {
      kind: 'library',
      documentId: 'doc-rdtr',
      documentTitle: 'Perda Kota Surabaya Nomor 8 Tahun 2018 tentang RDTR',
      pageStart: 42,
      pageEnd: 42,
      heading: 'BAB IV › Pasal 12',
      quote: 'KDB paling tinggi 60 persen dari luas persil.',
      ref: 2,
      sentence: 3,
    }

    assert.deepEqual(citationSegments(text, sources, { streaming: true }), [
      { kind: 'text', text: 'KDB is 60 percent ' },
      { kind: 'chip', sources: [cited] },
      { kind: 'text', text: '.' },
    ])
  })

  it('returns nothing for a marker that no retrieved source matches', () => {
    assert.deepEqual(streamedSources('Claim [5.1].', [passage]), [])
  })

  it('returns nothing when no search tool has finished', () => {
    assert.deepEqual(
      streamedSources('Claim [2.3].', [{ type: 'text', id: 't', text: 'Claim [2.3].' }]),
      [],
    )
  })
})

describe('citationMarkdown', () => {
  it('turns chips into inline links that the message renderer can pick up', () => {
    const segments = citationSegments('A [1] and B [2.3].', [first, second], { streaming: false })

    assert.equal(citationMarkdown(segments), 'A [cite](#citation-0) and B [cite](#citation-1).')
    assert.equal(citationChipIndex('#citation-1'), 1)
    assert.equal(citationChipIndex('https://example.com'), undefined)
  })

  it('links web chips to their own index, apart from Library chips', () => {
    const web = webSource()
    const segments = citationSegments('A [w1] and B [2.3] and C [w1].', [second, web], {
      streaming: false,
    })

    assert.equal(
      citationMarkdown(segments),
      'A [cite](#web-citation-0) and B [cite](#citation-0) and C [cite](#web-citation-1).',
    )
    assert.equal(webCitationChipIndex('#web-citation-1'), 1)
    assert.equal(webCitationChipIndex('#citation-1'), undefined)
    assert.equal(citationChipIndex('#web-citation-0'), undefined)
  })
})

describe('citationLabel', () => {
  it('uses document type, Pasal with ayat, and page span', () => {
    assert.equal(citationLabel(second), 'RDTR · Ps. 12 · pp. 43–44')
  })

  it('shows only the Pasal for a whole-Passage citation, even when its quote starts with an ayat', () => {
    const whole = library({ sentence: undefined, quote: '(1) Ketentuan umum.' })

    assert.equal(citationLabel(whole), 'RDTR · Ps. 12 · p. 42')
    assert.equal(
      readableText('Claim [1].', [{ ...whole, ref: 1 }], []),
      'Claim (RDTR, Ps. 12, p. 42).',
    )
  })

  it('shows one page without a range', () => {
    assert.equal(citationLabel(library()), 'RDTR · Ps. 12(3) · p. 42')
  })

  it('falls back to a shortened title when the type is unknown', () => {
    const source = library({
      documentTitle: 'Dokumen internal tata ruang kawasan pesisir Surabaya timur',
      heading: 'Bagian umum',
      quote: 'Ketentuan umum.',
      pageStart: 3,
      pageEnd: 3,
    })

    assert.equal(citationLabel(source), 'Dokumen internal tata ruang… · p. 3')
  })
})

describe('needsSourcesCard', () => {
  it('is true only when a source has no ref', () => {
    const web: ChatSource = { kind: 'web', title: 'Site', url: 'https://example.com', ref: 1 }

    assert.equal(needsSourcesCard([second, web]), false)
    assert.equal(needsSourcesCard([library({ ref: undefined, sentence: undefined })]), true)
    assert.equal(needsSourcesCard([web]), false)
  })

  it('is true for a legacy web source with no ref, which chips cannot show', () => {
    assert.equal(needsSourcesCard([webSource({ ref: undefined })]), true)
  })
})

describe('readableText', () => {
  const web = {
    kind: 'web',
    title: 'Site',
    url: 'https://www.example.go.id/tata-ruang',
    ref: 1,
  } as const

  it('turns a Library sentence chip into a parenthetical citation', () => {
    assert.equal(
      readableText('KDB is 60 percent [2.3].', [library()], []),
      'KDB is 60 percent (RDTR, Ps. 12 ayat (3), p. 42).',
    )
  })

  it('reads a sentence range as its first sentence, with either dash', () => {
    const cited = readableText('KDB is 60 percent [2.3].', [library()], [])

    assert.equal(readableText('KDB is 60 percent [2.3-4].', [library()], []), cited)
    assert.equal(readableText('KDB is 60 percent [2.3–4].', [library()], []), cited)
  })

  it('merges a sentence range with a neighbouring marker of the same Pasal', () => {
    const fourth = library({ sentence: 4, pageStart: 43, pageEnd: 43, quote: 'Sempadan.' })

    assert.equal(
      readableText('Claim [2.3-4][2.4].', [library(), fourth], []),
      readableText('Claim [2.3][2.4].', [library(), fourth], []),
    )
  })

  it('cites a whole Passage without the ayat', () => {
    assert.equal(readableText('Claim [1].', [first], []), 'Claim (RDTR, Ps. 12, p. 42).')
  })

  it('joins several sources in one chip into one parenthetical with semicolons', () => {
    assert.equal(
      readableText('Both [1][2.3].', [first, library()], []),
      'Both (RDTR, Ps. 12, p. 42; RDTR, Ps. 12 ayat (3), p. 42).',
    )
  })

  it('shortens the title when the document type is unknown', () => {
    const unknown = library({
      documentTitle: 'Dokumen internal tata ruang kawasan pesisir Surabaya timur',
      heading: 'Bagian umum',
      quote: 'Ketentuan umum.',
      pageStart: 3,
      pageEnd: 3,
    })

    assert.equal(
      readableText('Rule [2.3].', [unknown], []),
      'Rule (Dokumen internal tata ruang…, p. 3).',
    )
  })

  it('turns a web marker into the hostname', () => {
    assert.equal(readableText('Web says [w1].', [], [web]), 'Web says (example.go.id).')
  })

  it('removes markers that match no source, with the space before them', () => {
    assert.equal(readableText('Claim [2.7].', [second], []), 'Claim.')
    assert.equal(readableText('Web [w9] and [5].', [first], [web]), 'Web and.')
  })

  it('normalises every heading level to level 2', () => {
    assert.equal(
      readableText('# Title\n\n#### Deep\n\nBody text', [], []),
      '## Title\n\n## Deep\n\nBody text',
    )
  })

  it('collapses identical citations written one after another', () => {
    assert.equal(
      readableText('Claim [2.3]–[2.3].', [library()], []),
      'Claim (RDTR, Ps. 12 ayat (3), p. 42).',
    )
    assert.equal(readableText('Web [w1] [w1].', [], [web]), 'Web (example.go.id).')
  })

  it('merges sentences of one source and Pasal into one parenthetical with the page span', () => {
    const sentenceThree = library({
      heading: 'Pasal 12',
      quote: 'KDB paling tinggi 60 persen.',
      pageStart: 42,
      pageEnd: 42,
      sentence: 3,
    })
    const sentenceFour = library({
      heading: 'Pasal 12',
      quote: 'Sempadan tiga meter.',
      pageStart: 43,
      pageEnd: 43,
      sentence: 4,
      ref: 2,
    })

    assert.equal(
      readableText('Claim [2.3][2.4].', [sentenceThree, sentenceFour], []),
      'Claim (RDTR, Ps. 12, pp. 42–43).',
    )
  })

  it('keeps separate parentheticals for different Pasal of one source', () => {
    const first = library({
      heading: 'Pasal 12',
      quote: 'Satu.',
      pageStart: 42,
      pageEnd: 42,
      ref: 2,
      sentence: undefined,
    })
    const second = library({
      heading: 'Pasal 13',
      quote: 'Dua.',
      pageStart: 44,
      pageEnd: 44,
      ref: 3,
      sentence: undefined,
    })

    assert.equal(
      readableText('Claim [2][3].', [first, second], []),
      'Claim (RDTR, Ps. 12, p. 42; RDTR, Ps. 13, p. 44).',
    )
  })

  it('leaves no citation marker in the output', () => {
    const output = readableText('A [1][2.3] B [w1] C [1, 2.3] D [9.9]', [first, second], [web])

    assert.doesNotMatch(output, /\[[\dw.,\s]*\]/)
  })
})

describe('a turn whose search results sit on an earlier message', () => {
  // Shape captured from the running server: the tool parts finish on one assistant message, and the
  // answer text streams on the next one.
  const libraryOutput = [
    {
      passageId: 'doc-rdtr:128',
      document: {
        id: 'doc-rdtr',
        title: '2025perda3578003',
        type: 'Dokumen',
        number: null,
        year: null,
      },
      pageStart: 143,
      pageEnd: 144,
      heading: '2025perda3578003 › BAB IX › Pasal 75',
      sentences: [
        { index: 1, text: 'egiatan yang diperbolehkan dengan yaitu sarana' },
        { index: 2, text: 'pelengkap jalan, prasarana, instalasi utilitas dan' },
        { index: 9, text: 'KDB paling tinggi 60 persen dari luas persil.' },
      ],
      ref: 2,
      score: 0.81,
    },
    {
      passageId: 'doc-rdtr:146',
      document: {
        id: 'doc-rdtr',
        title: '2025perda3578003',
        type: 'Dokumen',
        number: null,
        year: null,
      },
      pageStart: 160,
      pageEnd: 162,
      heading: '2025perda3578003 › BAB IX › Pasal 91',
      sentences: [
        { index: 1, text: 'Pasal 91' },
        { index: 2, text: '(1) Ketentuan Khusus Kawasan Rawan Bencana sebagaimana' },
      ],
      ref: 4,
      score: 0.7,
    },
  ]

  const toolMessage: UIMessage = {
    id: 'm-tools',
    role: 'assistant',
    parts: [
      { id: 'p-reason', type: 'reasoning', text: 'Searching the Library.' },
      {
        id: 'p-search-1',
        type: 'tool',
        toolName: 'searchLibrary',
        toolCallId: 'tool_0',
        state: 'output-available',
        input: { query: 'KDB KLB' },
        output: libraryOutput,
      },
    ],
  }

  it('resolves complete markers in the streaming text message from the earlier search result', () => {
    const streamingText: UIMessage = {
      id: 'm-text',
      role: 'assistant',
      parts: [
        {
          id: 'p-text',
          type: 'text',
          text: 'KDB diatur dalam Pasal 75 [2.2][2.9][4.2] dan [2.',
        },
      ],
    }
    const messages = [toolMessage, streamingText]
    const text = 'KDB diatur dalam Pasal 75 [2.2][2.9][4.2] dan [2.'
    const sources = streamedSources(text, partsOfTurn(messages, streamingText.id))
    const segments = citationSegments(text, sources, { streaming: true })

    assert.deepEqual(
      segments.flatMap((segment) =>
        segment.kind === 'chip' ? segment.sources.map((source) => source.sentence) : [],
      ),
      [2, 9, 2],
    )
    assert.equal(
      segments.every((segment) => segment.kind !== 'text' || !segment.text.includes('[')),
      true,
    )
  })

  it('resolves the web markers the same way while the text streams', () => {
    const webOutput = {
      text: 'Answer: the RTRW is reviewed every five years.',
      sources: [
        {
          ref: 1,
          title: 'UU 26/2007',
          url: 'https://bappeda.example.go.id/uu-26-2007.pdf',
          snippet: 'Pasal 27',
        },
        {
          ref: 2,
          title: 'JDIH',
          url: 'https://jdih.example.go.id/uu26-2007.pdf',
          snippet: 'Pasal 27',
        },
        {
          ref: 3,
          title: 'Slides',
          url: 'https://www.example.net/slides/uu-26-2007',
          snippet: 'Pasal 27',
        },
      ],
    }
    const webMessage: UIMessage = {
      id: 'm-web-tools',
      role: 'assistant',
      parts: [
        {
          id: 'p-web-1',
          type: 'tool',
          toolName: 'webSearch',
          toolCallId: 'tool_1',
          state: 'output-available',
          input: { query: 'UU 26/2007 RTRW review' },
          output: webOutput,
        },
      ],
    }
    const streamingText: UIMessage = {
      id: 'm-web-text',
      role: 'assistant',
      parts: [
        {
          id: 'p-web-text',
          type: 'text',
          text: 'The RTRW is reviewed every five years [w1][w2][w3].',
        },
      ],
    }
    const messages = [webMessage, streamingText]
    const text = 'The RTRW is reviewed every five years [w1][w2][w3].'
    const segments = citationSegments(
      text,
      streamedSources(text, partsOfTurn(messages, streamingText.id)),
      {
        streaming: true,
      },
    )

    assert.equal(segments.filter((segment) => segment.kind === 'web').length, 3)
    assert.equal(
      segments.every((segment) => segment.kind !== 'text' || !segment.text.includes('[')),
      true,
    )
  })

  it('hides complete markers while streaming when no source has resolved yet', () => {
    assert.deepEqual(citationSegments('KDB diatur [2.2][2.9].', [], { streaming: true }), [
      { kind: 'text', text: 'KDB diatur.' },
    ])
  })

  it('takes the parts of the current turn only, not of an earlier one', () => {
    const earlierToolMessage: UIMessage = {
      id: 'm-old-tools',
      role: 'assistant',
      parts: [
        {
          id: 'p-old',
          type: 'tool',
          toolName: 'searchLibrary',
          toolCallId: 'tool_old',
          state: 'output-available',
          input: {},
          output: [],
        },
      ],
    }
    const question: UIMessage = {
      id: 'u-2',
      role: 'user',
      parts: [{ id: 'p-q', type: 'text', text: 'Next?' }],
    }
    const reply: UIMessage = {
      id: 'm-reply',
      role: 'assistant',
      parts: [{ id: 'p-r', type: 'text', text: 'Reply [2.2].' }],
    }
    const ids = partsOfTurn([earlierToolMessage, question, toolMessage, reply], 'm-reply').map(
      (part) => part.id,
    )

    assert.deepEqual(ids, ['p-reason', 'p-search-1', 'p-r'])
  })
})
