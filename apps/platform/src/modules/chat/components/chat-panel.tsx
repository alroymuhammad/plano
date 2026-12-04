import type { LibraryChatSource, WebChatSource } from '@plano/shared'
import { Bubble, BubbleContent } from '@plano/ui/components/bubble'
import { Button } from '@plano/ui/components/button'
import { Skeleton } from '@plano/ui/components/skeleton'
import {
  ChatProvider,
  MessagePrimitive,
  ThreadPrimitive,
  messageText,
  type UIMessage,
} from '@plano/ui/chat'
import { Check, ChevronsRight, Copy, History, Plus, SquarePen } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { isChatTurnError, sourcesFromMessage } from '../client'
import {
  citationChipIndex,
  citationMarkdown,
  citationRevealPrefix,
  citationSegments,
  needsSourcesCard,
  partsOfTurn,
  readableText,
  streamedSources,
  webCitationChipIndex,
} from '../citations'
import type { ChatSession } from '../hooks/use-chat-session'
import type { ChatThreadsController } from '../hooks/use-chat-threads'
import type { TurnFailure } from '../turn'
import type { ChatActivity } from '../types'
import { ChatAlert } from './chat-alert'
import { ChatComposer } from './chat-composer'
import { ChatHistoryView } from './chat-history-view'
import { ChatSourcesCard } from './chat-sources-card'
import { CitationChip, CitationPopoverGroup, WebCitationChip } from './citation-chip'

const activityLabels: Record<Exclude<ChatActivity, null>, string> = {
  thinking: 'Generating',
  searching: 'Searching the web',
  searching_library: 'Searching your Library',
  tools: 'Working',
}

const suggestions = ['Summarize what an RTRW regulates', 'Explain KDB and KLB in an RDTR']

const markdownClassName =
  'min-w-0 text-sm @min-[400px]/chat:text-[15px] @min-[480px]/chat:text-base leading-relaxed break-words text-[#1E3145] [&_a]:font-medium [&_a]:text-[#1B3B5C] [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[#CBD6E2] [&_blockquote]:pl-3 [&_blockquote]:text-[#465A70] [&_code]:rounded [&_code]:bg-[#EFF4F8] [&_code]:px-1 [&_code]:text-[13px] [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-[#EFF4F8] [&_pre]:p-2 [&_strong]:font-semibold [&_strong]:text-[#0F1E2E] [&_table]:my-2 [&_table]:block [&_table]:overflow-x-auto [&_table]:text-xs [&_td]:border [&_td]:border-[#D6E0EA] [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-[#D6E0EA] [&_th]:bg-[#F8FAFC] [&_th]:px-1.5 [&_th]:py-1 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0'

function ExternalLink(props: ComponentProps<'a'>) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />
}

function errorMessage(error: unknown) {
  if (isChatTurnError(error)) {
    return 'Couldn’t get a response. Try again.'
  }

  return 'Couldn’t reach Plano. Check your connection and try again.'
}

function TurnAlert({
  failure,
  onRetry,
  onStartOver,
}: {
  failure: TurnFailure
  onRetry: () => void
  onStartOver: () => void
}) {
  if (failure.kind === 'thread_gone') {
    return (
      <ChatAlert
        error={null}
        message="This chat no longer exists. Start a new chat to send your message."
        actionLabel="New chat"
        onRetry={onStartOver}
        className="mt-3"
      />
    )
  }

  if (failure.kind === 'documents_gone') {
    return (
      <ChatAlert
        error={null}
        message="Some Library Documents you mentioned are no longer available. They were removed from this message."
        onRetry={onRetry}
        className="mt-3"
      />
    )
  }

  return (
    <ChatAlert
      error={failure.error}
      message={errorMessage(failure.error)}
      onRetry={onRetry}
      className="mt-3"
    />
  )
}

const dotDelays = [0, 1, 2, 1, 2, 3, 2, 3, 4]

function GeneratingIndicator({ label }: { label: string }) {
  return (
    <ThreadPrimitive.Loading
      role="status"
      aria-live="polite"
      className="mt-3 flex items-center gap-2 text-xs text-[#5E7287]"
    >
      <span aria-hidden className="grid grid-cols-3 gap-[2px]">
        {dotDelays.map((delay, index) => (
          <span
            key={index}
            style={{ animationDelay: `${delay * 120}ms` }}
            className="size-[3px] animate-dot-pulse rounded-full bg-[#1B3B5C] motion-reduce:animate-none motion-reduce:opacity-60"
          />
        ))}
      </span>
      {label}
    </ThreadPrimitive.Loading>
  )
}

function useTransientFlag() {
  const [on, setOn] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  function flash() {
    setOn(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setOn(false), 1800)
  }

  return [on, flash] as const
}

