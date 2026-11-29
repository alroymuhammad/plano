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
import { Avatar, AvatarFallback } from '@plano/ui/components/avatar'
import { Badge } from '@plano/ui/components/badge'
import { Bubble, BubbleContent } from '@plano/ui/components/bubble'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { Input } from '@plano/ui/components/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from '@plano/ui/components/input-group'
import { Message, MessageContent, MessageHeader } from '@plano/ui/components/message'
import {
  MessageScroller,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@plano/ui/components/message-scroller'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Separator } from '@plano/ui/components/separator'
import { Spinner } from '@plano/ui/components/spinner'
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useParams,
  useRouter,
} from '@tanstack/react-router'
import { useState } from 'react'
import { useAuth } from '../../modules/auth/hooks/use-auth'
import {
  DocumentsSyncContext,
  useDocumentsList,
} from '../../modules/documents/hooks/use-documents-list'
import {
  WorkspaceHeaderContext,
  type WorkspaceHeader,
} from '../../modules/documents/hooks/use-workspace-header'
import type { AnalysisDocument, SaveStatus } from '../../modules/documents/types'

declare module '@tanstack/react-router' {
  interface HistoryState {
    newDocument?: string
  }
}

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: ({ context, location }) => {
    if (!context.auth.isAuthenticated) {
      throw redirect({
        to: '/signin',
        search: { redirect: location.href },
        replace: true,
      })
    }
  },
  component: AuthenticatedLayout,
})

function ChevronsLeftIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M11 5.5 6.5 10 11 14.5M15 5.5 10.5 10 15 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronsRightIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M9 5.5 13.5 10 9 14.5M5 5.5 9.5 10 5 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronLeftIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 5.5 7.5 10l4.5 4.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ChevronRightIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M8 5.5 12.5 10 8 14.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function PlusIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path d="M10 5v10M5 10h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function MoreIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="5" cy="10" r="1.25" />
      <circle cx="10" cy="10" r="1.25" />
      <circle cx="15" cy="10" r="1.25" />
    </svg>
  )
}

function DocumentIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M6 3.5h5.5L15 7v8.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M11 3.5V7.5h4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function PlusCircleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 7v6M7 10h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function LibraryIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 4.5v11M8 4.5v11M11.5 4.5l3 11"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <circle cx="9" cy="9" r="5.25" stroke="currentColor" strokeWidth="1.5" />
      <path d="m13 13 3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function ChatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M4.5 5.5h11a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H9l-3.5 2.5v-2.5h-1A1.5 1.5 0 0 1 3 13V7a1.5 1.5 0 0 1 1.5-1.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ArrowUpIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <path
        d="M10 15V5m0 0-4 4m4-4 4 4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function getEmailInitial(email: string): string {
  const trimmed = email.trim()

  if (!trimmed) {
    return 'A'
  }

  return trimmed[0].toUpperCase()
}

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

