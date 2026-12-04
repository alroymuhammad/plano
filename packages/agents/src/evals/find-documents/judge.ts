import { gEval } from '@anvia/core/evals'
import type { PipelineObservabilityOptions } from '@anvia/core/pipeline'
import { createJudgeModel } from '../judge-model'
import type { FindDocumentsRun, FindDocumentsExpected } from './cases'

const REPLACED_RULES = ['Perda Kota Surabaya 12/2014 (RTRW) is replaced by Perda 3/2025']

type Actual = (args: { output: FindDocumentsRun }) => string

const actual: Actual = ({ output }) =>
  JSON.stringify(output.error ? { error: output.error } : output.output, null, 2)

const actualWithEvidence: Actual = (args) =>
  `${actual(args)}\n\nExtracted text per document:\n${args.output.evidence || '(none)'}`

export function createJudgeMetrics(observability: PipelineObservabilityOptions) {
  const model = createJudgeModel(observability, {
    id: 'find-documents-judge',
    name: 'Find Documents judge',
  })

  const judge = (name: string, criteria: string, read: Actual = actual) =>
    gEval<string, FindDocumentsRun, FindDocumentsExpected, string, ['input', 'actualOutput']>({
      name,
      model,
      criteria,
      evaluationParams: ['input', 'actualOutput'],
      actual: read,
      required: false,
    })

  return [
    judge(
      'in-force',
      `Judge whether every listed document is the version in force today in Indonesia, not one that a newer rule revoked or replaced. An amendment passes only when its base rule is still in force. Known replacements:\n${REPLACED_RULES.map((r) => `- ${r}`).join('\n')}\nAn answer with no documents passes.`,
    ),
    judge(
      'redirect',
      'Only for an out-of-scope answer: judge whether its message, in the language of the request, says why the request is outside Plano and that Plano covers development and permit documents for Kota Surabaya. An answer with status found, or a run that ended in an error, passes.',
    ),
    judge(
      'relevance-grounded',
      "Judge each document's relevance line against that document's extracted text, listed after the answer. A line passes when it names a provision (Pasal, ayat or Bab) found in that text and says what it sets for the request's topic, with no claim the text does not support, and gives no verdict on whether the analyst's case complies. A document whose read state is unreadable, or detail_page with no provision on the topic, passes when its line only says the full text could not be read. In your reason, name each failing document and what is wrong or missing compared with its text. An answer with no documents passes.",
      actualWithEvidence,
    ),
  ]
}
