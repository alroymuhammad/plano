import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createDocument, updateDocument } from '../client'
import type { AnalysisDocument, SaveStatus } from '../types'
import { DocumentsSyncContext } from './use-documents-list'

type Draft = { title: string; content: string }

export type OpenedDocument = { document: AnalysisDocument; draft?: Draft; activeKey?: string }

const CREATE_DELAY_MS = 500
const SAVE_DELAY_MS = 600

function appendToContent(current: string, addition: string) {
  if (current.trim().length === 0) {
    return addition
  }

  if (current.endsWith('\n\n')) {
    return `${current}${addition}`
  }

  if (current.endsWith('\n')) {
    return `${current}\n${addition}`
  }

  return `${current}\n\n${addition}`
}

const createdDocuments = new Map<string, OpenedDocument>()

export function takeCreatedDocument(id: string) {
  const opened = createdDocuments.get(id)
  createdDocuments.delete(id)

  return opened
}

export function useDocumentDraft({
  document,
  draft,
  activeKey,
  onCreated,
}: {
  document: AnalysisDocument | null
  draft?: Draft
  activeKey?: string
  onCreated?: (document: AnalysisDocument) => void
}) {
  const [title, setTitle] = useState(draft?.title ?? document?.title ?? '')
  const [content, setContent] = useState(draft?.content ?? document?.content ?? '')
  const [status, setStatus] = useState<SaveStatus>(document ? 'saved' : 'idle')
  const latest = useRef<Draft>({ title, content })
  const saved = useRef<Draft>({ title: document?.title ?? '', content: document?.content ?? '' })
  const documentId = useRef(document?.id ?? null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const busy = useRef(false)
  const runAgain = useRef(false)
  const handedOff = useRef(false)
  const mounted = useRef(false)
  const onCreatedRef = useRef(onCreated)
  const activeKeyRef = useRef(activeKey)
  const sync = useContext(DocumentsSyncContext)
  const syncRef = useRef(sync)
  const { renamed } = sync
  const appliedRename = useRef(renamed)

  useEffect(() => {
    onCreatedRef.current = onCreated
    syncRef.current = sync
  })

  useEffect(() => {
    if (!renamed || renamed === appliedRename.current || renamed.id !== documentId.current) {
      return
    }

    appliedRename.current = renamed
    saved.current.title = renamed.title
    latest.current.title = renamed.title
    setTitle(renamed.title)
  }, [renamed])

  const saveOnce = useCallback(async () => {
    const nextTitle = latest.current.title.trim()
    const nextContent = latest.current.content

    if (!documentId.current) {
      if (!nextTitle) {
        setStatus('idle')
        return
      }

      setStatus('saving')

      try {
        const created = await createDocument({ title: nextTitle, content: nextContent })
        documentId.current = created.id
        saved.current = { title: created.title, content: created.content }
        syncRef.current.upsert(created)
        setStatus('saved')

        if (mounted.current) {
          handedOff.current = true
          createdDocuments.set(created.id, {
            document: created,
            draft: latest.current,
            activeKey: activeKeyRef.current,
          })
          onCreatedRef.current?.(created)
        }
      } catch {
        setStatus('error')
      }

      return
    }

    if (syncRef.current.isDeleted(documentId.current)) {
      return
    }

    const patch: { title?: string; content?: string } = {}

    if (nextTitle && nextTitle !== saved.current.title) {
      patch.title = nextTitle
    }

    if (nextContent !== saved.current.content) {
      patch.content = nextContent
    }

    if (patch.title === undefined && patch.content === undefined) {
      setStatus('saved')
      return
    }

    setStatus('saving')

    try {
      const updated = await updateDocument(documentId.current, patch)
      const title = patch.title === undefined ? saved.current.title : updated.title
      saved.current = { title, content: updated.content }
      syncRef.current.upsert({ ...updated, title })
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }, [])

  const persist = useCallback(async () => {
    clearTimeout(timer.current)

    if (handedOff.current) {
      return
    }

    if (busy.current) {
      runAgain.current = true
      return
    }

    busy.current = true

    try {
      do {
        runAgain.current = false
        await saveOnce()
      } while (runAgain.current && !handedOff.current)
    } finally {
      busy.current = false
    }
  }, [saveOnce])

  useEffect(() => {
    mounted.current = true
    void persist()

    return () => {
      mounted.current = false
      void persist()
    }
  }, [persist])

  const schedule = useCallback(() => {
    clearTimeout(timer.current)
    const delay = documentId.current ? SAVE_DELAY_MS : CREATE_DELAY_MS
    timer.current = setTimeout(() => void persist(), delay)
  }, [persist])

  const changeTitle = useCallback(
    (value: string) => {
      latest.current.title = value
      setTitle(value)
      schedule()
    },
    [schedule],
  )

  const changeContent = useCallback(
    (value: string) => {
      latest.current.content = value
      setContent(value)
      schedule()
    },
    [schedule],
  )

  const getContext = useCallback(
    () => ({ title: latest.current.title, content: latest.current.content }),
    [],
  )

  const appendContent = useCallback(
    (addition: string) => {
      const trimmed = addition.trim()

      if (!trimmed) {
        return
      }

      changeContent(appendToContent(latest.current.content, trimmed))
    },
    [changeContent],
  )

  function commitTitle() {
    if (documentId.current && !latest.current.title.trim()) {
      latest.current.title = saved.current.title
      setTitle(saved.current.title)
    }

    void persist()
  }

  return {
    title,
    content,
    status,
    changeTitle,
    changeContent,
    commitTitle,
    getContext,
    appendContent,
  }
}
