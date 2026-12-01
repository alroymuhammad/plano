import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiRequestError } from '../../../lib/api'
import { userStorageKey } from '../../../lib/user-storage'
import { findDocuments } from '../client'
import type { FindDocumentsState, LevelFilter } from '../types'

const RECENT_SEARCHES_NAME = 'findDocuments.recentSearches'
const MAX_RECENT_SEARCHES = 10
const OUT_OF_SCOPE_MESSAGE =
  'Plano covers planning and building regulations for Kota Surabaya only.'

function addRecentSearch(searches: string[], prompt: string) {
  return [prompt, ...searches.filter((item) => item.toLowerCase() !== prompt.toLowerCase())]
}

function loadRecentSearches(storageKey: string | null): string[] {
  if (!storageKey) {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')

    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .reduceRight<string[]>(addRecentSearch, [])
      .slice(0, MAX_RECENT_SEARCHES)
  } catch {
    return []
  }
}

function saveRecentSearches(storageKey: string | null, searches: string[]) {
  if (!storageKey) {
    return
  }

  try {
    localStorage.setItem(storageKey, JSON.stringify(searches))
  } catch {
    return
  }
}

export function useFindDocuments(userId: string | null) {
  const storageKey = userId ? userStorageKey(userId, RECENT_SEARCHES_NAME) : null
  const [state, setState] = useState<FindDocumentsState>({ kind: 'empty' })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<LevelFilter>('all')
  const [recentSearches, setRecentSearches] = useState(() => loadRecentSearches(storageKey))
  const latestRecentSearches = useRef(recentSearches)
  const running = useRef<AbortController | null>(null)

  useEffect(() => () => running.current?.abort(), [])

  const updateRecentSearches = useCallback(
    (update: (searches: string[]) => string[]) => {
      const next = update(latestRecentSearches.current)

      latestRecentSearches.current = next
      setRecentSearches(next)
      saveRecentSearches(storageKey, next)
    },
    [storageKey],
  )

  const search = useCallback(
    async (input: string) => {
      const prompt = input.trim()
      running.current?.abort()
      const controller = new AbortController()
      running.current = controller

      setQuery(prompt)
      setFilter('all')
      setState({ kind: 'loading', stage: 'scope', prompt })
      updateRecentSearches((searches) =>
        addRecentSearch(searches, prompt).slice(0, MAX_RECENT_SEARCHES),
      )

      try {
        const result = await findDocuments(prompt, controller.signal, (stage) => {
          if (!controller.signal.aborted) {
            setState({ kind: 'loading', stage, prompt })
          }
        })

        if (controller.signal.aborted) {
          return
        }

        if (result.status === 'out_of_scope') {
          setState({
            kind: 'out_of_scope',
            message: result.message?.trim() || OUT_OF_SCOPE_MESSAGE,
            prompt,
          })
          return
        }

        setState({ kind: 'found', result, prompt })
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }

        const message =
          error instanceof ApiRequestError
            ? error.message
            : 'Couldn’t reach Plano. Check your connection and try again.'

        setState({ kind: 'error', message, prompt })
      }
    },
    [updateRecentSearches],
  )

  const stop = useCallback(() => {
    running.current?.abort()
    running.current = null
    setState({ kind: 'empty' })
  }, [])

  const clear = useCallback(() => {
    running.current?.abort()
    running.current = null
    setQuery('')
    setFilter('all')
    setState({ kind: 'empty' })
  }, [])

  const removeRecentSearch = useCallback(
    (prompt: string) => {
      updateRecentSearches((searches) => searches.filter((item) => item !== prompt))
    },
    [updateRecentSearches],
  )

  const clearRecentSearches = useCallback(() => {
    updateRecentSearches(() => [])
  }, [updateRecentSearches])

  return {
    state,
    query,
    setQuery,
    filter,
    setFilter,
    search,
    stop,
    clear,
    recentSearches,
    removeRecentSearch,
    clearRecentSearches,
  }
}

export type FindDocumentsController = ReturnType<typeof useFindDocuments>
