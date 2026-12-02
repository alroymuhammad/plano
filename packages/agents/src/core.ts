import { Agent, createSummaryMemoryCompactor, type MemoryCompactionOptions } from '@anvia/core'
import { BASE_INSTRUCTION, COMPACTION_INSTRUCTION } from './instruction'
import { createChatTools } from './tools/tools'
import type { CompactionOptions, RunAgentOptions } from './types'
import { DEFAULT_MODEL, getModel } from './utils/model'

/**
 * `maxTokens` leaves headroom for reasoning tokens (`deepseek-v4.1-flash-1017`
 * used 2.3k-5.4k reasoning tokens + 0.7k-1.9k text tokens on a 36k-token
 * transcript; 4096 still returned empty summaries).
 */
export const DEFAULT_COMPACTION = {
  afterTokens: 12_000,
  recentTurns: 6,
  recentToolTurns: 2,
  conflictRetries: 2,
  modelId: DEFAULT_MODEL,
  maxTokens: 8_192,
} satisfies CompactionOptions

function memoryCompaction(options: CompactionOptions): MemoryCompactionOptions {
  const afterTokens = options.afterTokens ?? DEFAULT_COMPACTION.afterTokens
  const recentTurns = options.recentTurns ?? DEFAULT_COMPACTION.recentTurns
  const recentToolTurns = options.recentToolTurns ?? DEFAULT_COMPACTION.recentToolTurns
  const conflictRetries = options.conflictRetries ?? DEFAULT_COMPACTION.conflictRetries
  const modelId = options.modelId ?? DEFAULT_COMPACTION.modelId
  const maxTokens = options.maxTokens ?? DEFAULT_COMPACTION.maxTokens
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
        maxTokens,
      }),
  }
}

export function runAgent({
  prompt,
  instructions = BASE_INSTRUCTION,
  tools = createChatTools(),
  mcpServers,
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
    mcpServers,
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
