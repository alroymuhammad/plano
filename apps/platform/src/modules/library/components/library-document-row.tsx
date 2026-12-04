import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Input } from '@plano/ui/components/input'
import { Spinner } from '@plano/ui/components/spinner'
import { Check, FileText, MessageSquarePlus, MoreHorizontal, RotateCw, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_LIBRARY_TITLE_LENGTH } from '../client'
import type { IngestStatus, LibraryDocument } from '../types'

const statusStyles: Record<IngestStatus, { label: string; className: string }> = {
  ingesting: { label: 'Ingesting…', className: 'bg-[#E6EEF7] text-[#1B3B5C]' },
  ready: { label: 'Ready', className: 'bg-[#E3F4EA] text-[#1F6B3F]' },
  failed: { label: 'Failed', className: 'bg-[#FDECEA] text-[#B42318]' },
  delete_failed: { label: 'Delete failed', className: 'bg-[#FDECEA] text-[#B42318]' },
}

function StatusBadge({ status }: { status: IngestStatus }) {
  const style = statusStyles[status]

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${style.className}`}
    >
      {status === 'ingesting' && <Spinner className="size-2.5" />}
      {style.label}
    </span>
  )
}

function validateTitle(value: string) {
  const trimmed = value.trim()

  if (!trimmed) {
    return 'Title can’t be empty'
  }

  if (trimmed.length > MAX_LIBRARY_TITLE_LENGTH) {
    return `Title must be ${MAX_LIBRARY_TITLE_LENGTH} characters or fewer`
  }

  return null
}

export function LibraryDocumentRow({
  document,
  onRename,
  onRetry,
  onFinishDelete,
  onRequestDelete,
  onAddToChat,
}: {
  document: LibraryDocument
  onRename: (id: string, title: string) => Promise<void>
  onRetry: (id: string) => Promise<void>
  onFinishDelete: (id: string) => Promise<void>
  onRequestDelete: (document: LibraryDocument) => void
  onAddToChat: (id: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(document.title)
  const [saving, setSaving] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [retryError, setRetryError] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const validationError = editing ? validateTitle(draft) : null
  const retryable = document.ingestStatus === 'failed' || document.ingestStatus === 'delete_failed'
  const retryLabel = document.ingestStatus === 'delete_failed' ? 'Retry delete' : 'Retry'

  function startRename() {
    setDraft(document.title)
    setRenameError(null)
    setEditing(true)
  }

  function cancelRename() {
    setEditing(false)
    setRenameError(null)
    requestAnimationFrame(() => triggerRef.current?.focus())
  }

  async function handleRenameSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (saving || validationError) {
      return
    }

    const trimmed = draft.trim()

    if (trimmed === document.title) {
      cancelRename()

      return
    }

    setSaving(true)
    setRenameError(null)

    try {
      await onRename(document.id, trimmed)
      setEditing(false)
      requestAnimationFrame(() => triggerRef.current?.focus())
    } catch (caught) {
      setRenameError(caught instanceof Error ? caught.message : 'Couldn’t rename. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRetry() {
    if (retrying) {
      return
    }

    setRetrying(true)
    setRetryError(null)

    try {
      await (document.ingestStatus === 'delete_failed'
        ? onFinishDelete(document.id)
        : onRetry(document.id))
    } catch (caught) {
      setRetryError(caught instanceof Error ? caught.message : 'Couldn’t retry. Try again.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="group relative flex min-w-0 flex-col gap-1 rounded-md px-2.5 py-2 text-[#465A70] hover:bg-[#E2EBF3]">
      {editing ? (
        <form onSubmit={handleRenameSubmit} className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <Input
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setRenameError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.preventDefault()
                  cancelRename()
                }
              }}
              aria-label="Library Document title"
              aria-invalid={Boolean(validationError || renameError)}
              disabled={saving}
              autoFocus
              className="h-7 min-w-0 flex-1 border-[#D6E0EA] bg-white px-2 text-xs text-[#0F1E2E] focus-visible:border-[#1B3B5C] focus-visible:ring-[#1B3B5C]/15"
            />
            <Button
              type="submit"
              variant="ghost"
              size="icon-xs"
              disabled={saving || Boolean(validationError)}
              aria-label="Save title"
              className="shrink-0 text-[#1B3B5C] hover:bg-[#CFDCEA]"
            >
              {saving ? <Spinner className="size-3" /> : <Check className="size-3.5" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              disabled={saving}
              onClick={cancelRename}
              aria-label="Cancel rename"
              className="shrink-0 text-[#5E7287] hover:bg-[#CFDCEA]"
            >
              <X className="size-3.5" />
            </Button>
          </div>
          {(validationError || renameError) && (
            <p className="text-[11px] leading-snug text-[#B42318]">
              {validationError ?? renameError}
            </p>
          )}
        </form>
      ) : (
        <div className="flex min-w-0 items-start gap-2 pr-6">
          <FileText className="mt-0.5 size-3.5 shrink-0 text-[#8A9BAE]" />
          <span
            className="line-clamp-2 min-w-0 flex-1 text-sm font-medium wrap-anywhere text-[#0F1E2E]"
            title={document.title}
          >
            {document.title}
          </span>
        </div>
      )}

      {!editing && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              ref={triggerRef}
              variant="ghost"
              size="icon-xs"
              aria-label={`Actions for ${document.title}`}
              className="absolute top-1.5 right-1.5 text-[#5E7287] opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:bg-[#CFDCEA] hover:text-[#0F1E2E] focus-visible:opacity-100 data-[state=open]:bg-[#CFDCEA] data-[state=open]:opacity-100"
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36 border-[#D6E0EA] bg-white">
            <DropdownMenuItem
              onSelect={startRename}
              className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
            >
              Rename
            </DropdownMenuItem>
            {retryable && (
              <DropdownMenuItem
                disabled={retrying}
                onSelect={() => void handleRetry()}
                className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
              >
                {retryLabel}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => onRequestDelete(document)}
              className="cursor-pointer"
            >
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-5.5">
        <StatusBadge status={document.ingestStatus} />
        {document.ingestStatus === 'ready' && (
          <span className="text-[11px] tabular-nums text-[#5E7287]">
            {document.pageCount.toLocaleString()} {document.pageCount === 1 ? 'page' : 'pages'}
          </span>
        )}
        {document.ingestStatus === 'ready' && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onAddToChat(document.id)}
            aria-label={`Add ${document.title} to chat`}
            className="ml-auto h-5 gap-1 px-1.5 text-[11px] font-medium text-[#1B3B5C] hover:bg-[#CFDCEA]"
          >
            <MessageSquarePlus className="size-2.5" />
            Add to chat
          </Button>
        )}
        {retryable && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={retrying}
            onClick={() => void handleRetry()}
            className="h-5 gap-1 px-1.5 text-[11px] font-medium text-[#1B3B5C] hover:bg-[#CFDCEA]"
          >
            {retrying ? <Spinner className="size-2.5" /> : <RotateCw className="size-2.5" />}
            {retrying ? 'Retrying…' : retryLabel}
          </Button>
        )}
      </div>

      {retryable && document.ingestError && (
        <p className="min-w-0 pl-5.5 text-[11px] leading-snug wrap-anywhere text-[#B42318]">
          {document.ingestError}
        </p>
      )}

      {retryError && (
        <p className="min-w-0 pl-5.5 text-[11px] leading-snug wrap-anywhere text-[#B42318]">
          {retryError}
        </p>
      )}
    </div>
  )
}
