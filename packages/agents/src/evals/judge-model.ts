import type { CompletionModel } from '@anvia/core'
import { Pipeline, type PipelineObservabilityOptions } from '@anvia/core/pipeline'
import { z } from 'zod'
import { getModel, JUDGE_MODEL } from '../utils/model'

function withoutTemperature(base: CompletionModel): CompletionModel {
  return Object.assign(Object.create(base), {
    completion: ((request, options) =>
      base.completion(
        { ...request, temperature: undefined },
        options,
      )) satisfies CompletionModel['completion'],
  })
}

function withPipelineTracing(
  base: CompletionModel,
  observability: PipelineObservabilityOptions,
  pipeline: { id: string; name: string },
): CompletionModel {
  return Object.assign(Object.create(base), {
    completion: ((request, options) =>
      new Pipeline({
        ...pipeline,
        metadata: { provider: base.provider, modelId: base.modelId },
        inputSchema: z.null(),
        observability,
      })
        .step({ id: 'completion', run: () => base.completion(request, options) })
        .run({ input: null, abortSignal: options?.abortSignal })
        .then((result) => result.output)) satisfies CompletionModel['completion'],
  })
}

export function createJudgeModel(
  observability: PipelineObservabilityOptions,
  pipeline: { id: string; name: string },
): CompletionModel {
  return withoutTemperature(withPipelineTracing(getModel(JUDGE_MODEL), observability, pipeline))
}
