import { defineEvalSuite, runEvalCli } from '@anvia/core/evals'
import type { PipelineObservabilityOptions } from '@anvia/core/pipeline'
import { createLens } from '@plano/observability'
import type { DocumentEvidence } from '../../types'
import { formatEvidence } from '../../workflows/find-documents/extract'
import { createFindDocumentsPipeline } from '../../workflows/find-documents/pipeline'
import { cases, type FindDocumentsRun } from './cases'
import { deterministicMetrics } from './deterministic'

const CASE_TIMEOUT_MS = 300_000

const args = process.argv.slice(2)
const withJudge = !args.includes('--no-judge')
const selected = args.filter((arg) => arg !== '--no-judge')
const unknown = selected.filter((id) => !cases.some((c) => c.id === id))

if (unknown.length > 0) {
  console.error(`unknown case id: ${unknown.join(', ')}\nusage: eval [caseId ...] [--no-judge]`)
  process.exit(2)
}

const { client, pipelineObservability } = createLens()
const judgeMetrics = withJudge
  ? (await import('./judge')).createJudgeMetrics(pipelineObservability)
  : []

async function runFindDocuments(prompt: string, signal?: AbortSignal): Promise<FindDocumentsRun> {
  const stages: Record<string, unknown> = {}
  const observability: PipelineObservabilityOptions = {
    observers: {
      stages: {
        startRun: () => ({
          startStage: ({ path }) => ({
            end: ({ output }) => {
              stages[path.at(-1) ?? ''] = output
            },
          }),
          end: () => {},
        }),
      },
      lens: pipelineObservability.observers.lens,
    },
    primaryTrace: 'lens',
  }
  let output: FindDocumentsRun['output'] = null
  let trace: FindDocumentsRun['trace']
  let error: string | null = null

  try {
    const result = await createFindDocumentsPipeline({ observability }).run({
      input: { findDocumentPrompt: prompt },
      abortSignal: signal,
    })
    output = result.output

    if (result.trace?.traceId) trace = { ...result.trace, traceId: result.trace.traceId }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught)
  }

  const search = stages.search as { found?: string } | undefined
  const extract = stages.extract as { evidence?: DocumentEvidence[] } | undefined

  return {
    error,
    output,
    found: search?.found ?? '',
    evidence: extract?.evidence ? formatEvidence(extract.evidence) : '',
    trace,
  }
}

const suite = defineEvalSuite({
  name: 'find-documents',
  cases,
  target: (input, _testCase, context) => runFindDocuments(input, context?.signal),
  metrics: [...deterministicMetrics, ...judgeMetrics],
})

try {
  await runEvalCli({
    ...suite,
    exitCode: true,
    maxValueLength: 300,
    caseIds: selected.length > 0 ? selected : undefined,
    caseTimeoutMs: CASE_TIMEOUT_MS,
    reporters: [client.evalReporter()],
  })
} finally {
  await client
    .close()
    .catch((error) => console.warn('Lens close failed; traces may be lost:', error))
}
