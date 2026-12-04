import { Button } from '@plano/ui/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@plano/ui/components/dialog'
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
import { ConfirmDeleteDialog } from '@plano/ui/confirm-delete-dialog'
import { Link } from '@tanstack/react-router'
import { ChevronLeft, MoreHorizontal, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { formatUpdatedAt } from '../../../lib/format'
import type { DocumentsListController } from '../hooks/use-documents-list'
import type { AnalysisDocumentSummary } from '../types'

declare module '@tanstack/react-router' {
  interface HistoryState {
    newDocument?: string
  }
}

export function startNewDocument() {
  return { newDocument: crypto.randomUUID() }
}

function RenameDocumentDialog({
  document,
  onRename,
  onClose,
}: {
  document: AnalysisDocumentSummary
  onRename: (id: string, title: string) => Promise<void>
  onClose: () => void
}) {
  const [title, setTitle] = useState(document.title)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const trimmed = title.trim()

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (!trimmed || pending) {
      return
    }

    setPending(true)
    setFailed(false)

    try {
      await onRename(document.id, trimmed)
      onClose()
    } catch {
      setFailed(true)
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose()
        }
      }}
    >
      <DialogContent className="border-[#D6E0EA] bg-white sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="text-[#0F1E2E]">Rename document</DialogTitle>
            <DialogDescription className="text-[#5E7287]">
              Give this Analysis Document a new title.
            </DialogDescription>
          </DialogHeader>

          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Document title"
            maxLength={200}
            autoFocus
            className="border-[#D6E0EA] text-[#0F1E2E] focus-visible:border-[#1B3B5C] focus-visible:ring-[#1B3B5C]/15"
          />

          {failed && <p className="text-xs text-[#B42318]">Couldn’t rename. Try again.</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-[#CBD6E2] text-[#1E3145]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!trimmed || pending}
              className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
            >
              {pending ? 'Saving…' : 'Rename'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function DeleteDocumentDialog({
  document,
  onDelete,
  onClose,
}: {
  document: AnalysisDocumentSummary
  onDelete: (id: string) => Promise<void>
  onClose: () => void
}) {
  return (
    <ConfirmDeleteDialog
      title="Delete this document?"
      description={`“${document.title}” will be permanently deleted. This can’t be undone.`}
      onDelete={() => onDelete(document.id)}
      onClose={onClose}
    />
  )
}

export function DocumentsPanel({
  documentsList,
  activeId,
  onBack,
  onDelete,
}: {
  documentsList: DocumentsListController
  activeId: string | undefined
  onBack: () => void
  onDelete: (id: string) => Promise<void>
}) {
  const { status, documents, rename } = documentsList
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<AnalysisDocumentSummary | null>(null)
  const [deleting, setDeleting] = useState<AnalysisDocumentSummary | null>(null)
  const needle = query.trim().toLowerCase()
  const matches = documents.filter((document) => document.title.toLowerCase().includes(needle))

  let notice = ''

  if (status === 'error' && documents.length === 0) {
    notice = 'Couldn’t load your documents.'
  } else if (status === 'ready' && documents.length === 0) {
    notice = 'No documents yet. Add a title to a new document to save it here.'
  } else if (documents.length > 0 && matches.length === 0) {
    notice = `No documents match “${query.trim()}”.`
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3] 2xl:text-[15px]"
        >
          <ChevronLeft className="size-4 text-[#5E7287]" />
          Documents
        </Button>

        <Button
          asChild
          variant="ghost"
          size="icon-sm"
          aria-label="New document"
          className="text-[#1B3B5C] hover:bg-[#E2EBF3] hover:text-[#142D47]"
        >
          <Link to="/document" state={startNewDocument}>
            <Plus className="size-4" />
          </Link>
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
            placeholder="Search docs…"
            aria-label="Search documents"
            className="text-sm text-[#0F1E2E] placeholder:text-[#8A9BAE]"
          />
        </InputGroup>
      </div>

      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <div className="flex w-full flex-col gap-0.5 px-3 pb-3">
          {status === 'loading' && documents.length === 0 && (
            <div className="flex justify-center py-6 text-[#5E7287]">
              <Spinner className="size-4" />
            </div>
          )}

          {notice && (
            <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287] 2xl:text-[13px]">
              {notice}
            </p>
          )}

          {!notice &&
            matches.map((document) => {
              const active = document.id === activeId

              return (
                <div key={document.id} className="group relative min-w-0">
                  <Button
                    asChild
                    variant="ghost"
                    className={`h-auto w-full min-w-0 shrink flex-col items-start gap-0.5 py-2 pr-9 pl-2.5 text-left whitespace-normal ${
                      active
                        ? 'bg-[#DCE7F2] text-[#0F1E2E] hover:bg-[#D3E0EE]'
                        : 'text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]'
                    }`}
                  >
                    <Link to="/document/$documentId" params={{ documentId: document.id }}>
                      <span
                        className="line-clamp-2 w-full min-w-0 text-sm font-medium wrap-anywhere 2xl:text-[15px]"
                        title={document.title}
                      >
                        {document.title}
                      </span>
                      <span className="text-xs font-normal text-[#5E7287] 2xl:text-[13px]">
                        {formatUpdatedAt(document.updatedAt)}
                      </span>
                    </Link>
                  </Button>

                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label={`Actions for ${document.title}`}
                        className={`absolute top-1.5 right-1.5 text-[#5E7287] group-hover:opacity-100 [@media(hover:none)]:opacity-100 hover:bg-[#CFDCEA] hover:text-[#0F1E2E] focus-visible:opacity-100 data-[state=open]:bg-[#CFDCEA] data-[state=open]:opacity-100 ${
                          active ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36 border-[#D6E0EA] bg-white">
                      <DropdownMenuItem
                        onSelect={() => setRenaming(document)}
                        className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
                      >
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => setDeleting(document)}
                        className="cursor-pointer"
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )
            })}
        </div>
      </ScrollArea>

      {renaming && (
        <RenameDocumentDialog
          document={renaming}
          onRename={rename}
          onClose={() => setRenaming(null)}
        />
      )}
      {deleting && (
        <DeleteDocumentDialog
          document={deleting}
          onDelete={onDelete}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
