import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { installFakeLocalStorage } from '../../lib/test-storage'
import { LAST_OPENED_DOCUMENT_NAME, userStorageKey } from '../../lib/user-storage'
import {
  isLandingVisit,
  landingResolutionOf,
  landingVisit,
  readLastOpenedDocumentId,
  resolveLanding,
} from './landing'
import type { AnalysisDocumentSummary } from './types'

function summary(id: string, updatedAt: string): AnalysisDocumentSummary {
  return { id, title: `Document ${id}`, createdAt: updatedAt, updatedAt }
}

describe('isLandingVisit', () => {
  it('recognises a visit redirected from the landing route', () => {
    assert.equal(isLandingVisit(landingVisit()), true)
    assert.equal(isLandingVisit({ landing: true, __TSR_key: 'key' }), true)
  })

  it('ignores visits that did not come from the landing route', () => {
    assert.equal(isLandingVisit(undefined), false)
    assert.equal(isLandingVisit(null), false)
    assert.equal(isLandingVisit({ __TSR_key: 'key' }), false)
    assert.equal(isLandingVisit({ newDocument: 'id' }), false)
  })
})

describe('resolveLanding', () => {
  it('lands on the last opened document when it is in the list', () => {
    const summaries = [
      summary('b', '2026-12-02T10:00:00.000Z'),
      summary('a', '2026-12-01T10:00:00.000Z'),
    ]

    assert.equal(resolveLanding('a', summaries), 'a')
  })

  it('falls back to the most recently updated document when the last opened one is gone', () => {
    const summaries = [
      summary('c', '2026-12-02T10:00:00.000Z'),
      summary('a', '2026-12-01T10:00:00.000Z'),
    ]

    assert.equal(resolveLanding('deleted', summaries), 'c')
    assert.equal(resolveLanding(null, summaries), 'c')
  })

  it('returns null for a blank document when there are no documents', () => {
    assert.equal(resolveLanding('deleted', []), null)
    assert.equal(resolveLanding(null, []), null)
  })
})

describe('landingResolutionOf', () => {
  const summaries = [
    summary('b', '2026-12-02T10:00:00.000Z'),
    summary('a', '2026-12-01T10:00:00.000Z'),
  ]

  it('is idle when not a landing visit or when a documentId is already present', () => {
    assert.deepEqual(
      landingResolutionOf({
        isLanding: false,
        documentId: undefined,
        listStatus: 'ready',
        lastOpenedId: null,
        summaries,
      }),
      { kind: 'idle' },
    )
    assert.deepEqual(
      landingResolutionOf({
        isLanding: true,
        documentId: 'a',
        listStatus: 'loading',
        lastOpenedId: 'a',
        summaries: [],
      }),
      { kind: 'idle' },
    )
  })

  it('stays pending while listStatus is loading, even if upserted summaries exist', () => {
    assert.deepEqual(
      landingResolutionOf({
        isLanding: true,
        documentId: undefined,
        listStatus: 'loading',
        lastOpenedId: 'a',
        summaries,
      }),
      { kind: 'pending' },
    )
  })

  it('falls back to blank when the list failed to load', () => {
    assert.deepEqual(
      landingResolutionOf({
        isLanding: true,
        documentId: undefined,
        listStatus: 'error',
        lastOpenedId: 'a',
        summaries: [],
      }),
      { kind: 'blank' },
    )
  })

  it('redirects when ready with a target or opens blank when empty', () => {
    assert.deepEqual(
      landingResolutionOf({
        isLanding: true,
        documentId: undefined,
        listStatus: 'ready',
        lastOpenedId: 'a',
        summaries,
      }),
      { kind: 'redirect', documentId: 'a' },
    )
    assert.deepEqual(
      landingResolutionOf({
        isLanding: true,
        documentId: undefined,
        listStatus: 'ready',
        lastOpenedId: null,
        summaries: [],
      }),
      { kind: 'blank' },
    )
  })
})

describe('readLastOpenedDocumentId', () => {
  it("returns the signed-in Analyst's id and ignores another Analyst's", () => {
    const { restore } = installFakeLocalStorage({
      [userStorageKey('analyst-a', LAST_OPENED_DOCUMENT_NAME)]: 'doc-a',
    })

    try {
      assert.equal(readLastOpenedDocumentId('analyst-a'), 'doc-a')
      assert.equal(readLastOpenedDocumentId('analyst-b'), null)
    } finally {
      restore()
    }
  })
})
