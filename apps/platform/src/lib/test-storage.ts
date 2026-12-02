export function createFakeLocalStorage(initial: Record<string, string> = {}) {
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

export function installFakeLocalStorage(initial: Record<string, string> = {}) {
  const storage = createFakeLocalStorage(initial)

  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })

  return {
    storage,
    restore() {
      Reflect.deleteProperty(globalThis, 'localStorage')
    },
  }
}
