import { Button } from '@plano/ui/components/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@plano/ui/components/input-group'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Spinner } from '@plano/ui/components/spinner'
import { ChevronLeft, Search } from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_LIBRARY_DOCUMENTS } from '../client'
import type { LibraryController } from '../hooks/use-library'
import type { LibraryDocument } from '../types'
import { DeleteLibraryDocumentDialog } from './delete-library-document-dialog'
import { LibraryDocumentRow } from './library-document-row'
import { LibraryUploadControls } from './library-upload-controls'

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
        <LibraryUploadControls
          disabled={!documents}
          uploading={uploading}
          full={full}
          pollError={pollError}
          notices={notices}
          onFiles={handleFiles}
          onRefresh={() => void refresh()}
          onDismissPollError={dismissPollError}
          onDismissNotices={dismissNotices}
        />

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
            <LibraryDocumentRow
              key={document.id}
              document={document}
              onRename={rename}
              onRetry={retry}
              onFinishDelete={remove}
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
