import { useEffect, useId, useState, type KeyboardEvent, type RefObject } from 'react'
import type { MentionableDocument } from '../types'

type MentionTrigger = { start: number; end: number; query: string }

const MAX_MENTION_QUERY_LENGTH = 60

function findMentionTrigger(text: string, caret: number): MentionTrigger | null {
  const match = /(^|\s)@([^@\n]*)$/.exec(text.slice(0, caret))

  if (!match || match[2].length > MAX_MENTION_QUERY_LENGTH) {
    return null
  }

  return { start: caret - match[2].length - 1, end: caret, query: match[2] }
}

function filterMentionOptions(
  documents: MentionableDocument[],
  mentionedIds: string[],
  query: string,
) {
  const needle = query.trim().toLowerCase()

  return documents.filter(
    (document) =>
      !mentionedIds.includes(document.id) && document.title.toLowerCase().includes(needle),
  )
}

export function optionId(documentId: string) {
  return `library-mention-${documentId}`
}

export function useLibraryMentions({
  libraryDocuments,
  mentionedDocuments,
  draft,
  setDraft,
  onMention,
  textareaRef,
  composerBoxRef,
}: {
  libraryDocuments: MentionableDocument[]
  mentionedDocuments: MentionableDocument[]
  draft: string
  setDraft: (value: string) => void
  onMention: (id: string) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  composerBoxRef: RefObject<HTMLDivElement | null>
}) {
  const listboxId = useId()
  const [trigger, setTrigger] = useState<MentionTrigger | null>(null)
  const [dismissedStart, setDismissedStart] = useState<number | null>(null)
  const [activeMentionId, setActiveMentionId] = useState<string | null>(null)
  const mentionedIds = mentionedDocuments.map((document) => document.id)
  const options = trigger ? filterMentionOptions(libraryDocuments, mentionedIds, trigger.query) : []
  const activeTrigger =
    trigger && !(trigger.query.endsWith(' ') && options.length === 0) ? trigger : null
  const selectableOptions = options.filter((document) => document.ingestStatus === 'ready')
  const activeOption =
    selectableOptions.find((document) => document.id === activeMentionId) ?? selectableOptions[0]
  const activeOptionId = activeOption?.id ?? null

  useEffect(() => {
    if (activeOptionId) {
      document.getElementById(optionId(activeOptionId))?.scrollIntoView({ block: 'nearest' })
    }
  }, [activeOptionId])

  useEffect(() => {
    if (!activeTrigger) {
      return
    }

    function handlePointerDown(event: PointerEvent) {
      if (composerBoxRef.current?.contains(event.target as Node)) {
        return
      }

      setDismissedStart(activeTrigger?.start ?? null)
      setTrigger(null)
    }

    document.addEventListener('pointerdown', handlePointerDown)

    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [activeTrigger, composerBoxRef])

  function syncTrigger(element: HTMLTextAreaElement) {
    const next = findMentionTrigger(element.value, element.selectionStart)

    if (!next) {
      setTrigger(null)
      setDismissedStart(null)

      return
    }

    setTrigger(next.start === dismissedStart ? null : next)
  }

  function selectMention(mention: { id: string }) {
    const element = textareaRef.current

    if (!trigger) {
      return
    }

    onMention(mention.id)
    setDraft(draft.slice(0, trigger.start) + draft.slice(trigger.end))
    setTrigger(null)

    requestAnimationFrame(() => {
      element?.focus()
      element?.setSelectionRange(trigger.start, trigger.start)
    })
  }

  function clearTrigger() {
    setTrigger(null)
    setDismissedStart(null)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!activeTrigger || event.nativeEvent.isComposing) {
      return
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      setDismissedStart(activeTrigger.start)
      setTrigger(null)

      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()

      if (selectableOptions.length === 0) {
        return
      }

      const step = event.key === 'ArrowDown' ? 1 : -1
      const index = selectableOptions.findIndex((document) => document.id === activeOptionId)
      const next = (index + step + selectableOptions.length) % selectableOptions.length

      setActiveMentionId(selectableOptions[next].id)

      return
    }

    if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
      event.preventDefault()

      if (activeOption) {
        selectMention(activeOption)
      }
    }
  }

  return {
    listboxId,
    activeTrigger,
    options,
    activeOptionId,
    setActiveMentionId,
    syncTrigger,
    selectMention,
    clearTrigger,
    handleKeyDown,
  }
}
