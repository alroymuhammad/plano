import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LAST_OPENED_DOCUMENT_NAME, clearUserStorage, userStorageKey } from './user-storage'

function fakeLocalStorage(initial: Record<string, string>) {
  const items = new Map(Object.entries(initial))

  return {
    items,
    get length() {
      return items.size
    },
    key: (index: number) => Array.from(items.keys())[index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

describe('clearUserStorage', () => {
  it('keeps the last opened document and clears the rest of the per-user data', () => {
    const lastOpened = userStorageKey('analyst-a', LAST_OPENED_DOCUMENT_NAME)
    const recentSearches = userStorageKey('analyst-a', 'findDocuments.recentSearches')
    const storage = fakeLocalStorage({
      [lastOpened]: 'doc-1',
      [recentSearches]: '["zoning"]',
      'plano.findDocuments.recentSearches': '["unscoped"]',
      theme: 'dark',
    })

    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })

    try {
      clearUserStorage()
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage')
    }

    assert.deepEqual(Array.from(storage.items.entries()), [
      [lastOpened, 'doc-1'],
      ['theme', 'dark'],
    ])
  })
})
