import { ConfirmDeleteDialog } from '@plano/ui/confirm-delete-dialog'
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
  return (
    <ConfirmDeleteDialog
      title="Delete this Library Document?"
      description={
        document.ingestStatus === 'ingesting'
          ? `“${document.title}” is still ingesting. Deleting it will cancel ingestion and permanently remove this Library Document.`
          : `“${document.title}” will be permanently removed from your Library. This can’t be undone.`
      }
      errorMessage={(error) =>
        error instanceof Error ? error.message : 'Couldn’t delete. Try again.'
      }
      onDelete={() => onDelete(document.id)}
      onClose={onClose}
      onCloseFocus={onRestoreFocus}
    />
  )
}
