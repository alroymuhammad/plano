import { Agent, createSummaryMemoryCompactor, type MemoryCompactionOptions } from '@anvia/core'
import { BASE_INSTRUCTION, COMPACTION_INSTRUCTION } from './instruction'
import { tools as defaultTools } from './tools/tools'
import type { CompactionOptions, RunAgentOptions } from './types'
import { DEFAULT_MODEL, getModel } from './utils/model'

export const DEFAULT_COMPACTION = {
  afterTokens: 12_000,
  recentTurns: 6,
  recentToolTurns: 2,
  conflictRetries: 2,
  modelId: DEFAULT_MODEL,
} satisfies CompactionOptions

function memoryCompaction(options: CompactionOptions): MemoryCompactionOptions {
  const afterTokens = options.afterTokens ?? DEFAULT_COMPACTION.afterTokens
  const recentTurns = options.recentTurns ?? DEFAULT_COMPACTION.recentTurns
  const recentToolTurns = options.recentToolTurns ?? DEFAULT_COMPACTION.recentToolTurns
  const conflictRetries = options.conflictRetries ?? DEFAULT_COMPACTION.conflictRetries
  const modelId = options.modelId ?? DEFAULT_COMPACTION.modelId
  const { compactor } = options

  return {
    trigger: { afterTokens },
    retention: { recentTurns, recentToolTurns },
    conflictRetries: { maxAttempts: conflictRetries },
    compactor:
      compactor ??
      createSummaryMemoryCompactor({
        model: getModel(modelId),
        instructions: COMPACTION_INSTRUCTION,
      }),
  }
}

export function runAgent({
  prompt,
  instructions = BASE_INSTRUCTION,
  tools = defaultTools,
  modelId,
  memory,
  session,
  observability,
  abortSignal,
  compaction,
}: RunAgentOptions) {
  const agent = new Agent({
    id: 'assistant',
    model: getModel(modelId),
    instructions,
    tools,
    memory: memory && {
      store: memory,
      savePolicy: 'run',
      compaction: compaction && memoryCompaction(compaction),
    },
    maxTurns: 75,
    observability,
  })
  return agent.stream({ prompt, session, abortSignal })
}
