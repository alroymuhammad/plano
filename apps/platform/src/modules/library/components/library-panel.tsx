import { Button } from '@plano/ui/components/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@plano/ui/components/input-group'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Spinner } from '@plano/ui/components/spinner'
import { ChevronLeft, Search, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { MAX_LIBRARY_DOCUMENTS, MAX_UPLOAD_FILES } from '../client'
import type { LibraryController } from '../hooks/use-library'
import type { LibraryDocument } from '../types'
import { DeleteLibraryDocumentDialog } from './delete-library-document-dialog'
import { LibraryDocumentRow } from './library-document-row'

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
  const inputRef = useRef<HTMLInputElement>(null)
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
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3] 2xl:text-[15px]"
        >
          <ChevronLeft className="size-4 text-[#5E7287]" />
          Library
        </Button>

        <span className="text-xs text-[#5E7287] 2xl:text-[13px]">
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
        <p className="text-center text-xs leading-snug text-[#8A9BAE] 2xl:text-[13px]">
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
            <p className="text-xs leading-snug text-[#B42318]">{pollError}</p>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => void refresh()}
              className="h-5 self-start px-1 text-xs font-medium text-[#B42318] hover:bg-[#FDE4E2]"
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
                className={`text-xs leading-snug ${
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

      <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <div
          ref={listRef}
          tabIndex={-1}
          aria-label="Library Documents"
          className="flex w-full flex-col gap-0.5 px-3 pb-3 outline-none"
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
