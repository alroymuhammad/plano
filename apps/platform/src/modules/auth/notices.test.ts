import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseAuthNotice } from './notices'

describe('parseAuthNotice', () => {
  it('returns undefined for an unknown notice', () => {
    assert.equal(parseAuthNotice('bogus'), undefined)
  })

  it('ignores inherited Object.prototype keys', () => {
    assert.equal(parseAuthNotice('toString'), undefined)
  })

  it('returns the notice key for a known notice', () => {
    assert.equal(parseAuthNotice('expired'), 'expired')
  })
})