function AssistantMessageActions({
  content,
  onAddToDocument,
}: {
  content: string
  onAddToDocument?: (content: string) => void
}) {
  const [copied, flashCopied] = useTransientFlag()
  const [added, flashAdded] = useTransientFlag()

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content)
      flashCopied()
    } catch {
      return
    }
  }

  function handleAdd() {
    if (!onAddToDocument) {
      return
    }

    onAddToDocument(content)
    flashAdded()
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => void handleCopy()}
        aria-label={copied ? 'Copied message' : 'Copy message'}
        className="h-6 gap-1 px-1.5 text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
      >
        {copied ? <Check className="size-3 text-[#1B3B5C]" /> : <Copy className="size-3" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </Button>
      {onAddToDocument && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={handleAdd}
          aria-label={added ? 'Added to document' : 'Add to document'}
          className="h-6 gap-1 px-1.5 text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
        >
          {added ? <Check className="size-3 text-[#1B3B5C]" /> : <Plus className="size-3" />}
          <span>{added ? 'Added' : 'Add to document'}</span>
        </Button>
      )}
    </div>
  )
}

const REVEAL_MIN_CHARS = 3

/**
 * Reveals streamed citation Markdown a few characters per frame. The reveal steps over a whole
 * citation link, and the renderer gets no smoothing of its own, so a chip never shows as raw text.
 */
function StreamingCitationMarkdown({
  markdown,
  streaming,
  resetKey,
  components,
}: {
  markdown: string
  streaming: boolean
  resetKey: string
  components: ComponentProps<typeof MessagePrimitive.Markdown>['components']
}) {
  const [shown, setShown] = useState(0)

  useEffect(() => {
    const pending = markdown.length - shown

    if (!streaming || pending <= 0) {
      return
    }

    const step = Math.max(REVEAL_MIN_CHARS, Math.ceil(pending / 8))
    const frame = requestAnimationFrame(() => {
      setShown(citationRevealPrefix(markdown, shown + step).length)
    })

    return () => cancelAnimationFrame(frame)
  }, [markdown, shown, streaming])

  return (
    <MessagePrimitive.Markdown
      className={markdownClassName}
      components={components}
      stream={{ isStreaming: streaming, resetKey, flushImmediately: true }}
    >
      {streaming ? citationRevealPrefix(markdown, shown) : markdown}
    </MessagePrimitive.Markdown>
  )
}

function ChatMessage({
  message,
  streaming,
  turnParts,
  onAddToDocument,
}: {
  message: UIMessage
  streaming: boolean
  turnParts: UIMessage['parts']
  onAddToDocument?: (content: string) => void
}) {
  if (message.role === 'user') {
    return (
      <MessagePrimitive.Root className="flex flex-col">
        <Bubble variant="default" align="end" className="max-w-[85%]">
          <BubbleContent className="bg-[#1B3B5C]! text-sm @min-[400px]/chat:text-[15px] @min-[480px]/chat:text-base whitespace-pre-wrap break-words text-white">
            {messageText(message)}
          </BubbleContent>
        </Bubble>
      </MessagePrimitive.Root>
    )
  }

  const text = messageText(message)
  const sources = sourcesFromMessage(message)

  if (text.length === 0 && sources.length === 0) {
    return null
  }

  const citable = sources.length > 0 ? sources : streamedSources(text, turnParts)
  const segments = citationSegments(text, citable, { streaming })
  const readable = readableText(
    text,
    citable.filter((source): source is LibraryChatSource => source.kind === 'library'),
    citable.filter((source): source is WebChatSource => source.kind === 'web'),
  )
  const chipSources = segments.flatMap((segment) =>
    segment.kind === 'chip' ? [segment.sources] : [],
  )
  const webChipSources = segments.flatMap((segment) =>
    segment.kind === 'web' ? [segment.source] : [],
  )
  const components = {
    a: (props: ComponentProps<'a'>) => {
      const index = citationChipIndex(props.href)
      const chip = index === undefined ? undefined : chipSources[index]

      if (chip) {
        return <CitationChip sources={chip} />
      }

      const webIndex = webCitationChipIndex(props.href)
      const webChip = webIndex === undefined ? undefined : webChipSources[webIndex]

      if (webChip) {
        return <WebCitationChip source={webChip} />
      }

      return <ExternalLink {...props} />
    },
  }

  return (
    <MessagePrimitive.Root className="flex flex-col">
      <div className="min-w-0">
        <CitationPopoverGroup>
          <StreamingCitationMarkdown
            markdown={citationMarkdown(segments)}
            streaming={streaming}
            resetKey={message.id}
            components={components}
          />
        </CitationPopoverGroup>
        {needsSourcesCard(sources) && <ChatSourcesCard sources={sources} />}
        {!streaming && text.trim().length > 0 && (
          <AssistantMessageActions content={readable} onAddToDocument={onAddToDocument} />
        )}
      </div>
    </MessagePrimitive.Root>
  )
}

