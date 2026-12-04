import { generateCompletion } from '@anvia/core'
import { Pipeline } from '@anvia/core/pipeline'
import { runAgent } from '../../core'
import { connectTavilyMcp } from '../../mcp/tavily'
import { searchWebWithSources } from '../../tools/web-search/service'
import { z } from 'zod'
import {
  type DocumentsResult,
  DocumentSelectionSchema,
  DocumentsResultSchema,
  FindDocumentsInputSchema,
  type FindDocumentsOptions,
  type RulePlan,
  RulePlanSchema,
  ScopeSchema,
} from '../../types'
import { getModel } from '../../utils/model'
import { formatEvidence, readDocument } from './extract'
import {
  ANSWER_INSTRUCTIONS,
  CLARIFY_INSTRUCTIONS,
  MAX_RULES,
  PLAN_INSTRUCTIONS,
  SCOPE_INSTRUCTIONS,
  SELECT_INSTRUCTIONS,
} from './instructions'

function ruleName(rule: RulePlan['rules'][number]) {
  const parts = [rule.type, rule.region]

  if (rule.number) parts.push(`Nomor ${rule.number}`)

  if (rule.year) parts.push(`Tahun ${rule.year}`)

  if (!rule.number) parts.push(rule.subject)

  return parts.filter(Boolean).join(' ')
}

export function createFindDocumentsPipeline(options: FindDocumentsOptions = {}) {
  const searchPipeline = createSearchPipeline(options)

  return new Pipeline({
    id: 'find-documents',
    name: 'Find Documents',
    inputSchema: FindDocumentsInputSchema,
    observability: options.observability,
  })
    .step({
      id: 'scope',
      run: async ({ input, abortSignal }) => {
        options.onStage?.('scope')

        const result = await generateCompletion({
          model: getModel(),
          abortSignal,
          prompt: input.findDocumentPrompt,
          instructions: SCOPE_INSTRUCTIONS,
          outputSchema: ScopeSchema,
        })

        return { request: input.findDocumentPrompt, scope: result.output }
      },
    })
    .step({
      id: 'find',
      run: async ({ input, abortSignal }): Promise<DocumentsResult> => {
        if (!input.scope.inScope) {
          return {
            status: 'out_of_scope',
            message: input.scope.message,
            levels: [],
            notFound: [],
            documents: [],
          }
        }

        const { output } = await searchPipeline.run({
          input: { request: input.request },
          abortSignal,
        })

        return output
      },
    })
}

function createSearchPipeline(options: FindDocumentsOptions) {
  return new Pipeline({
    id: 'find-documents-search',
    name: 'Find Documents search',
    inputSchema: z.object({ request: z.string() }),
    observability: options.observability,
  })
    .step({
      id: 'clarify',
      run: async ({ input, abortSignal }) => {
        options.onStage?.('clarify')

        const mcp = await connectTavilyMcp({
          transport: options.mcpTransport,
          signal: abortSignal,
        })

        try {
          const rules = await runAgent({
            abortSignal,
            prompt: input.request,
            instructions: CLARIFY_INSTRUCTIONS,
            tools: [],
            mcpServers: [mcp.server],
          }).text

          return { request: input.request, rules }
        } finally {
          await mcp.close().catch(() => {})
        }
      },
    })
    .step({
      id: 'plan',
      run: async ({ input, abortSignal }) => {
        options.onStage?.('plan')

        const result = await generateCompletion({
          model: getModel(),
          abortSignal,
          prompt: `Request: ${input.request}\n\nClarified rules:\n${input.rules}`,
          instructions: PLAN_INSTRUCTIONS,
          outputSchema: RulePlanSchema,
        })

        const plan = result.output
        const needed = new Set(plan.levels.filter((l) => l.needed).map((l) => l.level))
        const rules = plan.rules.filter((r) => needed.has(r.level)).slice(0, MAX_RULES)

        return { request: input.request, plan: { ...plan, rules } }
      },
    })
    .step({
      id: 'queries',
      run: ({ input }) => {
        options.onStage?.('queries')

        const queries = input.plan.rules.map((rule) => `${ruleName(rule)} pdf`)

        return { ...input, queries }
      },
    })
    .step({
      id: 'search',
      run: async ({ input, abortSignal }) => {
        options.onStage?.('search')

        const found = await Promise.all(
          input.queries.map(async (query) => {
            abortSignal?.throwIfAborted()
            const { text: results } = await searchWebWithSources(query).catch((error: Error) => {
              throw new Error(`search feat is unable to proceed due to ${error.message}`)
            })
            return `## ${query}\n${results}`
          }),
        )

        return { ...input, found: found.join('\n\n') }
      },
    })
    .step({
      id: 'select',
      run: async ({ input, abortSignal }) => {
        options.onStage?.('answer')

        const result = await generateCompletion({
          model: getModel(),
          abortSignal,
          prompt: `Request: ${input.request}\n\nPlan:\n${JSON.stringify(input.plan, null, 2)}\n\nSearch results per rule:\n${input.found}`,
          instructions: SELECT_INSTRUCTIONS,
          outputSchema: DocumentSelectionSchema,
        })

        return { request: input.request, levels: input.plan.levels, selection: result.output }
      },
    })
    .step({
      id: 'extract',
      run: async ({ input, abortSignal }) => {
        const evidence = await Promise.all(
          input.selection.documents.map((doc) => readDocument(doc)),
        )
        abortSignal?.throwIfAborted()

        return {
          request: input.request,
          levels: input.levels,
          notFound: input.selection.notFound,
          evidence,
        }
      },
    })
    .step({
      id: 'answer',
      run: async ({ input, abortSignal }) => {
        const result = await generateCompletion({
          model: getModel(),
          abortSignal,
          prompt: `Request: ${input.request}\n\nLevels from the plan:\n${JSON.stringify(input.levels, null, 2)}\n\nNot found so far:\n${JSON.stringify(input.notFound)}\n\nSelected documents and the text read from them:\n${formatEvidence(input.evidence)}`,
          instructions: ANSWER_INSTRUCTIONS,
          outputSchema: DocumentsResultSchema.omit({ status: true, message: true }),
        })

        return { status: 'found' as const, message: null, ...result.output }
      },
    })
}
