import { Button } from '@plano/ui/components/button'
import { Spinner } from '@plano/ui/components/spinner'
import { Upload, X } from 'lucide-react'
import { useRef } from 'react'
import { MAX_UPLOAD_FILES } from '../client'
import type { UploadNotice } from '../types'

export function LibraryUploadControls({
  disabled,
  uploading,
  full,
  pollError,
  notices,
  onFiles,
  onRefresh,
  onDismissPollError,
  onDismissNotices,
}: {
  disabled: boolean
  uploading: boolean
  full: boolean
  pollError: string | null
  notices: UploadNotice[]
  onFiles: (files: FileList | null) => void
  onRefresh: () => void
  onDismissPollError: () => void
  onDismissNotices: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        aria-label="Choose PDFs to upload"
        onChange={(event) => {
          onFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={uploading || disabled}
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
            onClick={onDismissPollError}
            className="absolute top-1 right-1 text-[#B42318] hover:bg-[#FDE4E2]"
          >
            <X className="size-3" />
          </Button>
          <p className="text-[11px] leading-snug text-[#B42318]">{pollError}</p>
          <Button
            variant="ghost"
            size="xs"
            onClick={onRefresh}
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
            onClick={onDismissNotices}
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
    </>
  )
}
