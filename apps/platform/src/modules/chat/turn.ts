import { isUnauthorizedError } from '../../lib/api'

export type TurnRef = { id: string; text: string }

export type TurnFailure =
  | { kind: 'retryable'; error: unknown }
  | { kind: 'session_expired'; error: unknown }
  | { kind: 'thread_gone' }
  | { kind: 'documents_gone'; documentIds: string[] }

export type ChatTurn =
  | { phase: 'idle'; interrupted: TurnRef | null }
  | { phase: 'running'; turn: TurnRef }
  | { phase: 'failed'; turn: TurnRef; failure: TurnFailure }

export type TurnEvent =
  | { type: 'send'; turn: TurnRef }
  | { type: 'retry' }
  | { type: 'succeeded' }
  | { type: 'failed'; failure: TurnFailure }
  | { type: 'stopped' }
  | { type: 'reset' }

export const idleTurn: ChatTurn = { phase: 'idle', interrupted: null }

export function turnReducer(state: ChatTurn, event: TurnEvent): ChatTurn {
  switch (event.type) {
    case 'send':
      return { phase: 'running', turn: event.turn }
    case 'retry':
      if (state.phase === 'failed' && isRetriable(state.failure)) {
        return { phase: 'running', turn: state.turn }
      }

      return state
    case 'succeeded':
      if (state.phase === 'running') {
        return idleTurn
      }

      return state
    case 'failed':
      if (state.phase === 'running') {
        return { phase: 'failed', turn: state.turn, failure: event.failure }
      }

      return state
    case 'stopped':
      if (state.phase === 'running') {
        return { phase: 'idle', interrupted: state.turn }
      }

      return state
    case 'reset':
      return idleTurn
  }
}

export function turnToSend(state: ChatTurn, text: string, freshId: string): TurnRef {
  if (state.phase === 'idle' && state.interrupted?.text === text) {
    return state.interrupted
  }

  if (state.phase === 'failed' && state.turn.text === text) {
    return state.turn
  }

  return { id: freshId, text }
}

export function isRetriable(failure: TurnFailure) {
  return failure.kind === 'retryable' || failure.kind === 'documents_gone'
}

export function canSend(state: ChatTurn) {
  return !(state.phase === 'failed' && state.failure.kind === 'thread_gone')
}

type HttpErrorBody = { code?: unknown; documentIds?: unknown }

function httpErrorBody(error: unknown): HttpErrorBody | null {
  if (typeof error !== 'object' || error === null || !('body' in error)) {
    return null
  }

  if (typeof error.body !== 'string') {
    return null
  }

  try {
    const parsed: unknown = JSON.parse(error.body)

    if (typeof parsed === 'object' && parsed !== null) {
      return parsed
    }
  } catch {
    return null
  }

  return null
}

export function failureOf(error: unknown): TurnFailure {
  if (isUnauthorizedError(error)) {
    return { kind: 'session_expired', error }
  }

  const body = httpErrorBody(error)

  if (body?.code === 'thread_not_found') {
    return { kind: 'thread_gone' }
  }

  if (body?.code === 'library_documents_unavailable') {
    const documentIds = Array.isArray(body.documentIds)
      ? body.documentIds.filter((id): id is string => typeof id === 'string')
      : []

    return { kind: 'documents_gone', documentIds }
  }

  return { kind: 'retryable', error }
}
