import {
  readStoredItem,
  removeStoredItem,
  userStorageKey,
  writeStoredItem,
} from '../../lib/user-storage'
import {
  documentIdOf,
  hasUnsavedDraft,
  initialDraftState,
  restoreDraftState,
  type Draft,
  type DraftPhase,
  type DraftState,
} from './draft'
import type { AnalysisDocument } from './types'

const DRAFT_STASH_NAME = 'documentDraft'

function stashKey(userId: string, documentId: string | null) {
  return userStorageKey(userId, `${DRAFT_STASH_NAME}.${documentId ?? 'new'}`)
}

function writeStash(userId: string, documentId: string | null, draft: Draft) {
  writeStoredItem(
    stashKey(userId, documentId),
    JSON.stringify({ title: draft.title, content: draft.content }),
  )
}

function readStash(userId: string, documentId: string | null): Draft | null {
  try {
    const parsed = JSON.parse(readStoredItem(stashKey(userId, documentId)) ?? 'null')

    if (typeof parsed?.title === 'string' && typeof parsed?.content === 'string') {
      return { title: parsed.title, content: parsed.content }
    }

    return null
  } catch {
    return null
  }
}

function removeStash(userId: string, documentId: string | null) {
  removeStoredItem(stashKey(userId, documentId))
}

/** Called when the session expires: keeps text that is not stored yet. */
export function stashUnsavedDraft(userId: string | null, state: DraftState) {
  if (userId && hasUnsavedDraft(state.phase)) {
    writeStash(userId, documentIdOf(state.phase), state.draft)
  }
}

/** Called when the editor opens: a stashed draft comes back with its unsaved phase restored. */
export function openDraftState(
  userId: string | null,
  document: AnalysisDocument | null,
): DraftState {
  const stashed = userId ? readStash(userId, document?.id ?? null) : null

  if (!stashed) {
    return initialDraftState(document)
  }

  return restoreDraftState(document, stashed)
}

/** Called after each draft change: a draft that has left unsaved phases needs no stash. */
export function clearStashOnSettled(userId: string | null, before: DraftPhase, after: DraftPhase) {
  if (!userId || !hasUnsavedDraft(before) || hasUnsavedDraft(after)) {
    return
  }

  removeStash(userId, documentIdOf(before))
  removeStash(userId, documentIdOf(after))
}
