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
import { useState } from 'react'
import type { LibraryDocument } from '../types'

export function DeleteLibraryDocumentDialog({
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
