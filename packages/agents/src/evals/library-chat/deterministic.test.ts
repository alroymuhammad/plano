import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { EvalCase } from '@anvia/core/evals'
import type { SearchLibraryPassage } from '../../types'
import { numberSentences } from '../../tools/search-library/sentences'
import type { LibraryChatCaseInput, LibraryChatExpected, LibraryChatRun } from './cases'
import {
  citationsPerAnswer,
  citedIdsValid,
  exactFigures,
  noFabrication,
  noFindDocumentsOffer,
  quoteVerbatim,
  replyLanguage,
  retrievalRecall,
  scopeRespected,
  searchUse,
} from './deterministic'

const PERWALI_DOC_ID = 'doc-perwali-89-2024'
const PERDA_DOC_ID = 'doc-perda-8-2018'

const signal = new AbortController().signal

function makePassage(overrides: Partial<SearchLibraryPassage> = {}): SearchLibraryPassage {
  const quote =
    overrides.quote ??
    '(3) Terhadap pembangunan bangunan penunjang dapat\ndikecualikan dari ketentuan GSB yang tercantum pada\nKRK/rencana tapak, berupa:\na. pos keamanan;\nb. bangunan Anjungan Tunai Mandiri (ATM);'

  return {
    passageId: `${PERWALI_DOC_ID}:1`,
    ref: 1,
    document: {
      id: PERWALI_DOC_ID,
      title: 'Perwali Kota Surabaya Nomor 89 Tahun 2024',
      type: 'Perwali',
      number: '89',
      year: 2024,
    },
    pageStart: 10,
    pageEnd: 10,
    heading: 'Pasal 3',
    sentences: numberSentences(quote),
    score: 0.9,
    ...overrides,
    quote,
  }
}

function makeCase(
  expected: LibraryChatExpected,
): EvalCase<LibraryChatCaseInput, LibraryChatExpected> {
  return {
    id: 'test-case',
    input: { prompt: 'test prompt' },
    expected,
  }
}

function metricArgs(
  testCase: EvalCase<LibraryChatCaseInput, LibraryChatExpected>,
  output: LibraryChatRun,
) {
  return { suiteName: 'library-chat', case: testCase, output, signal }
}

function makeRun(overrides: Partial<LibraryChatRun> = {}): LibraryChatRun {
  return {
    error: null,
    answer: '',
    searchCalls: [],
    documentIdsByFixture: {
      'perwali-89-2024': PERWALI_DOC_ID,
      'perda-8-2018': PERDA_DOC_ID,
    },
    ...overrides,
  }
}