function ThreadSkeletons() {
  return (
    <div className="flex flex-col gap-4" aria-label="Loading conversation">
      <div className="flex justify-end">
        <Skeleton className="h-9 w-3/4 rounded-xl bg-[#DCE7F2]" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full bg-[#E6EDF4]" />
        <Skeleton className="h-4 w-11/12 bg-[#E6EDF4]" />
        <Skeleton className="h-4 w-2/3 bg-[#E6EDF4]" />
      </div>
      <div className="flex justify-end">
        <Skeleton className="h-9 w-2/3 rounded-xl bg-[#DCE7F2]" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full bg-[#E6EDF4]" />
        <Skeleton className="h-4 w-4/5 bg-[#E6EDF4]" />
      </div>
    </div>
  )
}

export function ChatPanel({
  session,
  threads,
  view,
  onViewChange,
  onCollapse,
}: {
  session: ChatSession
  threads: ChatThreadsController
  view: 'thread' | 'history'
  onViewChange: (view: 'thread' | 'history') => void
  onCollapse: () => void
}) {
  const { chat, send, retry, startOver, turn, activity, thread, document: documentSlice } = session
  const busy = turn.busy
  const lastId = chat.messages.at(-1)?.id

  function handleToggleHistory() {
    if (view === 'history') {
      onViewChange('thread')
      return
    }

    onViewChange('history')
    void threads.refresh()
  }

  function handleNewChat() {
    thread.reset()
    onViewChange('thread')
  }

  function handleSelectThread(id: string) {
    onViewChange('thread')
    void thread.open(id)
  }

  async function handleDeleteThread(id: string) {
    await threads.remove(id)

    if (id === thread.id) {
      thread.reset()
    }
  }

  return (
    <ChatProvider controller={chat}>
      <div className="@container/chat flex min-h-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E6EDF4] px-3">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onCollapse}
              aria-label="Collapse AI Chat panel"
              className="text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
            >
              <ChevronsRight className="size-4" />
            </Button>
            <span className="text-sm font-semibold text-[#0F1E2E] 2xl:text-[15px]">AI Chat</span>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleToggleHistory}
              aria-label="Chat history"
              aria-pressed={view === 'history'}
              title="Chat history"
              className={
                view === 'history'
                  ? 'bg-[#E8F0F8] text-[#1B3B5C] hover:bg-[#DCE7F2] hover:text-[#142D47]'
                  : 'text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]'
              }
            >
              <History className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleNewChat}
              disabled={view === 'thread' && chat.messages.length === 0 && !thread.id && !busy}
              aria-label="New chat"
              title="New chat"
              className="text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
            >
              <SquarePen className="size-4" />
            </Button>
          </div>
        </div>

        {view === 'history' && (
          <ChatHistoryView
            threadsController={threads}
            activeThreadId={thread.id}
            onBack={() => onViewChange('thread')}
            onSelectThread={handleSelectThread}
            onDeleteThread={handleDeleteThread}
          />
        )}

        {view === 'thread' && (
          <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
            <ThreadPrimitive.Viewport className="min-h-0 flex-1 overflow-y-auto bg-[#F8FAFC] p-4">
              {thread.loading && <ThreadSkeletons />}

              {!thread.loading && Boolean(thread.error) && (
                <ChatAlert
                  error={thread.error}
                  message="Couldn’t load this chat. Try again."
                  onRetry={() => void thread.retryOpen()}
                />
              )}

              {!thread.loading && !thread.error && (
                <>
                  <ThreadPrimitive.Empty className="flex flex-col gap-3">
                    <div className="rounded-lg border border-[#D6E0EA] bg-white p-3 text-sm @min-[400px]/chat:text-[15px] @min-[480px]/chat:text-base text-[#465A70] shadow-2xs">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-[#1B3B5C]">
                        Research Assistant
                      </p>
                      Ask about Indonesian planning documents, zoning terms, or regulations for your
                      Case.
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {suggestions.map((prompt) => (
                        <Button
                          key={prompt}
                          variant="outline"
                          size="sm"
                          onClick={() => void send(prompt)}
                          className="h-auto justify-start border-dashed border-[#CBD6E2] bg-white/80 px-3 py-2 text-left text-xs font-normal whitespace-normal text-[#54677B] shadow-none hover:bg-white hover:text-[#1E3145]"
                        >
                          {prompt}
                        </Button>
                      ))}
                    </div>
                  </ThreadPrimitive.Empty>

                  <ThreadPrimitive.Messages className="flex flex-col gap-4">
                    {(message) => (
                      <ChatMessage
                        message={message}
                        streaming={busy && message.id === lastId}
                        turnParts={partsOfTurn(chat.messages, message.id)}
                        onAddToDocument={documentSlice.active?.appendContent}
                      />
                    )}
                  </ThreadPrimitive.Messages>
                </>
              )}

              {activity && <GeneratingIndicator label={activityLabels[activity]} />}

              {turn.failure && (
                <TurnAlert
                  failure={turn.failure}
                  onRetry={() => void retry()}
                  onStartOver={startOver}
                />
              )}
            </ThreadPrimitive.Viewport>

            <ChatComposer session={session} busy={busy} />
          </ThreadPrimitive.Root>
        )}
      </div>
    </ChatProvider>
  )
}
