import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deterministicMetrics } from './deterministic'

describe('find-documents deterministic metrics', () => {
  it('registers only status, anchors, url-in-source, and same-region', () => {
    assert.deepEqual(
      deterministicMetrics.map((m) => m.name),
      ['status', 'anchors', 'url-in-source', 'same-region'],
    )
  })
})
