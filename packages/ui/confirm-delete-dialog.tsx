import { useRef, useState, type MouseEvent } from 'react'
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

export function ConfirmDeleteDialog({
  title,
  description,
  wrapDescription = false,
  errorMessage = () => 'Couldn’t delete. Try again.',
  onDelete,
  onClose,
  onCloseFocus,
}: {
  title: string
  description: string
  wrapDescription?: boolean
  errorMessage?: (error: unknown) => string
  onDelete: () => Promise<void>
  onClose: () => void
  onCloseFocus?: (deleted: boolean) => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const deletedRef = useRef(false)

  async function handleDelete(event: MouseEvent) {
    event.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setError(null)

    try {
      await onDelete()
      deletedRef.current = true
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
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
          if (!onCloseFocus) {
            return
          }

          event.preventDefault()
          onCloseFocus(deletedRef.current)
        }}
      >
        <AlertDialogHeader className={wrapDescription ? 'min-w-0' : undefined}>
          <AlertDialogTitle className="text-[#0F1E2E]">{title}</AlertDialogTitle>
          <AlertDialogDescription
            className={wrapDescription ? 'wrap-anywhere text-[#5E7287]' : 'text-[#5E7287]'}
          >
            {description}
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
