import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteDocument, listDocuments, updateDocument } from '../client'
import type { AnalysisDocumentSummary } from '../types'

export type DocumentsSync = {
  upsert: (document: AnalysisDocumentSummary) => void
  isDeleted: (id: string) => boolean
  renamed: AnalysisDocumentSummary | null
}

export const DocumentsSyncContext = createContext<DocumentsSync>({
  upsert: () => {},
  isDeleted: () => false,
  renamed: null,
})

function sortByUpdatedAt(documents: AnalysisDocumentSummary[]) {
  return [...documents].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

export function useDocumentsList() {
  const [documents, setDocuments] = useState<AnalysisDocumentSummary[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [renamed, setRenamed] = useState<AnalysisDocumentSummary | null>(null)
  const deletedIds = useRef(new Set<string>())

  useEffect(() => {
    let active = true

    listDocuments()
      .then((loaded) => {
        if (!active) {
          return
        }

        setDocuments((current) => {
          const known = new Set((current ?? []).map((document) => document.id))

          return sortByUpdatedAt([
            ...(current ?? []),
            ...loaded.filter(
              (document) => !known.has(document.id) && !deletedIds.current.has(document.id),
            ),
          ])
        })
      })
      .catch(() => {
        if (active) {
          setFailed(true)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const upsert = useCallback((saved: AnalysisDocumentSummary) => {
    if (deletedIds.current.has(saved.id)) {
      return
    }

    setDocuments((current) =>
      sortByUpdatedAt([saved, ...(current ?? []).filter((document) => document.id !== saved.id)]),
    )
  }, [])

  const rename = useCallback(
    async (id: string, title: string) => {
      const updated = await updateDocument(id, { title })
      upsert(updated)
      setRenamed(updated)
    },
    [upsert],
  )

  const remove = useCallback(async (id: string) => {
    deletedIds.current.add(id)

    try {
      await deleteDocument(id)
    } catch (error) {
      deletedIds.current.delete(id)
      throw error
    }

    setDocuments((current) => (current ?? []).filter((document) => document.id !== id))
  }, [])

  const isDeleted = useCallback((id: string) => deletedIds.current.has(id), [])

  const sync = useMemo<DocumentsSync>(
    () => ({ upsert, isDeleted, renamed }),
    [upsert, isDeleted, renamed],
  )

  return { documents, failed, sync, rename, remove }
}

export type DocumentsListController = ReturnType<typeof useDocumentsList>
