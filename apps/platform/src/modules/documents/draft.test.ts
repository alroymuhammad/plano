import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { draftReducer, flushOutcomeOf, initialDraftState, type DraftState } from './draft'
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

    assert.equal(flushOutcomeOf(typed), 'unsaved')
  })

  it('is pending for a new document with a title that has not been created yet', () => {
    assert.equal(
      flushOutcomeOf(edited(initialDraftState(null), { title: 'Permit memo' })),
      'pending',
    )
  })
})
