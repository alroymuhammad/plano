import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { installFakeLocalStorage, type createFakeLocalStorage } from '../../lib/test-storage'
import { clearStashOnSettled, openDraftState, stashUnsavedDraft } from './draft-stash'
import { draftReducer, initialDraftState, type DraftState } from './draft'
import type { AnalysisDocument } from './types'

let storage: ReturnType<typeof createFakeLocalStorage>
let restoreStorage: () => void

beforeEach(() => {
  const installed = installFakeLocalStorage()
  storage = installed.storage
  restoreStorage = installed.restore
})

afterEach(() => {
  restoreStorage()
})

const existing: AnalysisDocument = {
  id: 'doc-1',
  title: 'Zoning memo',
  content: 'Saved text',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

function editedExisting(content: string): DraftState {
  return draftReducer(initialDraftState(existing), { type: 'edited', change: { content } })
}

describe('draft stash', () => {
  it('restores an unsaved edit to an existing document as dirty', () => {
    stashUnsavedDraft('analyst-a', editedExisting('Typed but not saved'))

    assert.deepEqual(openDraftState('analyst-a', existing), {
      draft: { title: 'Zoning memo', content: 'Typed but not saved' },
      saved: { title: 'Zoning memo', content: 'Saved text' },
      phase: { kind: 'dirty', id: 'doc-1' },
    })
  })

  it('keeps a typed title of a new document under the new-document key', () => {
    const typed = draftReducer(initialDraftState(null), {
      type: 'edited',
      change: { title: 'Permit memo' },
    })

    stashUnsavedDraft('analyst-a', typed)

    assert.deepEqual(openDraftState('analyst-a', null), {
      draft: { title: 'Permit memo', content: '' },
      saved: null,
      phase: { kind: 'dirty', id: null },
    })
  })

  it('keeps body text typed into an untitled new document', () => {
    const untitled = draftReducer(initialDraftState(null), {
      type: 'edited',
      change: { content: 'Body without title yet' },
    })

    stashUnsavedDraft('analyst-a', untitled)

    assert.deepEqual(openDraftState('analyst-a', null), {
      draft: { title: '', content: 'Body without title yet' },
      saved: null,
      phase: { kind: 'untitled' },
    })
  })

  it('keeps a draft whose save failed or was in flight', () => {
    const inFlight = draftReducer(editedExisting('Sent text'), { type: 'saveStarted' })
    const failed = draftReducer(inFlight, { type: 'failed' })

    assert.equal(failed.phase.kind, 'error')

    stashUnsavedDraft('analyst-a', failed)

    assert.deepEqual(openDraftState('analyst-a', existing).phase, { kind: 'dirty', id: 'doc-1' })
    assert.equal(openDraftState('analyst-a', existing).draft.content, 'Sent text')
  })

  it('keeps nothing for a draft that is already saved', () => {
    stashUnsavedDraft('analyst-a', initialDraftState(existing))

    assert.deepEqual(openDraftState('analyst-a', existing), initialDraftState(existing))
  })

  it('never restores one analyst’s draft for another', () => {
    stashUnsavedDraft('analyst-a', editedExisting('Private text'))

    assert.deepEqual(openDraftState('analyst-b', existing), initialDraftState(existing))
  })

  it('clears the stash once the draft becomes clean', () => {
    stashUnsavedDraft('analyst-a', editedExisting('Stored now'))

    clearStashOnSettled('analyst-a', { kind: 'dirty', id: 'doc-1' }, { kind: 'clean', id: 'doc-1' })

    assert.deepEqual(openDraftState('analyst-a', existing), initialDraftState(existing))
  })

  it('clears the new-document stash when cleared back to empty', () => {
    const typed = draftReducer(initialDraftState(null), {
      type: 'edited',
      change: { title: 'Permit memo' },
    })

    stashUnsavedDraft('analyst-a', typed)
    clearStashOnSettled('analyst-a', typed.phase, { kind: 'empty' })

    assert.deepEqual(openDraftState('analyst-a', null), initialDraftState(null))
  })

  it('does not clear the stash when a clean draft stays clean', () => {
    stashUnsavedDraft('analyst-a', editedExisting('Still unsaved elsewhere'))

    clearStashOnSettled('analyst-a', { kind: 'clean', id: 'doc-1' }, { kind: 'clean', id: 'doc-1' })

    assert.equal(openDraftState('analyst-a', existing).draft.content, 'Still unsaved elsewhere')
  })

  it('clears the new-document stash when that document is created', () => {
    const typed = draftReducer(initialDraftState(null), {
      type: 'edited',
      change: { title: 'Permit memo' },
    })

    stashUnsavedDraft('analyst-a', typed)
    stashUnsavedDraft('analyst-a', editedExisting('Other document'))

    clearStashOnSettled(
      'analyst-a',
      { kind: 'creating', sent: typed.draft },
      { kind: 'clean', id: 'doc-9' },
    )

    assert.deepEqual(openDraftState('analyst-a', null), initialDraftState(null))
    assert.equal(openDraftState('analyst-a', existing).draft.content, 'Other document')
  })

  it('ignores a stash that is not valid JSON', () => {
    stashUnsavedDraft('analyst-a', editedExisting('Garbled'))

    for (const key of storage.items.keys()) {
      storage.items.set(key, '{not json')
    }

    assert.deepEqual(openDraftState('analyst-a', existing), initialDraftState(existing))
  })
})