function RenameDocumentDialog({
  document,
  onRename,
  onClose,
}: {
  document: AnalysisDocument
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
  document: AnalysisDocument
  onDelete: (id: string) => Promise<void>
  onClose: () => void
}) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleDelete(event: React.MouseEvent) {
    event.preventDefault()

    if (pending) {
      return
    }

    setPending(true)
    setFailed(false)

    try {
      await onDelete(document.id)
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
      <AlertDialogContent className="border-[#D6E0EA] bg-white">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-[#0F1E2E]">Delete this document?</AlertDialogTitle>
          <AlertDialogDescription className="text-[#5E7287]">
            “{document.title}” will be permanently deleted. This can’t be undone.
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

function DocumentsPanel({
  documents,
  failed,
  activeId,
  onBack,
  onRename,
  onDelete,
}: {
  documents: AnalysisDocument[] | null
  failed: boolean
  activeId: string | undefined
  onBack: () => void
  onRename: (id: string, title: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<AnalysisDocument | null>(null)
  const [deleting, setDeleting] = useState<AnalysisDocument | null>(null)
  const needle = query.trim().toLowerCase()
  const matches = (documents ?? []).filter((document) =>
    document.title.toLowerCase().includes(needle),
  )

  let notice = ''

  if (failed && !documents) {
    notice = 'Couldn’t load your documents.'
  } else if (documents && documents.length === 0) {
    notice = 'No documents yet. Add a title to a new document to save it here.'
  } else if (documents && matches.length === 0) {
    notice = `No documents match “${query.trim()}”.`
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3">
        <Button
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="h-8 gap-1 px-1.5 text-sm font-semibold text-[#0F1E2E] hover:bg-[#E2EBF3]"
        >
          <ChevronLeftIcon className="size-4 text-[#5E7287]" />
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
            <PlusIcon className="size-4" />
          </Link>
        </Button>
      </div>

      <div className="shrink-0 px-3 py-2">
        <InputGroup className="h-8 border-[#D6E0EA] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
          <InputGroupAddon>
            <SearchIcon className="size-3.5 text-[#8A9BAE]" />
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

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex w-64 flex-col gap-0.5 px-3 pb-3">
          {!documents && !failed && (
            <div className="flex justify-center py-6 text-[#5E7287]">
              <Spinner className="size-4" />
            </div>
          )}

          {notice && <p className="px-2.5 py-4 text-xs leading-relaxed text-[#5E7287]">{notice}</p>}

          {!notice &&
            matches.map((document) => {
              const active = document.id === activeId

              return (
                <div key={document.id} className="group relative">
                  <Button
                    asChild
                    variant="ghost"
                    className={`h-auto w-full flex-col items-start gap-0.5 py-2 pr-9 pl-2.5 text-left ${
                      active
                        ? 'bg-[#DCE7F2] text-[#0F1E2E] hover:bg-[#D3E0EE]'
                        : 'text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]'
                    }`}
                  >
                    <Link to="/document/$documentId" params={{ documentId: document.id }}>
                      <span className="w-full truncate text-sm font-medium">{document.title}</span>
                      <span className="text-[11px] font-normal text-[#5E7287]">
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
                        className={`absolute top-1/2 right-1.5 -translate-y-1/2 text-[#5E7287] group-hover:opacity-100 hover:bg-[#CFDCEA] hover:text-[#0F1E2E] focus-visible:opacity-100 data-[state=open]:bg-[#CFDCEA] data-[state=open]:opacity-100 ${
                          active ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        <MoreIcon className="size-4" />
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
          onRename={onRename}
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

function startNewDocument() {
  return { newDocument: crypto.randomUUID() }
}

const saveStatusLabels: Record<SaveStatus, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Couldn’t save',
}

function AuthenticatedLayout() {
  const auth = useAuth()
  const router = useRouter()
  const navigate = useNavigate()
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [header, setHeader] = useState<WorkspaceHeader>({ title: '', status: 'idle' })
  const [sidebarView, setSidebarView] = useState<'menu' | 'documents'>('menu')
  const documentsList = useDocumentsList()
  const { documentId } = useParams({ strict: false })

  async function handleDelete(id: string) {
    await documentsList.remove(id)

    if (id === documentId) {
      await navigate({ to: '/document', replace: true })
    }
  }

  async function handleSignOut() {
    await auth.signOut()
    await router.invalidate()
  }

  const email = auth.user?.email ?? ''
  const name = auth.user?.name ?? ''
  const emailInitial = getEmailInitial(email)

  return (
    <div className="flex h-dvh w-screen flex-row overflow-hidden bg-[#EFF4F8] text-[#0F1E2E]">
      <aside
        aria-label="Workspace navigation"
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-[#EFF4F8] transition-[width] duration-200 ease-out ${
          leftOpen ? 'w-64 border-r border-[#D6E0EA]' : 'w-0 border-r-0'
        }`}
      >
        <div className="flex h-full w-64 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#D6E0EA] px-3">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 min-w-0 flex-1 justify-start gap-2 px-1.5 text-left text-[#0F1E2E] hover:bg-[#E2EBF3]"
                >
                  <Avatar size="sm" className="shrink-0">
                    <AvatarFallback className="bg-[#1B3B5C] text-[11px] font-semibold text-white">
                      {emailInitial}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate text-sm font-medium text-[#0F1E2E]">{email}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60 border-[#D6E0EA] bg-white">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col gap-0.5">
                    <span className="truncate text-xs font-semibold text-[#0F1E2E]">{email}</span>
                    {name && <span className="truncate text-xs text-[#5E7287]">{name}</span>}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-[#E6EDF4]" />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="cursor-pointer text-[#1E3145] focus:bg-[#EFF4F8] focus:text-[#0F1E2E]"
                >
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setLeftOpen(false)}
              aria-label="Collapse left sidebar"
              className="shrink-0 text-[#5E7287] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
            >
              <ChevronsLeftIcon className="size-4" />
            </Button>
          </div>

          {sidebarView === 'documents' && (
            <DocumentsPanel
              documents={documentsList.documents}
              failed={documentsList.failed}
              activeId={documentId}
              onBack={() => setSidebarView('menu')}
              onRename={documentsList.rename}
              onDelete={handleDelete}
            />
          )}

          <ScrollArea
            className={`min-h-0 flex-1 px-3 py-3 ${sidebarView === 'menu' ? '' : 'hidden'}`}
          >
            <div className="flex flex-col gap-1">
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="mb-1 h-9 justify-start gap-2.5 px-2.5 text-sm font-medium text-[#1B3B5C] hover:bg-[#E2EBF3] hover:text-[#142D47]"
              >
                <Link to="/document" state={startNewDocument}>
                  <PlusCircleIcon className="size-4" />
                  New
                </Link>
              </Button>

              <nav className="flex flex-col gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSidebarView('documents')}
                  className="h-9 justify-between px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <DocumentIcon className="size-4 text-[#5E7287]" />
                    <span className="truncate">Documents</span>
                  </span>
                  <ChevronRightIcon className="size-4 text-[#8A9BAE]" />
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 justify-start gap-2.5 px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <LibraryIcon className="size-4 text-[#5E7287]" />
                  <span className="truncate">Library</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 justify-start gap-2.5 px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <SearchIcon className="size-4 text-[#5E7287]" />
                  <span className="truncate">Find Documents</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRightOpen((prev) => !prev)}
                  className="h-9 justify-between px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <ChatIcon className="size-4 text-[#5E7287]" />
                    <span className="truncate">AI Chat</span>
                  </span>
                  <span className="text-[11px] font-medium text-[#5E7287]">
                    {rightOpen ? 'Open' : 'Hidden'}
                  </span>
                </Button>
              </nav>
            </div>
          </ScrollArea>

          <div className="shrink-0 px-3 pb-3 pt-2">
            <Separator className="mb-3 bg-[#D6E0EA]" />
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="truncate text-xs text-[#5E7287]">Plano Workspace</span>
              <Button
                variant="ghost"
                size="xs"
                onClick={handleSignOut}
                className="text-xs text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#E6EDF4] px-4">
          <div className="flex min-w-0 items-center gap-2">
            {!leftOpen && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setLeftOpen(true)}
                aria-label="Expand left sidebar"
                className="shrink-0 text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
              >
                <ChevronsRightIcon className="size-4" />
              </Button>
            )}
            <span className="truncate text-sm font-medium text-[#0F1E2E]">
              {header.title.trim() || 'Untitled'}
            </span>
            <span
              aria-live="polite"
              className={`shrink-0 text-xs ${
                header.status === 'error' ? 'text-[#B42318]' : 'text-[#8A9BAE]'
              }`}
            >
              {saveStatusLabels[header.status]}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!rightOpen && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRightOpen(true)}
                aria-label="Open AI Chat panel"
                className="h-8 gap-1.5 border-[#CBD6E2] bg-white px-2.5 text-xs font-medium text-[#1B3B5C] shadow-none hover:bg-[#EFF4F8] hover:text-[#142D47]"
              >
                <ChatIcon className="size-3.5" />
                <span>AI Chat</span>
              </Button>
            )}
          </div>
        </header>

        <ScrollArea className="min-h-0 flex-1">
          <WorkspaceHeaderContext.Provider value={setHeader}>
            <DocumentsSyncContext.Provider value={documentsList.sync}>
              <Outlet />
            </DocumentsSyncContext.Provider>
          </WorkspaceHeaderContext.Provider>
        </ScrollArea>
      </main>

      <aside
        aria-label="AI Chat assistant"
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-white transition-[width] duration-200 ease-out ${
          rightOpen ? 'w-80 border-l border-[#D6E0EA]' : 'w-0 border-l-0'
        }`}
      >
        <div className="flex h-full w-80 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#E6EDF4] px-3">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setRightOpen(false)}
                aria-label="Collapse AI Chat panel"
                className="text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
              >
                <ChevronsRightIcon className="size-4" />
              </Button>
              <span className="text-sm font-semibold text-[#0F1E2E]">AI Chat</span>
            </div>

            <Badge
              variant="outline"
              className="rounded-md border-[#C6D5E3] bg-[#EFF4F8] px-2 py-0.5 text-[11px] font-medium text-[#1B3B5C]"
            >
              Assistant
            </Badge>
          </div>

          <MessageScrollerProvider>
            <MessageScroller className="min-h-0 flex-1 bg-[#F8FAFC]">
              <MessageScrollerViewport className="p-4">
                <MessageScrollerContent className="gap-4">
                  <MessageScrollerItem>
                    <Message align="start">
                      <MessageContent>
                        <MessageHeader className="px-0 text-[11px] font-semibold uppercase tracking-wider text-[#1B3B5C]">
                          Research Assistant
                        </MessageHeader>
                        <Bubble variant="outline" className="max-w-full">
                          <BubbleContent className="border-[#D6E0EA] bg-white text-[#465A70] shadow-2xs">
                            Ask questions about Library regulations, verify zoning clauses, or draft
                            sections for your analysis notes.
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>

                  <MessageScrollerItem>
                    <div className="flex flex-col gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled
                        className="h-auto justify-start border-dashed border-[#CBD6E2] bg-white/80 px-3 py-2 text-left text-xs font-normal whitespace-normal text-[#54677B] shadow-none"
                      >
                        Summarize applicable RTRW provisions
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled
                        className="h-auto justify-start border-dashed border-[#CBD6E2] bg-white/80 px-3 py-2 text-left text-xs font-normal whitespace-normal text-[#54677B] shadow-none"
                      >
                        Check zoning compliance for current case
                      </Button>
                    </div>
                  </MessageScrollerItem>
                </MessageScrollerContent>
              </MessageScrollerViewport>
            </MessageScroller>
          </MessageScrollerProvider>

          <div className="shrink-0 border-t border-[#E6EDF4] bg-white p-3">
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <Badge
                variant="secondary"
                className="rounded border border-[#D6E0EA] bg-[#EFF4F8] px-2 py-0.5 text-[11px] font-medium text-[#1E3145]"
              >
                Library
              </Badge>
              <Badge
                variant="secondary"
                className="rounded border border-[#D6E0EA] bg-[#EFF4F8] px-2 py-0.5 text-[11px] font-medium text-[#1E3145]"
              >
                Current analysis
              </Badge>
            </div>

            <InputGroup className="border-[#CBD6E2] bg-white shadow-none has-[[data-slot=input-group-control]:focus-visible]:border-[#1B3B5C] has-[[data-slot=input-group-control]:focus-visible]:ring-[#1B3B5C]/15">
              <InputGroupTextarea
                rows={2}
                disabled
                placeholder="Ask AI about regulations or your notes…"
                className="min-h-14 px-3 py-2.5 text-sm text-[#0F1E2E] placeholder:text-[#8A9BAE]"
              />
              <InputGroupAddon align="block-end" className="justify-end px-2.5 pb-2 pt-0">
                <InputGroupButton
                  variant="default"
                  size="icon-sm"
                  disabled
                  aria-label="Send message"
                  className="bg-[#1B3B5C] text-white hover:bg-[#142D47]"
                >
                  <ArrowUpIcon className="size-4" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
        </div>
      </aside>
    </div>
  )
}
