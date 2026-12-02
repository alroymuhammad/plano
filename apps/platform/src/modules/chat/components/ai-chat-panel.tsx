import { useEffect } from 'react'
import { useChatSession } from '../hooks/use-chat-session'
import { useChatThreads } from '../hooks/use-chat-threads'
import type { ActiveDocumentBridge, MentionableDocument } from '../types'
import { ChatPanel } from './chat-panel'

/**
 * Loaded lazily by the workspace layout so the anvia client and chat UI stay out of
 * the layout chunk. `mentionRequest` is a library document to add to the chat.
 */
export function AiChatPanel({
  activeDocument,
  libraryDocuments,
  mentionRequest,
  view,
  onViewChange,
  onCollapse,
}: {
  activeDocument: ActiveDocumentBridge | null
  libraryDocuments: MentionableDocument[] | null
  mentionRequest: { id: string } | null
  view: 'thread' | 'history'
  onViewChange: (view: 'thread' | 'history') => void
  onCollapse: () => void
}) {
  const threads = useChatThreads()
  const session = useChatSession({
    onThreadSaved: threads.upsert,
    activeDocument,
    libraryDocuments,
  })
  const { add } = session.mentions

  useEffect(() => {
    if (mentionRequest) {
      add(mentionRequest.id)
    }
  }, [mentionRequest, add])

  return (
    <ChatPanel
      session={session}
      threads={threads}
      view={view}
      onViewChange={onViewChange}
      onCollapse={onCollapse}
    />
  )
}
