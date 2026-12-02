import { useContext, useEffect, useState, useSyncExternalStore } from 'react'
import { createDocument, updateDocument } from '../client'
import { clearStashOnSettled, openDraftState, stashUnsavedDraft } from '../draft-stash'
import {
  documentIdOf,
  draftReducer,
  flushOutcomeOf,
  patchOf,
  saveStatusOf,
  type Draft,
  type DraftEvent,
} from '../draft'
import type { AnalysisDocument } from '../types'
import { DocumentsSyncContext, type DocumentsSync } from './use-documents-list'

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

type Handlers = {
  sync: Pick<DocumentsSync, 'upsert' | 'isDeleted'>
  onCreated?: (document: AnalysisDocument) => void
}

function createDraftEngine(document: AnalysisDocument | null, userId: string | null) {
  let state = openDraftState(userId, document)
  let attached = false
  let detachSaves = true
  let timer: ReturnType<typeof setTimeout> | undefined
  let handlers: Handlers = { sync: { upsert: () => {}, isDeleted: () => false } }
  let flushWaiters: Array<(saved: boolean) => void> = []
  const listeners = new Set<() => void>()

  function schedule() {
    clearTimeout(timer)

    if (attached && state.phase.kind === 'dirty') {
      const delay = state.phase.id === null ? CREATE_DELAY_MS : SAVE_DELAY_MS
      timer = setTimeout(save, delay)
    }
  }

  function dispatch(event: DraftEvent) {
    const next = draftReducer(state, event)

    if (next === state) {
      return
    }

    clearStashOnSettled(userId, state.phase, next.phase)
    state = next
    schedule()
    listeners.forEach((listener) => listener())
    settleFlush()
  }

  function settleFlush() {
    if (flushWaiters.length === 0) {
      return
    }

    const outcome = flushOutcomeOf(state)

    if (outcome === 'pending') {
      if (state.phase.kind === 'dirty') {
        save()
      }

      return
    }

    const waiters = flushWaiters
    flushWaiters = []
    waiters.forEach((resolve) => resolve(outcome === 'saved'))
  }

  async function create(sent: Draft) {
    let created: AnalysisDocument

    try {
      created = await createDocument({ title: sent.title.trim(), content: sent.content })
    } catch {
      dispatch({ type: 'failed' })
      return
    }

    handlers.sync.upsert(created)
    dispatch({ type: 'created', document: created })

    if (attached) {
      handlers.onCreated?.(created)
    }

    saveWhenDetached()
  }

  async function update(id: string, sent: Draft) {
    const patch = patchOf(state.saved, sent)
    let updated: AnalysisDocument

    try {
      updated = await updateDocument(id, patch)
    } catch {
      dispatch({ type: 'failed' })
      return
    }

    const title = patch.title === undefined ? (state.saved?.title ?? updated.title) : updated.title
    const stored = { ...updated, title }

    handlers.sync.upsert(stored)
    dispatch({ type: 'updated', document: stored })
    saveWhenDetached()
  }

  function save() {
    clearTimeout(timer)

    const { phase } = state

    if ((phase.kind === 'dirty' || phase.kind === 'error') && phase.id !== null) {
      if (handlers.sync.isDeleted(phase.id)) {
        dispatch({ type: 'deleted' })
        return
      }
    }

    const before = state

    dispatch({ type: 'saveStarted' })

    if (state === before) {
      return
    }

    if (state.phase.kind === 'creating') {
      void create(state.phase.sent)
    }

    if (state.phase.kind === 'saving') {
      void update(state.phase.id, state.phase.sent)
    }
  }

  function saveWhenDetached() {
    if (!attached && detachSaves && state.phase.kind === 'dirty') {
      save()
    }
  }

  function changeTitle(title: string) {
    dispatch({ type: 'edited', change: { title } })
  }

  function changeContent(content: string) {
    dispatch({ type: 'edited', change: { content } })
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    setHandlers(next: Handlers) {
      handlers = next
    },
    setCanSaveOnDetach(next: boolean) {
      detachSaves = next
    },
    attach() {
      attached = true
      schedule()
    },
    detach() {
      attached = false
      clearTimeout(timer)

      // Leaving after "Couldn’t save" tries again too (product 0016).
      if (detachSaves && (state.phase.kind === 'dirty' || state.phase.kind === 'error')) {
        save()
      }
    },
    stash(targetUserId: string) {
      detachSaves = false
      stashUnsavedDraft(targetUserId, state)
    },
    dispatch,
    changeTitle,
    changeContent,
    appendContent(addition: string) {
      const trimmed = addition.trim()

      if (!trimmed) {
        return
      }

      changeContent(appendToContent(state.draft.content, trimmed))
    },
    commitTitle() {
      dispatch({ type: 'titleCommitted' })
      save()
    },
    flush() {
      return new Promise<boolean>((resolve) => {
        flushWaiters.push(resolve)

        if (state.phase.kind === 'error') {
          save()
        }

        settleFlush()
      })
    },
    getContext: () => state.draft,
  }
}

export function useDocumentDraft({
  document,
  userId,
  expiredUserId,
  canSaveOnDetach,
  onCreated,
}: {
  document: AnalysisDocument | null
  userId: string | null
  expiredUserId: string | null
  canSaveOnDetach: boolean
  onCreated?: (document: AnalysisDocument) => void
}) {
  const [engine] = useState(() => createDraftEngine(document, userId))
  const sync = useContext(DocumentsSyncContext)
  const { draft, phase } = useSyncExternalStore(engine.subscribe, engine.getState)

  useEffect(() => {
    engine.setHandlers({ sync, onCreated })
  })

  useEffect(() => {
    engine.setCanSaveOnDetach(canSaveOnDetach)
  }, [engine, canSaveOnDetach])

  useEffect(() => {
    engine.attach()

    return () => engine.detach()
  }, [engine])

  useEffect(() => {
    if (expiredUserId) {
      engine.stash(expiredUserId)
    }
  }, [engine, expiredUserId])

  useEffect(() => {
    return sync.subscribeRename((renamed) => {
      if (renamed.id === documentIdOf(engine.getState().phase)) {
        engine.dispatch({ type: 'renamed', title: renamed.title })
      }
    })
  }, [engine, sync])

  return {
    title: draft.title,
    content: draft.content,
    status: saveStatusOf(phase),
    changeTitle: engine.changeTitle,
    changeContent: engine.changeContent,
    commitTitle: engine.commitTitle,
    flush: engine.flush,
    getContext: engine.getContext,
    appendContent: engine.appendContent,
  }
}
