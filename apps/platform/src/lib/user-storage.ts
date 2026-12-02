const USER_KEY_PREFIX = 'plano.user.'
const UNSCOPED_KEYS = ['plano.findDocuments.recentSearches']
export const LAST_OPENED_DOCUMENT_NAME = 'lastOpenedDocument'
const KEPT_USER_NAMES = [LAST_OPENED_DOCUMENT_NAME]

export function userStorageKey(userId: string, name: string) {
  return `${USER_KEY_PREFIX}${userId}.${name}`
}

export function readStoredItem(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStoredItem(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    return
  }
}

export function removeStoredItem(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    return
  }
}

export function clearUserStorage() {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))

    for (const key of keys) {
      if (
        key !== null &&
        !KEPT_USER_NAMES.some((name) => key.endsWith(`.${name}`)) &&
        (key.startsWith(USER_KEY_PREFIX) || UNSCOPED_KEYS.includes(key))
      ) {
        localStorage.removeItem(key)
      }
    }
  } catch {
    return
  }
}
