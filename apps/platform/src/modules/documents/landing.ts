import { LAST_OPENED_DOCUMENT_NAME, userStorageKey } from '../../lib/user-storage'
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

export function readLastOpenedDocumentId(userId: string | null): string | null {
  if (!userId) {
    return null
  }

  try {
    return localStorage.getItem(userStorageKey(userId, LAST_OPENED_DOCUMENT_NAME))
  } catch {
    return null
  }
}

export function writeLastOpenedDocumentId(userId: string | null, documentId: string) {
  if (!userId) {
    return
  }

  try {
    localStorage.setItem(userStorageKey(userId, LAST_OPENED_DOCUMENT_NAME), documentId)
  } catch {
    return
  }
}
