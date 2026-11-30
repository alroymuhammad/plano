import { Bubble, BubbleContent } from '@plano/ui/components/bubble'
import { Button } from '@plano/ui/components/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@plano/ui/components/collapsible'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
} from '@plano/ui/components/input-group'
import { Skeleton } from '@plano/ui/components/skeleton'
import { Toggle } from '@plano/ui/components/toggle'
import {
  ChatProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  messageText,
  type UIMessage,
} from '@plano/ui/chat'
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronsRight,
  Copy,
  ExternalLink as ExternalLinkIcon,
  FileText,
  Globe,
  History,
  Plus,
  Square,
  SquarePen,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { MAX_MESSAGE_LENGTH, isChatTurnError, sourcesFromMessage } from '../client'
import type { ChatSession } from '../hooks/use-chat-session'
import type { ChatThreadsController } from '../hooks/use-chat-threads'
import type { ChatActivity, ChatSource } from '../types'
import { ChatAlert } from './chat-alert'
import { ChatHistoryView } from './chat-history-view'

const activityLabels: Record<Exclude<ChatActivity, null>, string> = {
  thinking: 'Generating',
  searching: 'Searching the web',
  tools: 'Working',
}

const suggestions = ['Summarize what an RTRW regulates', 'Explain KDB and KLB in an RDTR']

const markdownClassName =
  'min-w-0 text-sm leading-relaxed break-words text-[#1E3145] [&_a]:font-medium [&_a]:text-[#1B3B5C] [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[#CBD6E2] [&_blockquote]:pl-3 [&_blockquote]:text-[#465A70] [&_code]:rounded [&_code]:bg-[#EFF4F8] [&_code]:px-1 [&_code]:text-[13px] [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-[#EFF4F8] [&_pre]:p-2 [&_strong]:font-semibold [&_strong]:text-[#0F1E2E] [&_table]:my-2 [&_table]:block [&_table]:overflow-x-auto [&_table]:text-xs [&_td]:border [&_td]:border-[#D6E0EA] [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-[#D6E0EA] [&_th]:bg-[#F8FAFC] [&_th]:px-1.5 [&_th]:py-1 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0'

function ExternalLink(props: ComponentProps<'a'>) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />
}

