import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isLandingVisit, landingVisit, resolveLanding } from './landing'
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
