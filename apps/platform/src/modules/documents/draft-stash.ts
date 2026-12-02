import { userStorageKey } from '../../lib/user-storage'
import {
  documentIdOf,
  initialDraftState,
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
  try {
    localStorage.setItem(
      stashKey(userId, documentId),
      JSON.stringify({ title: draft.title, content: draft.content }),
    )
  } catch {
    return
  }
}

function readStash(userId: string, documentId: string | null): Draft | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(stashKey(userId, documentId)) ?? 'null')

    if (typeof parsed?.title === 'string' && typeof parsed?.content === 'string') {
      return { title: parsed.title, content: parsed.content }
    }

    return null
  } catch {
    return null
  }
}

function removeStash(userId: string, documentId: string | null) {
  try {
    localStorage.removeItem(stashKey(userId, documentId))
  } catch {
    return
  }
}

function holdsUnsavedDraft(phase: DraftPhase) {
  return (
    phase.kind === 'dirty' ||
    phase.kind === 'creating' ||
    phase.kind === 'saving' ||
    phase.kind === 'error'
  )
}

/** Called when the session expires: keeps text that is not stored yet. */
export function stashUnsavedDraft(userId: string | null, state: DraftState) {
  if (userId && holdsUnsavedDraft(state.phase)) {
    writeStash(userId, documentIdOf(state.phase), state.draft)
  }
}

/** Called when the editor opens: a stashed draft comes back as dirty so autosave stores it. */
export function openDraftState(
  userId: string | null,
  document: AnalysisDocument | null,
): DraftState {
  const initial = initialDraftState(document)
  const stashed = userId ? readStash(userId, document?.id ?? null) : null

  if (!stashed) {
    return initial
  }

  return { ...initial, draft: stashed, phase: { kind: 'dirty', id: document?.id ?? null } }
}

/** Called after each draft change: a draft that has just become clean is stored, so its copy goes. */
export function clearStashOnClean(userId: string | null, before: DraftPhase, after: DraftPhase) {
  if (!userId || after.kind !== 'clean' || before.kind === 'clean') {
    return
  }

  removeStash(userId, documentIdOf(before))
  removeStash(userId, after.id)
}
