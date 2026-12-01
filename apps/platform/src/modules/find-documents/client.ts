import { ApiRequestError, SESSION_EXPIRED_MESSAGE, apiFetch } from '../../lib/api'
import {
  FIND_DOCUMENTS_STAGES,
  type EnrichedDocumentsResult,
  type FindDocumentsStage,
} from './types'

const GENERIC_MESSAGE = 'Couldn’t complete the search. Try again.'

function parseData(data: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(data)

    if (typeof parsed === 'object' && parsed !== null) {
      return parsed as Record<string, unknown>
    }
  } catch {
    throw new ApiRequestError(GENERIC_MESSAGE)
  }

  throw new ApiRequestError(GENERIC_MESSAGE)
}

function isStage(value: unknown): value is FindDocumentsStage {
  return FIND_DOCUMENTS_STAGES.some((stage) => stage === value)
}

function readFrame(frame: string) {
  const lines = frame.split(/\r?\n/)
  const event = lines
    .find((line) => line.startsWith('event:'))
    ?.slice(6)
    .trim()
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n')

  return { event, data }
}

export async function findDocuments(
  prompt: string,
  signal: AbortSignal,
  onStage: (stage: FindDocumentsStage) => void,
): Promise<EnrichedDocumentsResult> {
  const response = await apiFetch('/api/find-documents', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  })

  if (response.status === 401) {
    throw new ApiRequestError(SESSION_EXPIRED_MESSAGE, response.status)
  }

  if (!response.ok || !response.body) {
    throw new ApiRequestError(GENERIC_MESSAGE, response.status)
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()

  try {
    return await readResult(reader, onStage)
  } finally {
    reader.cancel().catch(() => {})
  }
}

async function readResult(
  reader: ReadableStreamDefaultReader<string>,
  onStage: (stage: FindDocumentsStage) => void,
): Promise<EnrichedDocumentsResult> {
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()

    if (done) {
      throw new ApiRequestError(GENERIC_MESSAGE)
    }

    buffer += value
    const frames = buffer.split(/\r?\n\r?\n/)
    buffer = frames.pop() ?? ''

    for (const frame of frames) {
      const { event, data } = readFrame(frame)

      if (event === 'stage') {
        const { stage } = parseData(data)

        if (isStage(stage)) {
          onStage(stage)
        }
      }

      if (event === 'result') {
        return parseData(data).result as EnrichedDocumentsResult
      }

      if (event === 'error') {
        const { message } = parseData(data)

        throw new ApiRequestError(typeof message === 'string' ? message : GENERIC_MESSAGE)
      }
    }
  }
}
