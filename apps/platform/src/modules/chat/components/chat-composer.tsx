import { ComposerPrimitive } from '@plano/ui/chat'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
} from '@plano/ui/components/input-group'
import { Toggle } from '@plano/ui/components/toggle'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@plano/ui/components/tooltip'
import { ArrowUp, FileText, Globe, Library, Plus, Square, X } from 'lucide-react'
import { useRef } from 'react'
import { MAX_MESSAGE_LENGTH } from '../client'
import type { ChatSession } from '../hooks/use-chat-session'
import { optionId, useLibraryMentions } from '../hooks/use-library-mentions'
import { LibraryMentionMenu } from './library-mention-menu'

export const CHAT_PROSE_TEXT_CLASS =
  'text-sm @min-[400px]/chat:text-[15px] @min-[480px]/chat:text-base'

export function ChatComposer({ session, busy }: { session: ChatSession; busy: boolean }) {
  const {
    draft,
    setDraft,
    send,
    stop,
    thread,
    turn,
    mentions,
    tools,
    document: documentSlice,
  } = session
  const activeDocument = documentSlice.active
  const documentTitle = activeDocument ? activeDocument.title.trim() || 'Untitled' : ''
  const tooLong = draft.length > MAX_MESSAGE_LENGTH
  const nearLimit = draft.length > MAX_MESSAGE_LENGTH - 400
  const hasMentions = mentions.mentioned.length > 0

  let libraryUnavailableReason = 'Upload a PDF to your Library to search your Library Documents'

  if (mentions.documents.some((document) => document.ingestStatus === 'ingesting')) {
    libraryUnavailableReason = 'Wait for your Library Documents to finish ingesting'
  } else if (mentions.documents.some((document) => document.ingestStatus === 'failed')) {
    libraryUnavailableReason = 'Retry or upload a Library Document to search your Library'
  }

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const composerBoxRef = useRef<HTMLDivElement>(null)
  const mentionMenu = useLibraryMentions({
    libraryDocuments: mentions.documents,
    mentionedDocuments: mentions.mentioned,
    draft,
    setDraft,
    onMention: mentions.add,
    textareaRef,
    composerBoxRef,
  })

  return (
    <div className="shrink-0 border-t border-[#E6EDF4] bg-white p-3">
      <ComposerPrimitive.Root
        input={draft}
        onInputChange={setDraft}
        submitMessage={async ({ input, clear }) => {
          if (thread.loading || !turn.canSend || input.length > MAX_MESSAGE_LENGTH) {
            return
          }

          mentionMenu.clearTrigger()
          clear()
          await send(input)
        }}
      >
        <div ref={composerBoxRef} className="relative">
          {mentionMenu.activeTrigger && (
            <LibraryMentionMenu
              listboxId={mentionMenu.listboxId}
              options={mentionMenu.options}
              totalDocuments={mentions.documents.length}
              activeId={mentionMenu.activeOptionId}
              onActivate={mentionMenu.setActiveMentionId}
              onSelect={mentionMenu.selectMention}
            />
          )}
          <InputGroup className="border-[#CBD6E2] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
            {(activeDocument || hasMentions) && (
              <InputGroupAddon align="block-start" className="flex-wrap gap-1 px-2.5 pb-0 pt-2">
                {mentions.mentioned.map((mention) => (
                  <span
                    key={mention.id}
                    title={mention.title}
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#B8CBE0] bg-[#E8F0F8] py-0.5 pl-2 pr-1 text-xs font-medium text-[#1B3B5C]"
                  >
                    <Library className="size-3 shrink-0" />
                    <span className="truncate">{mention.title}</span>
                    <InputGroupButton
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => mentions.remove(mention.id)}
                      aria-label={`Remove ${mention.title} from chat`}
                      title={`Remove ${mention.title}`}
                      className="size-4 shrink-0 rounded-sm text-[#465A70] hover:bg-[#D2E1F0] hover:text-[#0F1E2E]"
                    >
                      <X className="size-3" />
                    </InputGroupButton>
                  </span>
                ))}
                {activeDocument && documentSlice.attached && (
                  <span
                    title={documentTitle}
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#B8CBE0] bg-[#E8F0F8] py-0.5 pl-2 pr-1 text-xs font-medium text-[#1B3B5C]"
                  >
                    <FileText className="size-3 shrink-0" />
                    <span className="truncate">Current document</span>
                    <InputGroupButton
                      variant="ghost"
                      size="icon-xs"
                      onClick={documentSlice.dismiss}
                      aria-label="Remove current document context"
                      title="Remove current document context"
                      className="size-4 shrink-0 rounded-sm text-[#465A70] hover:bg-[#D2E1F0] hover:text-[#0F1E2E]"
                    >
                      <X className="size-3" />
                    </InputGroupButton>
                  </span>
                )}
                {activeDocument && !documentSlice.attached && (
                  <InputGroupButton
                    variant="ghost"
                    size="xs"
                    onClick={documentSlice.restore}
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
              ref={textareaRef}
              role="combobox"
              aria-expanded={mentionMenu.activeTrigger !== null}
              aria-autocomplete="list"
              aria-controls={mentionMenu.activeTrigger ? mentionMenu.listboxId : undefined}
              aria-activedescendant={
                mentionMenu.activeTrigger && mentionMenu.activeOptionId
                  ? optionId(mentionMenu.activeOptionId)
                  : undefined
              }
              aria-haspopup="listbox"
              onChange={(event) => mentionMenu.syncTrigger(event.currentTarget)}
              onClick={(event) => mentionMenu.syncTrigger(event.currentTarget)}
              onKeyDown={mentionMenu.handleKeyDown}
              onKeyUp={(event) => {
                if (!['ArrowUp', 'ArrowDown', 'Enter', 'Escape', 'Tab'].includes(event.key)) {
                  mentionMenu.syncTrigger(event.currentTarget)
                }
              }}
              data-slot="input-group-control"
              minRows={2}
              maxRows={8}
              disabled={false}
              readOnly={busy || thread.loading}
              aria-invalid={tooLong}
              placeholder="Ask about regulations or your Case…"
              className={`w-full flex-1 resize-none bg-transparent px-3 py-2.5 ${CHAT_PROSE_TEXT_CLASS} text-[#0F1E2E] outline-none placeholder:text-[#8A9BAE]`}
            />
            <InputGroupAddon align="block-end" className="justify-between px-2.5 pb-2 pt-0">
              <div className="flex items-center gap-1">
                <Toggle
                  size="sm"
                  pressed={tools.webSearch}
                  onPressedChange={tools.setWebSearch}
                  aria-label="Toggle web search"
                  className="h-7 gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#1E3145] data-[state=on]:border-[#B8CBE0] data-[state=on]:bg-[#E8F0F8] data-[state=on]:text-[#1B3B5C]"
                >
                  <Globe className="size-3.5" />
                  Web
                </Toggle>
                {tools.hasReadyLibraryDocuments ? (
                  <Toggle
                    size="sm"
                    pressed={tools.librarySearch || hasMentions}
                    disabled={hasMentions}
                    onPressedChange={tools.setLibrarySearch}
                    aria-label="Toggle Library search"
                    className="h-7 gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#1E3145] data-[state=on]:border-[#B8CBE0] data-[state=on]:bg-[#E8F0F8] data-[state=on]:text-[#1B3B5C]"
                  >
                    <Library className="size-3.5" />
                    Library
                  </Toggle>
                ) : (
                  <TooltipProvider delayDuration={250}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span
                          tabIndex={0}
                          aria-label={libraryUnavailableReason}
                          className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#1B3B5C]/25"
                        >
                          <Toggle
                            size="sm"
                            pressed={false}
                            disabled
                            aria-hidden="true"
                            className="pointer-events-none h-7 gap-1.5 rounded-md border border-transparent px-2 text-xs font-medium text-[#8A9BAE]"
                          >
                            <Library className="size-3.5" />
                            Library
                          </Toggle>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="top">{libraryUnavailableReason}</TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                )}
              </div>
              <div className="flex items-center gap-2">
                <InputGroupText
                  className={`text-xs tabular-nums ${tooLong ? 'text-[#B42318]' : 'text-[#8A9BAE]'}`}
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
                      disabled={
                        thread.loading || !turn.canSend || draft.trim().length === 0 || tooLong
                      }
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
        </div>
      </ComposerPrimitive.Root>
      {tooLong && (
        <p className="mt-1.5 text-xs text-[#B42318]">
          Keep your message under {MAX_MESSAGE_LENGTH.toLocaleString()} characters.
        </p>
      )}
    </div>
  )
}