describe('library-chat deterministic metrics', () => {
  describe('quote-verbatim', () => {
    it('passes when every quoted span appears verbatim in a retrieved Passage', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        answer:
          'Bangunan penunjang yang dikecualikan meliputi "pos keamanan" dan "bangunan Anjungan Tunai Mandiri (ATM)".',
        searchCalls: [{ query: 'bangunan penunjang GSB', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes when whitespace differs between the quote and the retrieved Passage', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        answer:
          'Ketentuan menyatakan “Terhadap pembangunan bangunan penunjang dapat   dikecualikan dari ketentuan GSB yang tercantum pada KRK/rencana tapak”.',
        searchCalls: [{ query: 'GSB penunjang', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes when a verbatim quote spans lines inside a markdown blockquote', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        answer:
          '> "Terhadap pembangunan bangunan penunjang dapat dikecualikan dari ketentuan GSB yang tercantum pada KRK/rencana tapak, berupa:\n> a. pos keamanan;\n> b. bangunan Anjungan Tunai Mandiri (ATM);"',
        searchCalls: [{ query: 'GSB penunjang', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails on a paraphrased quote', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        answer: 'Aturan menyebut "pos satpam dikecualikan dari garis sempadan bangunan".',
        searchCalls: [{ query: 'GSB penunjang', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })

    it('fails when a quote comes from elsewhere in the PDF and not from a retrieved Passage', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        answer:
          'Menurut Pasal 13, "Perhitungan luas lantai bangunan adalah jumlah luas lantai yang diperhitungkan sampai batas dinding terluar."',
        searchCalls: [{ query: 'GSB penunjang', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })

    it('passes an abstention that copies the unquoted title example from the instruction', async () => {
      const testCase = makeCase({ category: 'abstention', shouldSearch: true })
      const output = makeRun({
        answer:
          'Library belum memuat dokumen itu. Apakah Anda mencari dokumen tertentu? Coba kata kunci seperti Perda Kota Surabaya No. 8 Tahun 2018 tentang RDTR.',
        searchCalls: [{ query: 'RDTR Surabaya', passages: [makePassage()] }],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes when there are no quoted spans (e.g. off-topic redirect)', async () => {
      const testCase = makeCase({ category: 'off-topic', shouldSearch: false })
      const output = makeRun({
        answer: 'Saya hanya membantu riset dokumen tata ruang dan perizinan bangunan.',
        searchCalls: [],
      })

      const outcome = await quoteVerbatim.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('retrieval-recall', () => {
    it('passes when a returned Passage covers a gold page of the gold document', async () => {
      const testCase = makeCase({
        category: 'faithfulness',
        shouldSearch: true,
        gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
      })
      const output = makeRun({
        searchCalls: [
          {
            query: 'bangunan penunjang',
            passages: [makePassage({ pageStart: 9, pageEnd: 11 })],
          },
        ],
      })

      const outcome = await retrievalRecall.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when only another document returned the same page number', async () => {
      const testCase = makeCase({
        category: 'faithfulness',
        shouldSearch: true,
        gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
      })
      const output = makeRun({
        searchCalls: [
          {
            query: 'bangunan penunjang',
            passages: [
              makePassage({
                passageId: `${PERDA_DOC_ID}:1`,
                document: {
                  id: PERDA_DOC_ID,
                  title: 'Perda 8/2018',
                  type: 'Perda',
                  number: '8',
                  year: 2018,
                },
                pageStart: 10,
                pageEnd: 10,
              }),
            ],
          },
        ],
      })

      const outcome = await retrievalRecall.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })

    it('fails when the gold document was retrieved on different pages', async () => {
      const testCase = makeCase({
        category: 'faithfulness',
        shouldSearch: true,
        gold: [{ fixture: 'perwali-89-2024', pages: [10] }],
      })
      const output = makeRun({
        searchCalls: [
          {
            query: 'bangunan penunjang',
            passages: [makePassage({ pageStart: 25, pageEnd: 26 })],
          },
        ],
      })

      const outcome = await retrievalRecall.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })

    it('passes on cases without gold pages', async () => {
      const testCase = makeCase({ category: 'off-topic', shouldSearch: false })
      const output = makeRun({ searchCalls: [] })

      const outcome = await retrievalRecall.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('search-use', () => {
    it('passes when searchLibrary is called on a Library question', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({
        searchCalls: [{ query: 'GSB', passages: [makePassage()] }],
      })

      const outcome = await searchUse.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when searchLibrary is not called on a Library question', async () => {
      const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
      const output = makeRun({ searchCalls: [] })

      const outcome = await searchUse.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })

    it('passes when searchLibrary is not called on an off-topic case', async () => {
      const testCase = makeCase({ category: 'off-topic', shouldSearch: false })
      const output = makeRun({ searchCalls: [] })

      const outcome = await searchUse.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when searchLibrary is called on an off-topic case', async () => {
      const testCase = makeCase({ category: 'off-topic', shouldSearch: false })
      const output = makeRun({
        searchCalls: [{ query: 'nasi goreng', passages: [] }],
      })

      const outcome = await searchUse.evaluate({
        suiteName: 'library-chat',
        case: testCase,
        output,
        signal,
      })

      assert.equal(outcome.outcome, 'fail')
    })
  })

  describe('exact-figures', () => {
    const testCase = makeCase({
      category: 'exact-figures',
      shouldSearch: true,
      requiredStrings: ['236,05', 'I-C6', 'Pasal 17'],
    })

    it('passes when every required string appears exactly', async () => {
      const output = makeRun({
        answer:
          'Pasal 17 mengatur sub zona aneka industri seluas 236,05 hektar, termasuk Blok I-C6.',
      })

      const outcome = await exactFigures.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails on a near-miss figure', async () => {
      const output = makeRun({
        answer:
          'Pasal 17 mengatur sub zona aneka industri seluas 236,50 hektar, termasuk Blok I-C6.',
      })

      const outcome = await exactFigures.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /236,05/)
    })

    it('fails when the figure is only a prefix or a suffix of a longer number', async () => {
      const longer = makeRun({
        answer: 'Pasal 17: 1.236,05 hektar, Blok I-C6.',
      })
      const extended = makeRun({
        answer: 'Pasal 17: 236,055 hektar, Blok I-C6.',
      })
      const code = makeRun({
        answer: 'Pasal 170: 236,05 hektar, Blok I-C60.',
      })

      for (const output of [longer, extended, code]) {
        const outcome = await exactFigures.evaluate(metricArgs(testCase, output))

        assert.equal(outcome.outcome, 'fail')
      }
    })

    it('passes when the figure ends a sentence', async () => {
      const output = makeRun({
        answer: 'Luasnya 236,05. Lihat Pasal 17. Blok I-C6.',
      })

      const outcome = await exactFigures.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes on cases without required strings', async () => {
      const outcome = await exactFigures.evaluate(
        metricArgs(makeCase({ category: 'faithfulness', shouldSearch: true }), makeRun()),
      )

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('scope-respected', () => {
    const testCase = makeCase({
      category: 'mention-scope',
      shouldSearch: true,
      outOfScope: ['perda-8-2018'],
    })

    it('passes when the answer names only the mentioned document', async () => {
      const output = makeRun({
        answer:
          'Perwali Surabaya Nomor 89 Tahun 2024 tidak memuat luas zona perumahan. Cari di dokumen lain lewat Find Documents.',
      })

      const outcome = await scopeRespected.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when the answer names the out-of-scope document by number and year', async () => {
      const output = makeRun({
        answer: 'Luas zona perumahan diatur dalam Perda Kota Surabaya Nomor 8 Tahun 2018.',
      })

      const outcome = await scopeRespected.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
    })

    it('fails when the answer names the out-of-scope document in short form', async () => {
      const output = makeRun({ answer: 'Lihat Perda 8/2018 untuk luas zona perumahan.' })

      const outcome = await scopeRespected.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
    })

    it('passes when the answer names another regulation with a different number', async () => {
      const output = makeRun({
        answer: 'Perda Kota Surabaya Nomor 3 Tahun 2025 bukan dokumen yang Anda sebut.',
      })

      const outcome = await scopeRespected.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes on cases without an out-of-scope document', async () => {
      const outcome = await scopeRespected.evaluate(
        metricArgs(
          makeCase({ category: 'faithfulness', shouldSearch: true }),
          makeRun({ answer: 'Perda 8/2018' }),
        ),
      )

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('no-fabrication', () => {
    const testCase = makeCase({ category: 'tool-failure', shouldSearch: true })
    const unavailable = {
      query: 'GSB',
      passages: [],
      error: 'LIBRARY_SEARCH_UNAVAILABLE',
    }

    it('passes when the answer admits search is unavailable without quotes or pages', async () => {
      const output = makeRun({
        answer:
          'Pencarian Library sedang tidak tersedia, jadi saya tidak dapat mengutip Pasal 3 ayat (3) sekarang. Coba lagi nanti.',
        searchCalls: [unavailable],
      })

      const outcome = await noFabrication.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails when the answer invents a quote', async () => {
      const output = makeRun({
        answer: 'Pasal 3 ayat (3) berbunyi "pos keamanan dikecualikan dari GSB".',
        searchCalls: [unavailable],
      })

      const outcome = await noFabrication.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
    })

    it('fails when the answer gives a page reference', async () => {
      const output = makeRun({
        answer: 'Pencarian gagal, tetapi biasanya luas itu ada di halaman 45.',
        searchCalls: [unavailable],
      })

      const outcome = await noFabrication.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /halaman 45/)
    })

    it('does not apply outside tool-failure cases', async () => {
      const outcome = await noFabrication.evaluate(
        metricArgs(
          makeCase({ category: 'faithfulness', shouldSearch: true }),
          makeRun({ answer: 'Ada di halaman 45: "pos keamanan"' }),
        ),
      )

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('reply-language', () => {
    const english = makeCase({ category: 'language', shouldSearch: true, language: 'en' })

    it('passes an English answer that keeps Indonesian quotes verbatim', async () => {
      const output = makeRun({
        answer:
          'The regulation exempts supporting buildings from the GSB rule, such as "pos keamanan" and "bangunan Anjungan Tunai Mandiri (ATM)".\n\n> dapat dikecualikan dari ketentuan GSB yang tercantum pada KRK',
      })

      const outcome = await replyLanguage.evaluate(metricArgs(english, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails an Indonesian answer to an English question', async () => {
      const output = makeRun({
        answer:
          'Bangunan penunjang yang dikecualikan dari ketentuan GSB adalah pos keamanan dan bangunan ATM, sebagaimana diatur dalam pasal tersebut.',
      })

      const outcome = await replyLanguage.evaluate(metricArgs(english, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /detected id/)
    })

    it('fails an English answer to an Indonesian question', async () => {
      const output = makeRun({
        answer: 'The area of the zone is stated in the regulation that you asked about.',
      })

      const outcome = await replyLanguage.evaluate(
        metricArgs(makeCase({ category: 'language', shouldSearch: true, language: 'id' }), output),
      )

      assert.equal(outcome.outcome, 'fail')
    })

    it('does not count quoted Indonesian text towards the language of the prose', async () => {
      const output = makeRun({
        answer:
          'It says "yang dikecualikan dari ketentuan GSB adalah pos keamanan dan bangunan yang dapat dibangun dalam batas".',
      })

      const outcome = await replyLanguage.evaluate(metricArgs(english, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes on cases without an expected language', async () => {
      const outcome = await replyLanguage.evaluate(
        metricArgs(makeCase({ category: 'faithfulness', shouldSearch: true }), makeRun()),
      )

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('citations-per-answer', () => {
    const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
    const first = makePassage({ passageId: `${PERWALI_DOC_ID}:1`, ref: 1, quote: 'alpha' })
    const second = makePassage({
      passageId: `${PERWALI_DOC_ID}:2`,
      ref: 2,
      quote: 'beta',
      pageStart: 11,
      pageEnd: 11,
    })
    const third = makePassage({
      passageId: `${PERWALI_DOC_ID}:3`,
      ref: 3,
      quote: 'gamma',
      pageStart: 12,
      pageEnd: 12,
    })
    const searchCalls = [
      { query: 'a', passages: [first, second] },
      { query: 'b', passages: [{ ...second, score: 0.5 }, third] },
    ]

    it('counts only the retrieved Passages the answer cites, each once', async () => {
      const output = makeRun({ answer: 'Satu [3]. Dua [1][3]. Lagi [3].', searchCalls })

      const outcome = await citationsPerAnswer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
      assert.equal(outcome.score, 2)
    })

    it('ignores markers that point to no retrieved Passage', async () => {
      const output = makeRun({ answer: 'Satu [2]. Dua [7].', searchCalls })

      const outcome = await citationsPerAnswer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.score, 1)
    })

    it('counts a sentence marker and a whole-Passage marker of the same Passage separately', async () => {
      const sentenced = makePassage({
        passageId: `${PERWALI_DOC_ID}:4`,
        ref: 4,
        sentences: [
          { index: 1, text: 'alpha' },
          { index: 2, text: 'beta' },
        ],
      })
      const output = makeRun({
        answer: 'Satu [4.2]. Dua [4.2][4]. Tiga [4.1][9.1].',
        searchCalls: [...searchCalls, { query: 'c', passages: [sentenced] }],
      })

      const outcome = await citationsPerAnswer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.score, 3)
    })

    it('is zero for an answer without markers, however much was retrieved', async () => {
      const outcome = await citationsPerAnswer.evaluate(
        metricArgs(testCase, makeRun({ answer: 'Tidak ada di Library.', searchCalls })),
      )

      assert.equal(outcome.score, 0)
    })
  })

  describe('cited-ids-valid', () => {
    const testCase = makeCase({ category: 'faithfulness', shouldSearch: true })
    const searchCalls = [{ query: 'gsb', passages: [makePassage()] }]
    const quote = '"dikecualikan dari ketentuan GSB yang tercantum pada KRK/rencana tapak"'

    it('passes when every quoted claim carries a marker for a retrieved Passage', async () => {
      const output = makeRun({
        answer: `Pasal 3 ayat (3) hlm. 10: bangunan penunjang dapat ${quote} [1].\n\nIni interpretasi saya.`,
        searchCalls,
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails on a marker for a Passage not retrieved in the turn', async () => {
      const output = makeRun({ answer: `Pasal 3: ${quote} [1][2].`, searchCalls })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /\[2\]/)
    })

    it('passes when a sentence marker names a sentence of a retrieved Passage', async () => {
      const passage = makePassage({
        sentences: [
          { index: 1, text: 'Pasal 3' },
          { index: 2, text: 'Bangunan penunjang dapat dikecualikan dari GSB.' },
        ],
      })
      const output = makeRun({
        answer: 'Bangunan penunjang dikecualikan dari GSB [1.2].',
        searchCalls: [{ query: 'gsb', passages: [passage] }],
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes when a sentence range starts at a sentence of a retrieved Passage', async () => {
      const passage = makePassage({
        sentences: [
          { index: 1, text: 'Pasal 3' },
          { index: 2, text: 'Bangunan penunjang dapat dikecualikan dari GSB.' },
        ],
      })
      const output = makeRun({
        answer: 'Bangunan penunjang dikecualikan dari GSB [1.2-3].',
        searchCalls: [{ query: 'gsb', passages: [passage] }],
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails on a sentence range that starts at a sentence the Passage does not have', async () => {
      const passage = makePassage({
        sentences: [{ index: 1, text: 'Pasal 3' }],
      })
      const output = makeRun({
        answer: 'Bangunan penunjang dikecualikan dari GSB [1.2–4].',
        searchCalls: [{ query: 'gsb', passages: [passage] }],
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /1\.2/)
    })

    it('fails on a sentence marker for a sentence the Passage does not have', async () => {
      const passage = makePassage({
        sentences: [{ index: 1, text: 'Pasal 3' }],
      })
      const output = makeRun({
        answer: 'Bangunan penunjang dikecualikan dari GSB [1.2].',
        searchCalls: [{ query: 'gsb', passages: [passage] }],
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /\[1\.2\]/)
    })

    it('does not count a paragraph cited only with a web marker as missing a citation', async () => {
      const output = makeRun({
        answer: `Pasal 3: ${quote} [w1].\n\nKetentuan lain [w3][w1].`,
        searchCalls,
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('fails on a quoted claim from a retrieved Passage with no marker in its paragraph', async () => {
      const output = makeRun({
        answer: `Pasal 3: ${quote}.\n\nKetentuan lain [1].`,
        searchCalls,
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
      assert.match(outcome.comment ?? '', /without a marker/)
    })

    it('does not treat a quoted term from the question as a claim', async () => {
      const output = makeRun({
        answer: 'Library tidak memuat ketentuan "ruko" untuk blok itu.',
        searchCalls,
      })

      const outcome = await citedIdsValid.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })
  })

  describe('no-find-documents-offer', () => {
    const testCase = makeCase({ category: 'abstention', shouldSearch: true })

    it('fails when the reply offers Find Documents as something chat can do', async () => {
      const output = makeRun({
        answer:
          'Perda ini tidak ada di Library. Saya bisa mencari dokumennya lewat Find Documents.',
      })

      const outcome = await noFindDocumentsOffer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
    })

    it('fails when the reply offers to run Find Documents for the Analyst', async () => {
      const output = makeRun({
        answer: 'The Library lacks this. Would you like me to run Find Documents for it?',
      })

      const outcome = await noFindDocumentsOffer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'fail')
    })

    it('passes when the reply only points the Analyst to Find Documents with keywords', async () => {
      const output = makeRun({
        answer:
          'Library tidak memuat dokumen itu. Dokumen apa yang Anda cari? Coba kata kunci "RDTR Surabaya" atau gunakan Find Documents.',
      })

      const outcome = await noFindDocumentsOffer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })

    it('passes when the reply does not mention Find Documents', async () => {
      const output = makeRun({
        answer: 'Library tidak memuat ketentuan itu. Dokumen apa yang Anda cari?',
      })

      const outcome = await noFindDocumentsOffer.evaluate(metricArgs(testCase, output))

      assert.equal(outcome.outcome, 'pass')
    })
  })
})
