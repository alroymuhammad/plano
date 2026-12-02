import type { AnalysisDocument, SaveStatus } from './types'

export type Draft = { title: string; content: string }

export type DraftPatch = { title?: string; content?: string }

export type DraftPhase =
  | { kind: 'empty' }
  | { kind: 'untitled' }
  | { kind: 'dirty'; id: string | null }
  | { kind: 'creating'; sent: Draft }
  | { kind: 'saving'; id: string; sent: Draft }
  | { kind: 'clean'; id: string }
  | { kind: 'error'; id: string | null }
  | { kind: 'deleted'; id: string }

export type DraftState = {
  draft: Draft
  saved: Draft | null
  phase: DraftPhase
}

export type DraftEvent =
  | { type: 'edited'; change: Partial<Draft> }
  | { type: 'titleCommitted' }
  | { type: 'renamed'; title: string }
  | { type: 'saveStarted' }
  | { type: 'created'; document: AnalysisDocument }
  | { type: 'updated'; document: AnalysisDocument }
  | { type: 'failed' }
  | { type: 'deleted' }

export function initialDraftState(document: AnalysisDocument | null): DraftState {
  if (!document) {
    return { draft: { title: '', content: '' }, saved: null, phase: { kind: 'empty' } }
  }

  const draft = { title: document.title, content: document.content }

  return { draft, saved: draft, phase: { kind: 'clean', id: document.id } }
}

export function restoreDraftState(document: AnalysisDocument | null, stashed: Draft): DraftState {
  const initial = initialDraftState(document)

  return { ...initial, draft: stashed, phase: afterEdit(initial.phase, stashed) }
}

export function patchOf(saved: Draft | null, draft: Draft): DraftPatch {
  const patch: DraftPatch = {}
  const title = draft.title.trim()

  if (title && title !== saved?.title) {
    patch.title = title
  }

  if (draft.content !== (saved?.content ?? '')) {
    patch.content = draft.content
  }

  return patch
}

export function documentIdOf(phase: DraftPhase): string | null {
  switch (phase.kind) {
    case 'empty':
    case 'untitled':
    case 'creating':
      return null
    case 'dirty':
    case 'saving':
    case 'clean':
    case 'error':
    case 'deleted':
      return phase.id
  }
}

export function saveStatusOf(phase: DraftPhase): SaveStatus {
  switch (phase.kind) {
    case 'empty':
    case 'untitled':
    case 'deleted':
      return 'idle'
    case 'dirty':
      return 'dirty'
    case 'creating':
    case 'saving':
      return 'saving'
    case 'clean':
      return 'saved'
    case 'error':
      return 'error'
  }
}

export function hasUnsavedDraft(phase: DraftPhase): boolean {
  switch (phase.kind) {
    case 'untitled':
    case 'dirty':
    case 'creating':
    case 'saving':
    case 'error':
      return true
    case 'empty':
    case 'clean':
    case 'deleted':
      return false
  }
}

export type FlushOutcome = 'pending' | 'saved' | 'unsaved'

function holdsText(draft: Draft) {
  return draft.title.trim() !== '' || draft.content.trim() !== ''
}

/** Whether the draft can be left without losing edits. A save still to be sent or in flight is pending. */
export function flushOutcomeOf(state: DraftState): FlushOutcome {
  switch (state.phase.kind) {
    case 'dirty':
    case 'creating':
    case 'saving':
      return 'pending'
    case 'error':
    case 'untitled':
      return 'unsaved'
    case 'empty':
    case 'clean':
    case 'deleted':
      return 'saved'
  }
}

function uncreatedPhase(draft: Draft): DraftPhase {
  return holdsText(draft) ? { kind: 'untitled' } : { kind: 'empty' }
}

function afterEdit(phase: DraftPhase, draft: Draft): DraftPhase {
  switch (phase.kind) {
    case 'creating':
    case 'saving':
    case 'deleted':
      return phase
    case 'clean':
      return { kind: 'dirty', id: phase.id }
    case 'empty':
    case 'untitled':
    case 'dirty':
    case 'error': {
      const id = phase.kind === 'empty' || phase.kind === 'untitled' ? null : phase.id

      if (id === null && !draft.title.trim()) {
        return uncreatedPhase(draft)
      }

      return { kind: 'dirty', id }
    }
  }
}

function afterSettled(state: DraftState, id: string, sent: Draft, saved: Draft): DraftState {
  const phase: DraftPhase = state.draft === sent ? { kind: 'clean', id } : { kind: 'dirty', id }

  return { ...state, saved, phase }
}

export function draftReducer(state: DraftState, event: DraftEvent): DraftState {
  const { phase } = state

  switch (event.type) {
    case 'edited': {
      if (phase.kind === 'deleted') {
        return state
      }

      const draft = { ...state.draft, ...event.change }

      return { ...state, draft, phase: afterEdit(phase, draft) }
    }

    case 'titleCommitted': {
      const revertTo = state.saved?.title

      if (revertTo === undefined || phase.kind === 'deleted' || state.draft.title.trim()) {
        return state
      }

      return { ...state, draft: { ...state.draft, title: revertTo } }
    }

    case 'renamed': {
      if (!state.saved || phase.kind === 'deleted') {
        return state
      }

      return {
        ...state,
        saved: { ...state.saved, title: event.title },
        draft: { ...state.draft, title: event.title },
      }
    }

    case 'saveStarted': {
      if (phase.kind !== 'dirty' && phase.kind !== 'error') {
        return state
      }

      if (phase.id === null) {
        if (!state.draft.title.trim()) {
          return { ...state, phase: uncreatedPhase(state.draft) }
        }

        return { ...state, phase: { kind: 'creating', sent: state.draft } }
      }

      const patch = patchOf(state.saved, state.draft)

      if (patch.title === undefined && patch.content === undefined) {
        return { ...state, phase: { kind: 'clean', id: phase.id } }
      }

      return { ...state, phase: { kind: 'saving', id: phase.id, sent: state.draft } }
    }

    case 'created': {
      if (phase.kind !== 'creating') {
        return state
      }

      const { document } = event

      return afterSettled(state, document.id, phase.sent, {
        title: document.title,
        content: document.content,
      })
    }

    case 'updated': {
      if (phase.kind !== 'saving') {
        return state
      }

      const { document } = event

      return afterSettled(state, phase.id, phase.sent, {
        title: document.title,
        content: document.content,
      })
    }

    case 'failed': {
      if (phase.kind === 'creating') {
        return { ...state, phase: { kind: 'error', id: null } }
      }

      if (phase.kind === 'saving') {
        return { ...state, phase: { kind: 'error', id: phase.id } }
      }

      return state
    }

    case 'deleted': {
      const id = documentIdOf(phase)

      if (id === null || phase.kind === 'deleted') {
        return state
      }

      return { ...state, phase: { kind: 'deleted', id } }
    }
  }
}
