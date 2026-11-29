import { Bubble, BubbleContent } from '@plano/ui/components/bubble'
import { Button } from '@plano/ui/components/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
} from '@plano/ui/components/input-group'
import {
  ChatProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  messageText,
} from '@plano/ui/lib/chat'
import { ArrowUp, ChevronsRight, Loader2, Square, SquarePen } from 'lucide-react'
import type { ComponentProps } from 'react'
import { MAX_MESSAGE_LENGTH, isUnauthorized } from '../client'
import type { ChatSession } from '../hooks/use-chat-session'
import type { ChatActivity } from '../types'

const activityLabels: Record<Exclude<ChatActivity, null>, string> = {
  thinking: 'Thinking…',
  searching: 'Searching web…',
  tools: 'Working…',
}

const suggestions = ['Summarize what an RTRW regulates', 'Explain KDB and KLB in an RDTR']

const markdownClassName =
  'min-w-0 text-sm leading-relaxed break-words text-[#1E3145] [&_a]:font-medium [&_a]:text-[#1B3B5C] [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[#CBD6E2] [&_blockquote]:pl-3 [&_blockquote]:text-[#465A70] [&_code]:rounded [&_code]:bg-[#EFF4F8] [&_code]:px-1 [&_code]:text-[13px] [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h1]:text-base [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:mb-1.5 [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:font-semibold [&_li]:my-0.5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-[#EFF4F8] [&_pre]:p-2 [&_strong]:font-semibold [&_strong]:text-[#0F1E2E] [&_table]:my-2 [&_table]:block [&_table]:overflow-x-auto [&_table]:text-xs [&_td]:border [&_td]:border-[#D6E0EA] [&_td]:px-1.5 [&_td]:py-1 [&_th]:border [&_th]:border-[#D6E0EA] [&_th]:bg-[#F8FAFC] [&_th]:px-1.5 [&_th]:py-1 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0'

function ExternalLink(props: ComponentProps<'a'>) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />
}

function errorMessage(error: unknown) {
  if (isUnauthorized(error)) {
    return 'Your session expired. Sign in again.'
  }

  if (error instanceof Error && error.message === 'Couldn’t get a response. Try again.') {
    return error.message
  }

  return 'Couldn’t reach Plano. Check your connection and try again.'
}

function ChatMessage({ streaming }: { streaming: boolean }) {
  return (
    <MessagePrimitive.Root className="flex flex-col">
      {(message) => {
        if (message.role === 'user') {
          return (
            <Bubble variant="default" align="end" className="max-w-[85%]">
              <BubbleContent className="bg-[#1B3B5C]! text-sm whitespace-pre-wrap break-words text-white">
                {messageText(message)}
              </BubbleContent>
            </Bubble>
          )
        }

        return (
          <MessagePrimitive.Markdown
            className={markdownClassName}
            components={{ a: ExternalLink }}
            stream={{ isStreaming: streaming, resetKey: message.id }}
          />
        )
      }}
    </MessagePrimitive.Root>
  )
}

export function ChatPanel({
  session,
  onCollapse,
}: {
  session: ChatSession
  onCollapse: () => void
}) {
  const { chat, draft, setDraft, stop, newChat, retry, activity } = session
  const busy = chat.status === 'submitted' || chat.status === 'streaming'
  const lastId = chat.messages.at(-1)?.id
  const tooLong = draft.length > MAX_MESSAGE_LENGTH
  const nearLimit = draft.length > MAX_MESSAGE_LENGTH - 400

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

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={newChat}
          disabled={chat.messages.length === 0 && !busy}
          aria-label="New chat"
          title="New chat"
          className="text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
        >
          <SquarePen className="size-4" />
        </Button>
      </div>

      <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
        <ThreadPrimitive.Viewport className="min-h-0 flex-1 overflow-y-auto bg-[#F8FAFC] p-4">
          <ThreadPrimitive.Empty className="flex flex-col gap-3">
            <div className="rounded-lg border border-[#D6E0EA] bg-white p-3 text-sm text-[#465A70] shadow-2xs">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[#1B3B5C]">
                Research Assistant
              </p>
              Ask about Indonesian planning documents, zoning terms, or regulations for your Case.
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
            {(message) => <ChatMessage streaming={busy && message.id === lastId} />}
          </ThreadPrimitive.Messages>

          {activity && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 flex items-center gap-2 text-xs text-[#5E7287]"
            >
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
              {activityLabels[activity]}
            </div>
          )}

          {chat.status === 'error' && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-2 rounded-md border border-[#F1C9C4] bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]"
            >
              <span>{errorMessage(chat.error)}</span>
              {!isUnauthorized(chat.error) && (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => retry()}
                  className="shrink-0 border-[#F1C9C4] bg-white text-[#B42318] hover:bg-[#FEE4E2] hover:text-[#912018]"
                >
                  Retry
                </Button>
              )}
            </div>
          )}
        </ThreadPrimitive.Viewport>

        <div className="shrink-0 border-t border-[#E6EDF4] bg-white p-3">
          <ComposerPrimitive.Root
            input={draft}
            onInputChange={setDraft}
            submitMessage={async ({ input, clear }) => {
              if (input.length > MAX_MESSAGE_LENGTH) {
                return
              }

              clear()
              await chat.sendMessage({ text: input.trim() })
            }}
          >
            <InputGroup className="border-[#CBD6E2] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
              <ComposerPrimitive.TextareaInput
                data-slot="input-group-control"
                minRows={2}
                maxRows={8}
                disabled={false}
                readOnly={busy}
                aria-invalid={tooLong}
                placeholder="Ask about regulations or your Case…"
                className="w-full flex-1 resize-none bg-transparent px-3 py-2.5 text-sm text-[#0F1E2E] outline-none placeholder:text-[#8A9BAE]"
              />
              <InputGroupAddon align="block-end" className="justify-between px-2.5 pb-2 pt-0">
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
                      disabled={draft.trim().length === 0 || tooLong}
                      aria-label="Send message"
                      className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
                    >
                      <ArrowUp className="size-4" />
                    </InputGroupButton>
                  </ComposerPrimitive.Submit>
                )}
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
    </ChatProvider>
  )
}
