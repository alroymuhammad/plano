import {
  LAST_OPENED_DOCUMENT_NAME,
  readStoredItem,
  userStorageKey,
  writeStoredItem,
} from '../../lib/user-storage'
import type { DocumentsListStatus } from './hooks/use-documents-list'
import type { AnalysisDocumentSummary } from './types'

/**
 * `summaries` come from GET /documents, most recently updated first.
 * Returns the id to open, or null for a blank document.
 */
export function resolveLanding(
  lastOpenedId: string | null,
  summaries: AnalysisDocumentSummary[],
): string | null {
  const lastOpened = summaries.find((summary) => summary.id === lastOpenedId)

  if (lastOpened) {
    return lastOpened.id
  }

  return summaries[0]?.id ?? null
}

export type LandingResolution =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'redirect'; documentId: string }
  | { kind: 'blank' }

export function landingResolutionOf({
  isLanding,
  documentId,
  listStatus,
  lastOpenedId,
  summaries,
}: {
  isLanding: boolean
  documentId: string | undefined
  listStatus: DocumentsListStatus
  lastOpenedId: string | null
  summaries: AnalysisDocumentSummary[]
}): LandingResolution {
  if (!isLanding || documentId !== undefined) {
    return { kind: 'idle' }
  }

  if (listStatus === 'loading') {
    return { kind: 'pending' }
  }

  if (listStatus === 'error') {
    return { kind: 'blank' }
  }

  const targetId = resolveLanding(lastOpenedId, summaries)

  if (targetId) {
    return { kind: 'redirect', documentId: targetId }
  }

  return { kind: 'blank' }
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    landing?: boolean
  }
}

/**
 * Location state for a visit redirected by the landing rule. A landing visit that
 * finds no document falls back to the most recently updated one, quietly.
 */
export function landingVisit() {
  return { landing: true }
}

export function isLandingVisit(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'landing' in state && state.landing === true
}

export function readLastOpenedDocumentId(userId: string | null): string | null {
  if (!userId) {
    return null
  }

  return readStoredItem(userStorageKey(userId, LAST_OPENED_DOCUMENT_NAME))
}

export function writeLastOpenedDocumentId(userId: string | null, documentId: string) {
  if (!userId) {
    return
  }

  writeStoredItem(userStorageKey(userId, LAST_OPENED_DOCUMENT_NAME), documentId)
}
