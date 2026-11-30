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
import { Spinner } from '@plano/ui/components/spinner'
import {
  Check,
  ChevronLeft,
  FileText,
  MessageSquarePlus,
  MoreHorizontal,
  RotateCw,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_LIBRARY_DOCUMENTS, MAX_LIBRARY_TITLE_LENGTH, MAX_UPLOAD_FILES } from '../client'
import type { LibraryController } from '../hooks/use-library'
import type { IngestStatus, LibraryDocument } from '../types'

const statusStyles: Record<IngestStatus, { label: string; className: string }> = {
  ingesting: { label: 'Ingesting…', className: 'bg-[#E6EEF7] text-[#1B3B5C]' },
  ready: { label: 'Ready', className: 'bg-[#E3F4EA] text-[#1F6B3F]' },
  failed: { label: 'Failed', className: 'bg-[#FDECEA] text-[#B42318]' },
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

function DeleteLibraryDocumentDialog({
  document,
  onDelete,
  onClose,
  onRestoreFocus,
}: {
  document: LibraryDocument
  onDelete: (id: string) => Promise<void>
  onClose: () => void
  onRestoreFocus: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleDelete(event: React.MouseEvent) {
    event.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setError(null)

    try {
      await onDelete(document.id)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Couldn’t delete. Try again.')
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
          onRestoreFocus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-[#0F1E2E]">
            Delete this Library Document?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[#5E7287]">
            {document.ingestStatus === 'ingesting'
              ? `“${document.title}” is still ingesting. Deleting it will cancel ingestion and permanently remove this Library Document.`
              : `“${document.title}” will be permanently removed from your Library. This can’t be undone.`}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && <p className="text-xs text-[#B42318]">{error}</p>}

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

function LibraryRow({
  document,
  onRename,
  onRetry,
  onRequestDelete,
  onAddToChat,
}: {
  document: LibraryDocument
  onRename: (id: string, title: string) => Promise<void>
  onRetry: (id: string) => Promise<void>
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
      await onRetry(document.id)
    } catch (caught) {
      setRetryError(caught instanceof Error ? caught.message : 'Couldn’t retry. Try again.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="group relative flex flex-col gap-1 rounded-md px-2.5 py-2 text-[#465A70] hover:bg-[#E2EBF3]">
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
        <div className="flex items-start gap-2 pr-6">
          <FileText className="mt-0.5 size-3.5 shrink-0 text-[#8A9BAE]" />
          <span
            className="min-w-0 flex-1 truncate text-sm font-medium text-[#0F1E2E]"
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
              className="absolute top-1.5 right-1.5 text-[#5E7287] opacity-0 group-hover:opacity-100 hover:bg-[#CFDCEA] hover:text-[#0F1E2E] focus-visible:opacity-100 data-[state=open]:bg-[#CFDCEA] data-[state=open]:opacity-100"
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
            {document.ingestStatus === 'failed' && (
              <DropdownMenuItem
                disabled={retrying}
                onSelect={() => void handleRetry()}
                className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
              >
                Retry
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

      <div className="flex items-center gap-2 pl-5.5">
        <StatusBadge status={document.ingestStatus} />
        {document.ingestStatus === 'ready' && (
          <span className="text-[11px] text-[#5E7287]">
            {document.pageCount} {document.pageCount === 1 ? 'page' : 'pages'}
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
        {document.ingestStatus === 'failed' && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={retrying}
            onClick={() => void handleRetry()}
            className="h-5 gap-1 px-1.5 text-[11px] font-medium text-[#1B3B5C] hover:bg-[#CFDCEA]"
          >
            {retrying ? <Spinner className="size-2.5" /> : <RotateCw className="size-2.5" />}
            {retrying ? 'Retrying…' : 'Retry'}
          </Button>
        )}
      </div>

      {document.ingestStatus === 'failed' && document.ingestError && (
        <p className="pl-5.5 text-[11px] leading-snug text-[#B42318]">{document.ingestError}</p>
      )}

      {retryError && <p className="pl-5.5 text-[11px] leading-snug text-[#B42318]">{retryError}</p>}
    </div>
  )
}

export function LibraryPanel({
  library,
  onBack,
  onAddToChat,
}: {
  library: LibraryController
  onBack: () => void
  onAddToChat: (id: string) => void
}) {
  const {
    documents,
    status,
    pollError,
    uploading,
    notices,
    upload,
    rename,
    retry,
    remove,
    refresh,
    dismissNotices,
    dismissPollError,
  } = library
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const [deleting, setDeleting] = useState<LibraryDocument | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()
  const matches = (documents ?? []).filter((document) =>
    document.title.toLowerCase().includes(needle),
  )
  const full = (documents ?? []).length >= MAX_LIBRARY_DOCUMENTS

  function handleFiles(list: FileList | null) {
    if (!list) {
      return
    }

    void upload(Array.from(list))
  }

  function isFileDrag(dataTransfer: DataTransfer) {
    return Array.from(dataTransfer.types).includes('Files')
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(event) => {
        if (!documents || !isFileDrag(event.dataTransfer)) {
          return
        }

        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDrop={(event) => {
        if (!documents || !isFileDrag(event.dataTransfer)) {
          setDragging(false)

          return
        }

        event.preventDefault()
        setDragging(false)
        handleFiles(event.dataTransfer.files)
      }}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3]"
        >
          <ChevronLeft className="size-4 text-[#5E7287]" />
          Library
        </Button>

        <span className="text-[11px] text-[#5E7287]">
          {documents ? `${documents.length}/${MAX_LIBRARY_DOCUMENTS}` : ''}
        </span>
      </div>

      <div className="flex shrink-0 flex-col gap-2 px-3 py-2">
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          aria-label="Choose PDFs to upload"
          onChange={(event) => {
            handleFiles(event.target.files)
            event.target.value = ''
          }}
        />
        <Button
          variant="outline"
          size="sm"
          disabled={uploading || !documents}
          onClick={() => inputRef.current?.click()}
          className="h-8 w-full gap-1.5 border-dashed border-[#B9C8D8] bg-white text-xs font-medium text-[#1B3B5C] shadow-none hover:bg-[#F5F8FB]"
        >
          {uploading ? <Spinner className="size-3.5" /> : <Upload className="size-3.5" />}
          {uploading ? 'Uploading…' : 'Upload PDFs'}
        </Button>
        <p className="text-center text-[10px] leading-snug text-[#8A9BAE]">
          {full
            ? 'Library is full. Delete a Library Document to add new ones.'
            : `Drop up to ${MAX_UPLOAD_FILES} PDFs, 25 MB each`}
        </p>

        {pollError && (
          <div
            role="alert"
            className="relative flex flex-col gap-1 rounded-md border border-[#F3C5C1] bg-[#FEF3F2] py-2 pr-7 pl-2.5"
          >
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss refresh error"
              onClick={dismissPollError}
              className="absolute top-1 right-1 text-[#B42318] hover:bg-[#FDE4E2]"
            >
              <X className="size-3" />
            </Button>
            <p className="text-[11px] leading-snug text-[#B42318]">{pollError}</p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => void refresh()}
              className="h-5 self-start px-1 text-[11px] font-medium text-[#B42318] hover:bg-[#FDE4E2]"
            >
              Try again
            </Button>
          </div>
        )}

        {notices.length > 0 && (
          <div
            role="status"
            className="relative flex flex-col gap-1 rounded-md border border-[#D6E0EA] bg-white py-2 pr-7 pl-2.5"
          >
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Dismiss upload messages"
              onClick={dismissNotices}
              className="absolute top-1 right-1 text-[#8A9BAE] hover:bg-[#EFF4F8]"
            >
              <X className="size-3" />
            </Button>
            {notices.map((notice, index) => (
              <p
                key={`${notice.fileName}-${index}`}
                className={`text-[11px] leading-snug ${
                  notice.tone === 'error' ? 'text-[#B42318]' : 'text-[#465A70]'
                }`}
              >
                {notice.fileName && <span className="font-medium">{notice.fileName}: </span>}
                {notice.message}
              </p>
            ))}
          </div>
        )}

        {documents && documents.length > 0 && (
          <InputGroup className="h-8 border-[#D6E0EA] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
            <InputGroupAddon>
              <Search className="size-3.5 text-[#8A9BAE]" />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search library…"
              aria-label="Search library"
              className="text-sm text-[#0F1E2E] placeholder:text-[#8A9BAE]"
            />
          </InputGroup>
        )}
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div
          ref={listRef}
          tabIndex={-1}
          aria-label="Library Documents"
          className="flex w-64 flex-col gap-0.5 px-3 pb-3 outline-none"
        >
          {status === 'loading' && (
            <div className="flex justify-center py-6 text-[#5E7287]">
              <Spinner className="size-4" />
            </div>
          )}

          {status === 'error' && !documents && (
            <div className="flex flex-col items-start gap-2 px-2.5 py-4">
              <p className="text-xs leading-relaxed text-[#5E7287]">Couldn’t load your Library.</p>
              <Button
                variant="outline"
                size="xs"
                onClick={() => void refresh()}
                className="border-[#CBD6E2] text-xs text-[#1E3145]"
              >
                Try again
              </Button>
            </div>
          )}

          {documents && documents.length === 0 && (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287]">
              No Library Documents yet. Upload regulation PDFs to ground AI Chat answers in them.
            </p>
          )}

          {documents && documents.length > 0 && matches.length === 0 && (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287]">
              No Library Documents match “{query.trim()}”.
            </p>
          )}

          {matches.map((document) => (
            <LibraryRow
              key={document.id}
              document={document}
              onRename={rename}
              onRetry={retry}
              onRequestDelete={setDeleting}
              onAddToChat={onAddToChat}
            />
          ))}
        </div>
      </ScrollArea>

      {deleting && (
        <DeleteLibraryDocumentDialog
          document={deleting}
          onDelete={remove}
          onClose={() => setDeleting(null)}
          onRestoreFocus={() => listRef.current?.focus()}
        />
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-lg border-2 border-dashed border-[#1B3B5C] bg-[#EFF4F8]/90">
          <p className="text-sm font-medium text-[#1B3B5C]">Drop PDFs to upload</p>
        </div>
      )}
    </div>
  )
}
