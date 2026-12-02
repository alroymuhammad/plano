import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  draftReducer,
  flushOutcomeOf,
  hasUnsavedDraft,
  initialDraftState,
  restoreDraftState,
  type DraftPhase,
  type DraftState,
} from './draft'
import type { AnalysisDocument } from './types'

const existing: AnalysisDocument = {
  id: 'doc-1',
  title: 'Zoning memo',
  content: 'Saved text',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

function edited(state: DraftState, change: { title?: string; content?: string }): DraftState {
  return draftReducer(state, { type: 'edited', change })
}

describe('draftReducer: empty and untitled phases', () => {
  it('distinguishes empty new drafts from untitled drafts with body text', () => {
    const empty = initialDraftState(null)

    assert.deepEqual(empty.phase, { kind: 'empty' })

    const untitled = edited(empty, { content: 'Body only' })

    assert.deepEqual(untitled.phase, { kind: 'untitled' })

    const titled = edited(untitled, { title: 'Permit memo' })

    assert.deepEqual(titled.phase, { kind: 'dirty', id: null })

    const backToUntitled = edited(titled, { title: '' })

    assert.deepEqual(backToUntitled.phase, { kind: 'untitled' })

    const cleared = edited(backToUntitled, { content: '   ' })

    assert.deepEqual(cleared.phase, { kind: 'empty' })
  })
})

describe('hasUnsavedDraft', () => {
  it('classifies every draft phase exhaustively', () => {
    const cases: Array<[DraftPhase, boolean]> = [
      [{ kind: 'empty' }, false],
      [{ kind: 'clean', id: 'doc-1' }, false],
      [{ kind: 'deleted', id: 'doc-1' }, false],
      [{ kind: 'untitled' }, true],
      [{ kind: 'dirty', id: null }, true],
      [{ kind: 'dirty', id: 'doc-1' }, true],
      [{ kind: 'creating', sent: { title: 'A', content: '' } }, true],
      [{ kind: 'saving', id: 'doc-1', sent: { title: 'A', content: 'B' } }, true],
      [{ kind: 'error', id: null }, true],
      [{ kind: 'error', id: 'doc-1' }, true],
    ]

    for (const [phase, expected] of cases) {
      assert.equal(hasUnsavedDraft(phase), expected, phase.kind)
    }
  })
})

describe('restoreDraftState', () => {
  it('restores the matching phase for existing, titled, untitled, and empty drafts', () => {
    assert.deepEqual(restoreDraftState(existing, { title: 'Zoning memo', content: 'New' }).phase, {
      kind: 'dirty',
      id: 'doc-1',
    })
    assert.deepEqual(restoreDraftState(null, { title: 'Permit memo', content: '' }).phase, {
      kind: 'dirty',
      id: null,
    })
    assert.deepEqual(restoreDraftState(null, { title: '', content: 'Body only' }).phase, {
      kind: 'untitled',
    })
    assert.deepEqual(restoreDraftState(null, { title: '', content: '' }).phase, {
      kind: 'empty',
    })
  })
})

describe('flushOutcomeOf', () => {
  it('is saved for a document with no edits', () => {
    assert.equal(flushOutcomeOf(initialDraftState(existing)), 'saved')
  })

  it('is pending while an edit waits to be sent', () => {
    assert.equal(flushOutcomeOf(edited(initialDraftState(existing), { content: 'New' })), 'pending')
  })

  it('is pending while a save is in flight', () => {
    const sending = draftReducer(edited(initialDraftState(existing), { content: 'New' }), {
      type: 'saveStarted',
    })

    assert.equal(sending.phase.kind, 'saving')
    assert.equal(flushOutcomeOf(sending), 'pending')
  })

  it('is unsaved after a failed save', () => {
    const sending = draftReducer(edited(initialDraftState(existing), { content: 'New' }), {
      type: 'saveStarted',
    })

    assert.equal(flushOutcomeOf(draftReducer(sending, { type: 'failed' })), 'unsaved')
  })

  it('is saved for a blank new document', () => {
    assert.equal(flushOutcomeOf(initialDraftState(null)), 'saved')
  })

  it('is unsaved for a new document with body text but no title, which autosave does not store', () => {
    const typed = edited(initialDraftState(null), { content: 'Body only' })

    assert.equal(typed.phase.kind, 'untitled')
    assert.equal(flushOutcomeOf(typed), 'unsaved')
  })

  it('is pending for a new document with a title that has not been created yet', () => {
    assert.equal(
      flushOutcomeOf(edited(initialDraftState(null), { title: 'Permit memo' })),
      'pending',
    )
  })
})
