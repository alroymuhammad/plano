const USER_KEY_PREFIX = 'plano.user.'
const UNSCOPED_KEYS = ['plano.findDocuments.recentSearches']

export function userStorageKey(userId: string, name: string) {
  return `${USER_KEY_PREFIX}${userId}.${name}`
}

export function clearUserStorage() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))

    for (const key of keys) {
      if (key !== null && (key.startsWith(USER_KEY_PREFIX) || UNSCOPED_KEYS.includes(key))) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    return
  }
}