function errorMessage(error: unknown) {
  if (isChatTurnError(error)) {
    return 'Couldn’t get a response. Try again.'
  }

  return 'Couldn’t reach Plano. Check your connection and try again.'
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

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function SourcesCard({ sources }: { sources: ChatSource[] }) {
  return (
    <Collapsible className="mt-2.5 rounded-lg border border-[#D6E0EA] bg-white">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#1E3145] outline-none transition-colors hover:bg-[#F3F7FA] focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25">
        <span className="flex items-center gap-1.5">
          <Globe className="size-3.5 text-[#5E7287]" />
          Sources ({sources.length})
        </span>
        <ChevronDown className="size-3.5 text-[#5E7287] transition-transform duration-150 group-data-[state=open]:rotate-180 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-[#E6EDF4] px-2.5 py-2">
        <ul className="flex flex-col gap-2">
          {sources.map((source) => (
            <li key={source.url} className="min-w-0">
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group/link flex flex-col gap-0.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25"
              >
                <span className="flex items-start justify-between gap-1.5 text-xs font-medium leading-snug text-[#1B3B5C] group-hover/link:underline">
                  <span className="min-w-0 break-words">{source.title}</span>
                  <ExternalLinkIcon className="mt-0.5 size-3 shrink-0 text-[#5E7287]" />
                </span>
                <span className="truncate text-[11px] text-[#6B7E93]">
                  {hostnameOf(source.url)}
                </span>
              </a>
              {source.snippet && (
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#54677B]">
                  {source.snippet}
                </p>
              )}
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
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
        className="h-6 gap-1 px-1.5 text-[11px] font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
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
          className="h-6 gap-1 px-1.5 text-[11px] font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
        >
          {added ? <Check className="size-3 text-[#1B3B5C]" /> : <Plus className="size-3" />}
          <span>{added ? 'Added' : 'Add to document'}</span>
        </Button>
      )}
    </div>
  )
}

function ChatMessage({
  message,
  streaming,
  onAddToDocument,
}: {
  message: UIMessage
  streaming: boolean
  onAddToDocument?: (content: string) => void
}) {
  if (message.role === 'user') {
    return (
      <MessagePrimitive.Root className="flex flex-col">
        <Bubble variant="default" align="end" className="max-w-[85%]">
          <BubbleContent className="bg-[#1B3B5C]! text-sm whitespace-pre-wrap break-words text-white">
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

  return (
    <MessagePrimitive.Root className="flex flex-col">
      <div className="min-w-0">
        <MessagePrimitive.Markdown
          className={markdownClassName}
          components={{ a: ExternalLink }}
          stream={{ isStreaming: streaming, resetKey: message.id }}
        />
        {sources.length > 0 && <SourcesCard sources={sources} />}
        {!streaming && text.trim().length > 0 && (
          <AssistantMessageActions content={text} onAddToDocument={onAddToDocument} />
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
  onCollapse,
}: {
  session: ChatSession
  threads: ChatThreadsController
  onCollapse: () => void
}) {
  const {
    chat,
    threadId,
    draft,
    setDraft,
    webSearch,
    setWebSearch,
    document: activeDocument,
    documentAttached,
    dismissDocumentContext,
    restoreDocumentContext,
    loadingThread,
    loadError,
    stop,
    newChat,
    openThread,
    retryOpenThread,
    retry,
    activity,
  } = session
  const documentTitle = activeDocument ? activeDocument.title.trim() || 'Untitled' : ''
  const [view, setView] = useState<'thread' | 'history'>('thread')
  const busy = chat.status === 'submitted' || chat.status === 'streaming'
  const lastId = chat.messages.at(-1)?.id
  const tooLong = draft.length > MAX_MESSAGE_LENGTH
  const nearLimit = draft.length > MAX_MESSAGE_LENGTH - 400

  function handleToggleHistory() {
    if (view === 'history') {
      setView('thread')
      return
    }

    setView('history')
    void threads.refresh()
  }

  function handleNewChat() {
    newChat()
    setView('thread')
  }

  function handleSelectThread(id: string) {
    setView('thread')
    void openThread(id)
  }

  async function handleDeleteThread(id: string) {
    await threads.remove(id)

    if (id === threadId) {
      newChat()
    }
  }

  return (
    <ChatProvider controller={chat}>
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
          <span className="text-sm font-semibold text-[#0F1E2E]">AI Chat</span>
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
            disabled={view === 'thread' && chat.messages.length === 0 && !threadId && !busy}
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
          activeThreadId={threadId}
          onBack={() => setView('thread')}
          onSelectThread={handleSelectThread}
          onDeleteThread={handleDeleteThread}
        />
      )}

      {view === 'thread' && (
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport className="min-h-0 flex-1 overflow-y-auto bg-[#F8FAFC] p-4">
            {loadingThread && <ThreadSkeletons />}

            {!loadingThread && Boolean(loadError) && (
              <ChatAlert
                error={loadError}
                message="Couldn’t load this chat. Try again."
                onRetry={() => void retryOpenThread()}
              />
            )}

            {!loadingThread && !loadError && (
              <>
                <ThreadPrimitive.Empty className="flex flex-col gap-3">
                  <div className="rounded-lg border border-[#D6E0EA] bg-white p-3 text-sm text-[#465A70] shadow-2xs">
                    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#1B3B5C]">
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
                        onClick={() => chat.sendMessage({ text: prompt })}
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
                      onAddToDocument={activeDocument?.appendContent}
                    />
                  )}
                </ThreadPrimitive.Messages>
              </>
            )}

            {activity && <GeneratingIndicator label={activityLabels[activity]} />}

            {chat.status === 'error' && (
              <ChatAlert
                error={chat.error}
                message={errorMessage(chat.error)}
                onRetry={() => {
                  setDraft('')
                  void retry()
                }}
                className="mt-3"
              />
            )}
          </ThreadPrimitive.Viewport>

          <div className="shrink-0 border-t border-[#E6EDF4] bg-white p-3">
            <ComposerPrimitive.Root
              input={draft}
              onInputChange={setDraft}
              submitMessage={async ({ input, clear }) => {
                if (loadingThread || input.length > MAX_MESSAGE_LENGTH) {
                  return
                }

                clear()
                await chat.sendMessage({ text: input.trim() })
              }}
            >
              <InputGroup className="border-[#CBD6E2] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
                {activeDocument && (
                  <InputGroupAddon align="block-start" className="px-2.5 pb-0 pt-2">
                    {documentAttached && (
                      <span
                        title={documentTitle}
                        className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#B8CBE0] bg-[#E8F0F8] py-0.5 pl-2 pr-1 text-xs font-medium text-[#1B3B5C]"
                      >
                        <FileText className="size-3 shrink-0" />
                        <span className="truncate">Current document</span>
                        <InputGroupButton
                          variant="ghost"
                          size="icon-xs"
                          onClick={dismissDocumentContext}
                          aria-label="Remove current document context"
                          title="Remove current document context"
                          className="size-4 shrink-0 rounded-sm text-[#465A70] hover:bg-[#D2E1F0] hover:text-[#0F1E2E]"
                        >
                          <X className="size-3" />
                        </InputGroupButton>
                      </span>
                    )}
                    {!documentAttached && (
                      <InputGroupButton
                        variant="ghost"
                        size="xs"
                        onClick={restoreDocumentContext}
                        aria-label="Attach current document context"
                        title={`Attach ${documentTitle}`}
                        className="h-6 gap-1 rounded-md border border-dashed border-[#CBD6E2] px-2 text-xs font-normal text-[#5E7287] hover:border-[#B8CBE0] hover:bg-[#EFF4F8] hover:text-[#1B3B5C]"
                      >
                        <Plus className="size-3" />
                        Current document
                      </InputGroupButton>
                    )}
                  </InputGroupAddon>
                )}
                <ComposerPrimitive.TextareaInput
                  data-slot="input-group-control"
                  minRows={2}
                  maxRows={8}
                  disabled={false}
                  readOnly={busy || loadingThread}
                  aria-invalid={tooLong}
                  placeholder="Ask about regulations or your Case…"
                  className="w-full flex-1 resize-none bg-transparent px-3 py-2.5 text-sm text-[#0F1E2E] outline-none placeholder:text-[#8A9BAE]"
                />
                <InputGroupAddon align="block-end" className="justify-between px-2.5 pb-2 pt-0">
                  <Toggle
                    size="sm"
                    pressed={webSearch}
                    onPressedChange={setWebSearch}
                    aria-label="Toggle web search"
                    className="h-7 gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#1E3145] data-[state=on]:border-[#B8CBE0] data-[state=on]:bg-[#E8F0F8] data-[state=on]:text-[#1B3B5C]"
                  >
                    <Globe className="size-3.5" />
                    Web
                  </Toggle>
                  <div className="flex items-center gap-2">
                    <InputGroupText
                      className={`text-[11px] tabular-nums ${tooLong ? 'text-[#B42318]' : 'text-[#8A9BAE]'}`}
                    >
                      {nearLimit &&
                        `${draft.length.toLocaleString()} / ${MAX_MESSAGE_LENGTH.toLocaleString()}`}
                    </InputGroupText>
                    {busy && (
                      <InputGroupButton
                        variant="outline"
                        size="icon-sm"
                        onClick={stop}
                        aria-label="Stop generating"
                        className="border-[#CBD6E2] text-[#1B3B5C] hover:bg-[#EFF4F8]"
                      >
                        <Square className="size-3 fill-current" />
                      </InputGroupButton>
                    )}
                    {!busy && (
                      <ComposerPrimitive.Submit asChild>
                        <InputGroupButton
                          variant="default"
                          size="icon-sm"
                          disabled={loadingThread || draft.trim().length === 0 || tooLong}
                          aria-label="Send message"
                          className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
                        >
                          <ArrowUp className="size-4" />
                        </InputGroupButton>
                      </ComposerPrimitive.Submit>
                    )}
                  </div>
                </InputGroupAddon>
              </InputGroup>
            </ComposerPrimitive.Root>
            {tooLong && (
              <p className="mt-1.5 text-[11px] text-[#B42318]">
                Keep your message under {MAX_MESSAGE_LENGTH.toLocaleString()} characters.
              </p>
            )}
          </div>
        </ThreadPrimitive.Root>
      )}
    </ChatProvider>
  )
}
