import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@plano/ui/components/alert-dialog'
import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Input } from '@plano/ui/components/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@plano/ui/components/input-group'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Skeleton } from '@plano/ui/components/skeleton'
import { ChevronLeft, MoreHorizontal, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SESSION_EXPIRED_MESSAGE, isUnauthorizedError } from '../../../lib/api'
import { MAX_THREAD_TITLE_LENGTH } from '../client'
import type { ChatThreadsController } from '../hooks/use-chat-threads'
import type { ChatThread } from '../types'
import { ChatAlert } from './chat-alert'

const relativeTime = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

function formatUpdatedAt(iso: string): string {
  const updated = new Date(iso)
  const minutes = Math.round((Date.now() - updated.getTime()) / 60_000)

  if (minutes < 1) {
    return 'Just now'
  }

  if (minutes < 60) {
    return relativeTime.format(-minutes, 'minute')
  }

  const hours = Math.round(minutes / 60)

  if (hours < 24) {
    return relativeTime.format(-hours, 'hour')
  }

  const days = Math.round(hours / 24)

  if (days < 7) {
    return relativeTime.format(-days, 'day')
  }

  const sameYear = updated.getFullYear() === new Date().getFullYear()

  if (sameYear) {
    return updated.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  return updated.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function DeleteThreadDialog({
  thread,
  onDelete,
  onClose,
  onCloseFocus,
}: {
  thread: ChatThread
  onDelete: (id: string) => Promise<void>
  onClose: () => void
  onCloseFocus: (deleted: boolean) => void
}) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const deletedRef = useRef(false)

  async function handleDelete(event: React.MouseEvent) {
    event.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setFailed(false)

    try {
      await onDelete(thread.id)
      deletedRef.current = true
      onClose()
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) {
          onClose()
        }
      }}
    >
      <AlertDialogContent
        className="border-[#D6E0EA] bg-white"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          onCloseFocus(deletedRef.current)
        }}
      >
        <AlertDialogHeader className="min-w-0">
          <AlertDialogTitle className="text-[#0F1E2E]">Delete this chat?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere text-[#5E7287]">
            “{thread.title}” and its conversation memory will be permanently deleted. This can’t be
            undone.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {failed && <p className="text-xs text-[#B42318]">Couldn’t delete. Try again.</p>}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending} className="border-[#CBD6E2] text-[#1E3145]">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={pending} onClick={handleDelete}>
            {pending ? 'Deleting…' : 'Delete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function InlineRenameRow({
  thread,
  onCommit,
  onCancel,
}: {
  thread: ChatThread
  onCommit: (title: string) => Promise<void>
  onCancel: (restoreFocus: boolean) => void
}) {
  const [value, setValue] = useState(thread.title)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cancelledRef = useRef(false)
  const failedTitleRef = useRef<string | null>(null)

  async function commit(fromKeyboard: boolean) {
    if (pending || cancelledRef.current) {
      return
    }

    const trimmed = value.trim()

    if (!trimmed || trimmed === thread.title) {
      onCancel(fromKeyboard)
      return
    }

    if (!fromKeyboard && failedTitleRef.current === trimmed) {
      return
    }

    setPending(true)
    setError(null)

    try {
      await onCommit(trimmed)
      onCancel(fromKeyboard)
    } catch (caught) {
      failedTitleRef.current = trimmed
      setError(
        isUnauthorizedError(caught) ? SESSION_EXPIRED_MESSAGE : 'Couldn’t rename. Try again.',
      )
      setPending(false)
      inputRef.current?.focus()
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void commit(true)
      }}
      className="flex flex-col gap-1 rounded-md bg-[#EFF4F8] p-1.5"
    >
      <Input
        ref={inputRef}
        value={value}
        onChange={(event) => {
          failedTitleRef.current = null
          setValue(event.target.value)

          if (error) {
            setError(null)
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()

            if (pending) {
              return
            }

            cancelledRef.current = true
            onCancel(true)
          }
        }}
        onBlur={() => {
          void commit(false)
        }}
        readOnly={pending}
        aria-busy={pending}
        autoFocus
        maxLength={MAX_THREAD_TITLE_LENGTH}
        aria-label="Rename chat thread"
        className="h-8 border-[#CBD6E2] bg-white px-2 text-sm text-[#0F1E2E] focus-visible:border-[#1B3B5C] focus-visible:ring-[#1B3B5C]/15"
      />
      {error && <p className="px-1 text-[11px] text-[#B42318]">{error}</p>}
    </form>
  )
}

