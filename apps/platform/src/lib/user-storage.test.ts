import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { installFakeLocalStorage } from './test-storage'
import { LAST_OPENED_DOCUMENT_NAME, clearUserStorage, userStorageKey } from './user-storage'

describe('clearUserStorage', () => {
  it('keeps the last opened document and clears the rest of the per-user data', () => {
    const lastOpened = userStorageKey('analyst-a', LAST_OPENED_DOCUMENT_NAME)
    const recentSearches = userStorageKey('analyst-a', 'findDocuments.recentSearches')
    const { storage, restore } = installFakeLocalStorage({
      [lastOpened]: 'doc-1',
      [recentSearches]: '["zoning"]',
      'plano.findDocuments.recentSearches': '["unscoped"]',
      theme: 'dark',
    })

    try {
      clearUserStorage()
    } finally {
      restore()
    }

    assert.deepEqual(Array.from(storage.items.entries()), [
      [lastOpened, 'doc-1'],
      ['theme', 'dark'],
    ])
  })
})
