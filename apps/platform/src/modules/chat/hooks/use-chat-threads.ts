import { useCallback, useRef, useState } from 'react'
import { deleteChatThread, listChatThreads, renameChatThread } from '../client'
import type { ChatThread } from '../types'

function sortByUpdatedAt(threads: ChatThread[]) {
  return [...threads].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

export function useChatThreads() {
  const [threads, setThreads] = useState<ChatThread[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    const current = ++requestId.current
    setLoading(true)
    setError(null)

    try {
      const loaded = await listChatThreads()

      if (current !== requestId.current) {
        return
      }

      setThreads(sortByUpdatedAt(loaded))
    } catch (caught) {
      if (current !== requestId.current) {
        return
      }

      setError(caught)
    } finally {
      if (current === requestId.current) {
        setLoading(false)
      }
    }
  }, [])

  const upsert = useCallback((saved: ChatThread) => {
    setThreads((current) => {
      if (!current) {
        return null
      }

      return sortByUpdatedAt([saved, ...current.filter((thread) => thread.id !== saved.id)])
    })
  }, [])

  const rename = useCallback(async (id: string, title: string) => {
    const updated = await renameChatThread(id, title)

    setThreads((current) => {
      if (!current) {
        return [updated]
      }

      return sortByUpdatedAt([updated, ...current.filter((thread) => thread.id !== id)])
    })

    return updated
  }, [])

  const remove = useCallback(async (id: string) => {
    await deleteChatThread(id)
    setThreads((current) => (current ? current.filter((thread) => thread.id !== id) : null))
  }, [])

  return { threads, loading, error, refresh, upsert, rename, remove }
}

export type ChatThreadsController = ReturnType<typeof useChatThreads>