function HistoryRow({
  thread,
  active,
  editing,
  onSelect,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onRequestDelete,
}: {
  thread: ChatThread
  active: boolean
  editing: boolean
  onSelect: () => void
  onStartRename: () => void
  onCommitRename: (title: string) => Promise<void>
  onCancelRename: (restoreFocus: boolean) => void
  onRequestDelete: () => void
}) {
  const skipMenuAutoFocusRef = useRef(false)

  if (editing) {
    return <InlineRenameRow thread={thread} onCommit={onCommitRename} onCancel={onCancelRename} />
  }

  return (
    <div className="group relative min-w-0">
      <Button
        variant="ghost"
        onClick={onSelect}
        className={`h-auto w-full flex-col items-start gap-0.5 py-2 pr-9 pl-2.5 text-left ${
          active
            ? 'bg-[#DCE7F2] text-[#0F1E2E] hover:bg-[#D3E0EE]'
            : 'text-[#465A70] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]'
        }`}
      >
        <span className="w-full truncate text-sm font-medium">{thread.title}</span>
        <span className="text-[11px] font-normal text-[#5E7287]">
          {formatUpdatedAt(thread.updatedAt)}
        </span>
      </Button>

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={`Actions for ${thread.title}`}
            data-thread-actions={thread.id}
            className={`absolute top-1/2 right-1.5 -translate-y-1/2 text-[#5E7287] group-hover:opacity-100 hover:bg-[#D6E3F0] hover:text-[#0F1E2E] focus-visible:opacity-100 data-[state=open]:bg-[#D6E3F0] data-[state=open]:opacity-100 ${
              active ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-36 border-[#D6E0EA] bg-white"
          onCloseAutoFocus={(event) => {
            if (skipMenuAutoFocusRef.current) {
              skipMenuAutoFocusRef.current = false
              event.preventDefault()
            }
          }}
        >
          <DropdownMenuItem
            onSelect={() => {
              skipMenuAutoFocusRef.current = true
              onStartRename()
            }}
            className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
          >
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              skipMenuAutoFocusRef.current = true
              onRequestDelete()
            }}
            className="cursor-pointer"
          >
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function HistorySkeletons() {
  return (
    <div className="flex flex-col gap-1.5 py-1" aria-label="Loading chat history">
      {[0, 1, 2, 3, 4].map((index) => (
        <div key={index} className="flex flex-col gap-1.5 rounded-md px-2.5 py-2">
          <Skeleton className="h-4 w-4/5 bg-[#E6EDF4]" />
          <Skeleton className="h-3 w-1/3 bg-[#EFF4F8]" />
        </div>
      ))}
    </div>
  )
}

export function ChatHistoryView({
  threadsController,
  activeThreadId,
  onBack,
  onSelectThread,
  onDeleteThread,
}: {
  threadsController: ChatThreadsController
  activeThreadId: string | undefined
  onBack: () => void
  onSelectThread: (id: string) => void
  onDeleteThread: (id: string) => Promise<void>
}) {
  const { threads, loading, error, refresh, rename } = threadsController
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<ChatThread | null>(null)
  const backButtonRef = useRef<HTMLButtonElement>(null)
  const focusThreadActionsIdRef = useRef<string | null>(null)
  const needle = query.trim().toLowerCase()
  const matches = (threads ?? []).filter((thread) => thread.title.toLowerCase().includes(needle))

  useEffect(() => {
    if (editingId !== null || !focusThreadActionsIdRef.current) {
      return
    }

    const targetId = focusThreadActionsIdRef.current
    focusThreadActionsIdRef.current = null

    document.querySelector<HTMLElement>(`[data-thread-actions="${CSS.escape(targetId)}"]`)?.focus()
  }, [editingId])

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#F8FAFC]">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3">
        <Button
          ref={backButtonRef}
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3]"
        >
          <ChevronLeft className="size-4 text-[#5E7287]" />
          Chat History
        </Button>
      </div>

      <div className="shrink-0 px-3 py-2">
        <InputGroup className="h-8 border-[#D6E0EA] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
          <InputGroupAddon>
            <Search className="size-3.5 text-[#8A9BAE]" />
          </InputGroupAddon>
          <InputGroupInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats…"
            aria-label="Search chats"
            className="text-sm text-[#0F1E2E] placeholder:text-[#8A9BAE]"
          />
        </InputGroup>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex w-80 flex-col gap-0.5 px-3 pb-3">
          {loading && !threads && <HistorySkeletons />}

          {!loading && Boolean(error) && (
            <ChatAlert
              error={error}
              message={
                threads ? 'Couldn’t refresh your chat history.' : 'Couldn’t load your chat history.'
              }
              onRetry={() => void refresh()}
              className="mt-1 mb-1"
            />
          )}

          {threads && threads.length === 0 && (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287]">No saved chats yet</p>
          )}

          {threads && threads.length > 0 && matches.length === 0 && (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287]">No matching chats</p>
          )}

          {threads &&
            matches.map((thread) => (
              <HistoryRow
                key={thread.id}
                thread={thread}
                active={thread.id === activeThreadId}
                editing={editingId === thread.id}
                onSelect={() => onSelectThread(thread.id)}
                onStartRename={() => setEditingId(thread.id)}
                onCommitRename={async (title) => {
                  await rename(thread.id, title)
                }}
                onCancelRename={(restoreFocus) => {
                  if (restoreFocus) {
                    focusThreadActionsIdRef.current = thread.id
                  }

                  setEditingId(null)
                }}
                onRequestDelete={() => setDeleting(thread)}
              />
            ))}
        </div>
      </ScrollArea>

      {deleting && (
        <DeleteThreadDialog
          thread={deleting}
          onDelete={onDeleteThread}
          onClose={() => setDeleting(null)}
          onCloseFocus={(deleted) => {
            if (deleted) {
              backButtonRef.current?.focus()
              return
            }

            document
              .querySelector<HTMLElement>(`[data-thread-actions="${CSS.escape(deleting.id)}"]`)
              ?.focus()
          }}
        />
      )}
    </div>
  )
}
