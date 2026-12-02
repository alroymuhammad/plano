import { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { deleteDocument, listDocuments, updateDocument } from '../client'
import type { AnalysisDocumentSummary } from '../types'

export type DocumentsListStatus = 'loading' | 'ready' | 'error'

export type DocumentsSync = {
  upsert: (document: AnalysisDocumentSummary) => void
  isDeleted: (id: string) => boolean
  subscribeRename: (listener: (document: AnalysisDocumentSummary) => void) => () => void
}

export const DocumentsSyncContext = createContext<DocumentsSync>({
  upsert: () => {},
  isDeleted: () => false,
  subscribeRename: () => () => {},
})

function sortByUpdatedAt(documents: AnalysisDocumentSummary[]) {
  return [...documents].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
}

type ListState = {
  status: DocumentsListStatus
  documents: AnalysisDocumentSummary[]
}

export function useDocumentsList() {
  const [list, setList] = useState<ListState>({ status: 'loading', documents: [] })
  const deletedIds = useRef(new Set<string>())
  const renameListeners = useRef(new Set<(document: AnalysisDocumentSummary) => void>())

  useEffect(() => {
    let active = true

    listDocuments()
      .then((loaded) => {
        if (!active) {
          return
        }

        setList((current) => {
          const known = new Set(current.documents.map((document) => document.id))

          return {
            status: 'ready',
            documents: sortByUpdatedAt([
              ...current.documents,
              ...loaded.filter(
                (document) => !known.has(document.id) && !deletedIds.current.has(document.id),
              ),
            ]),
          }
        })
      })
      .catch(() => {
        if (active) {
          setList((current) => ({ ...current, status: 'error' }))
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

    setList((current) => ({
      ...current,
      documents: sortByUpdatedAt([
        saved,
        ...current.documents.filter((document) => document.id !== saved.id),
      ]),
    }))
  }, [])

  const rename = useCallback(
    async (id: string, title: string) => {
      const updated = await updateDocument(id, { title })
      upsert(updated)
      renameListeners.current.forEach((listener) => listener(updated))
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

    setList((current) => ({
      ...current,
      documents: current.documents.filter((document) => document.id !== id),
    }))
  }, [])

  const isDeleted = useCallback((id: string) => deletedIds.current.has(id), [])

  const subscribeRename = useCallback((listener: (document: AnalysisDocumentSummary) => void) => {
    renameListeners.current.add(listener)

    return () => {
      renameListeners.current.delete(listener)
    }
  }, [])

  const sync = useMemo<DocumentsSync>(
    () => ({ upsert, isDeleted, subscribeRename }),
    [upsert, isDeleted, subscribeRename],
  )

  return { status: list.status, documents: list.documents, sync, rename, remove }
}

export type DocumentsListController = ReturnType<typeof useDocumentsList>
