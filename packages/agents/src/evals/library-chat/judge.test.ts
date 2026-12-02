import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { EvalCase } from '@anvia/core/evals'
import type { SearchLibraryPassage } from '../../types'
import type {
  LibraryChatCaseInput,
  LibraryChatCategory,
  LibraryChatExpected,
  LibraryChatRun,
} from './cases'
import { buildJudgePrompt, judgeApplies } from './judge'

const signal = new AbortController().signal

function makePassage(passageId: string, quote: string): SearchLibraryPassage {
  return {
    passageId,
    ref: 1,
    document: { id: 'doc', title: 'Perwali 89/2024', type: 'Perwali', number: '89', year: 2024 },
    pageStart: 10,
    pageEnd: 10,
    heading: 'Pasal 3',
    quote,
    sentences: [],
    score: 0.9,
  }
}

function makeArgs(
  category: LibraryChatCategory,
  output: Partial<LibraryChatRun> = {},
  judgeNote?: string,
) {
  const testCase: EvalCase<LibraryChatCaseInput, LibraryChatExpected> = {
    id: 'test-case',
    input: { prompt: 'Apa isi Pasal 25?' },
    expected: { category, shouldSearch: true, judgeNote },
  }

  return {
    suiteName: 'library-chat',
    case: testCase,
    output: {
      error: null,
      answer: 'Jawaban.',
      searchCalls: [],
      documentIdsByFixture: {},
      ...output,
    },
    signal,
  }
}

describe('judgeApplies', () => {
  it('runs only for the listed categories', () => {
    assert.equal(judgeApplies(['abstention'], makeArgs('abstention')), true)
    assert.equal(judgeApplies(['abstention'], makeArgs('false-premise')), false)
  })
})

describe('buildJudgePrompt', () => {
  it('lists each retrieved Passage once, across searchLibrary calls', () => {
    const repeated = makePassage('p1', 'Mezzanine dianggap lantai penuh.')
    const args = makeArgs('faithfulness', {
      searchCalls: [
        { query: 'a', passages: [repeated] },
        {
          query: 'b',
          passages: [repeated, makePassage('p2', 'PBG berlaku selama tidak ada perubahan.')],
        },
      ],
    })
    const prompt = buildJudgePrompt(args, true)

    assert.equal(prompt.split('Mezzanine dianggap lantai penuh.').length - 1, 1)
    assert.match(prompt, /PBG berlaku selama tidak ada perubahan\./)
  })

  it('marks an empty retrieval and leaves Passages out when not requested', () => {
    const withPassages = buildJudgePrompt(makeArgs('faithfulness'), true)
    const without = buildJudgePrompt(
      makeArgs('faithfulness', {
        searchCalls: [{ query: 'a', passages: [makePassage('p1', 'x')] }],
      }),
      false,
    )

    assert.match(withPassages, /none: searchLibrary returned no Passages/)
    assert.doesNotMatch(without, /retrieved_passages/)
  })

  it('includes the case note only when the case has one', () => {
    assert.doesNotMatch(buildJudgePrompt(makeArgs('false-premise'), false), /case_note/)
    assert.match(
      buildJudgePrompt(makeArgs('false-premise', {}, 'Pasal 25 does not exist.'), false),
      /<case_note>\nPasal 25 does not exist\./,
    )
  })
})
