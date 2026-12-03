import { Avatar, AvatarFallback } from '@plano/ui/components/avatar'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import { ScrollArea } from '@plano/ui/components/scroll-area'
import { Separator } from '@plano/ui/components/separator'
import type { Editor } from '@tiptap/react'
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useMatch,
  useNavigate,
  useParams,
} from '@tanstack/react-router'
import {
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Library,
  MessageSquare,
  PlusCircle,
  Search,
} from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useAuth } from '../../modules/auth/hooks/use-auth'
import { useSignOut } from '../../modules/auth/hooks/use-sign-out'
import { unauthenticatedRedirectSearch } from '../../modules/auth/state'
import { DocumentExport } from '../../modules/documents/components/document-export'
import { DocumentFormatToolbar } from '../../modules/documents/components/document-toolbar'
import {
  DocumentsPanel,
  startNewDocument,
} from '../../modules/documents/components/documents-panel'
import {
  ActiveDocumentContext,
  type ActiveDocument,
} from '../../modules/documents/hooks/use-active-document'
import {
  DocumentsSyncContext,
  useDocumentsList,
} from '../../modules/documents/hooks/use-documents-list'
import { LandingPendingContext, useLandingFallback } from './-use-landing-fallback'
import { useWorkspaceSignOut } from './-use-workspace-sign-out'
import {
  WorkspaceEditorContext,
  WorkspaceHeaderContext,
  type WorkspaceHeader,
} from './-workspace-header'
import type { SaveStatus } from '../../modules/documents/types'
import { FindDocumentsPanel } from '../../modules/find-documents/components/find-documents-panel'
import { useFindDocuments } from '../../modules/find-documents/hooks/use-find-documents'
import { LibraryPanel } from '../../modules/library/components/library-panel'
import { useLibrary } from '../../modules/library/hooks/use-library'

const AiChatPanel = lazy(() =>
  import('./-ai-chat-panel').then((module) => ({
    default: module.AiChatPanel,
  })),
)

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: ({ context, location }) => {
    if (!context.auth.isAuthenticated) {
      throw redirect({
        to: '/signin',
        search: unauthenticatedRedirectSearch(context.auth.state, location.href),
        replace: true,
      })
    }
  },
  component: AuthenticatedLayout,
})

function matchesMinWidth(minWidth: number): boolean {
  if (typeof window.matchMedia !== 'function') {
    return true
  }

  return window.matchMedia(`(min-width: ${minWidth}px)`).matches
}

function getEmailInitial(email: string): string {
  const trimmed = email.trim()

  if (!trimmed) {
    return 'A'
  }

  return trimmed[0].toUpperCase()
}

const saveStatusLabels: Record<SaveStatus, string> = {
  idle: '',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Couldn’t save',
}

function AuthenticatedLayout() {
  const auth = useAuth()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const [leftOpen, setLeftOpen] = useState(() => matchesMinWidth(1024))
  const [rightOpen, setRightOpen] = useState(() => matchesMinWidth(1280))
  const [chatView, setChatView] = useState<'thread' | 'history'>('thread')
  const [header, setHeader] = useState<WorkspaceHeader>({ title: '', status: 'idle' })
  const [editor, setEditor] = useState<Editor | null>(null)
  const [titleFocused, setTitleFocused] = useState(false)
  const editorControls = useMemo(() => ({ setEditor, setTitleFocused }), [])
  const onDocumentRoute =
    useMatch({ from: '/_authenticated/document', shouldThrow: false }) !== undefined
  const [activeDocument, setActiveDocument] = useState<ActiveDocument | null>(null)
  const [mentionRequest, setMentionRequest] = useState<{ id: string } | null>(null)
  const [sidebarView, setSidebarView] = useState<
    'menu' | 'documents' | 'library' | 'find-documents'
  >('menu')
  const documentsList = useDocumentsList()
  const findDocuments = useFindDocuments(auth.userId)
  const library = useLibrary()
  const { documentId } = useParams({ strict: false })
  const landingPending = useLandingFallback({
    documentId,
    listStatus: documentsList.status,
    documents: documentsList.documents,
    userId: auth.userId,
  })
  const workspaceSignOut = useWorkspaceSignOut({ activeDocument, signOut })

  async function handleDelete(id: string) {
    await documentsList.remove(id)

    if (id === documentId) {
      await navigate({ to: '/document', replace: true })
    }
  }

  const email = auth.user?.email ?? ''
  const name = auth.user?.name ?? ''
  const emailInitial = getEmailInitial(email)

  return (
    <div className="flex h-dvh w-screen flex-row overflow-hidden bg-[#EFF4F8] text-[#0F1E2E] print:h-auto print:overflow-visible print:bg-white">
      <aside
        aria-label="Workspace navigation"
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-[#EFF4F8] transition-[width] duration-200 ease-out print:hidden ${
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
                  disabled={workspaceSignOut.busy}
                  onClick={() => void workspaceSignOut.requestSignOut()}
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
              <ChevronsLeft className="size-4" />
            </Button>
          </div>

          {sidebarView === 'documents' && (
            <DocumentsPanel
              documentsList={documentsList}
              activeId={documentId}
              onBack={() => setSidebarView('menu')}
              onDelete={handleDelete}
            />
          )}

          {sidebarView === 'library' && (
            <LibraryPanel
              library={library}
              onBack={() => setSidebarView('menu')}
              onAddToChat={(id) => {
                setMentionRequest({ id })
                setChatView('thread')
                setRightOpen(true)
              }}
            />
          )}

          {sidebarView === 'find-documents' && (
            <FindDocumentsPanel
              findDocuments={findDocuments}
              onBack={() => setSidebarView('menu')}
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
                  <PlusCircle className="size-4" />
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
                    <FileText className="size-4 text-[#5E7287]" />
                    <span className="truncate">Documents</span>
                  </span>
                  <ChevronRight className="size-4 text-[#8A9BAE]" />
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSidebarView('library')}
                  className="h-9 justify-between px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Library className="size-4 text-[#5E7287]" />
                    <span className="truncate">Library</span>
                  </span>
                  <ChevronRight className="size-4 text-[#8A9BAE]" />
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSidebarView('find-documents')}
                  className="h-9 justify-between px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Search className="size-4 text-[#5E7287]" />
                    <span className="truncate">Find Documents</span>
                  </span>
                  <ChevronRight className="size-4 text-[#8A9BAE]" />
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRightOpen((prev) => !prev)}
                  className="h-9 justify-between px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <MessageSquare className="size-4 text-[#5E7287]" />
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
                disabled={workspaceSignOut.busy}
                onClick={() => void workspaceSignOut.requestSignOut()}
                className="text-xs text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      </aside>

      <main className="@container/main flex min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#E6EDF4] px-4 print:hidden">
          <div className="flex min-w-0 items-center gap-2">
            {!leftOpen && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setLeftOpen(true)}
                aria-label="Expand left sidebar"
                className="shrink-0 text-[#5E7287] hover:bg-[#EFF4F8] hover:text-[#0F1E2E]"
              >
                <ChevronsRight className="size-4" />
              </Button>
            )}
            <span className="truncate text-sm font-medium text-[#0F1E2E]">
              {header.title.trim() || 'Untitled'}
            </span>
            <span
              aria-live="polite"
              className={`shrink-0 whitespace-nowrap text-xs ${
                header.status === 'error' ? 'text-[#B42318]' : 'text-[#8A9BAE]'
              }`}
            >
              {saveStatusLabels[header.status]}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {onDocumentRoute && (
              <>
                <DocumentFormatToolbar editor={editor} disabled={titleFocused} />
                <Separator
                  orientation="vertical"
                  className="mx-1 hidden h-5 bg-[#D6E0EA] md:block"
                />
                <DocumentExport title={header.title} editor={editor} />
              </>
            )}
            {!rightOpen && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setRightOpen(true)}
                aria-label="Open AI Chat panel"
                className="h-8 gap-1.5 border-[#CBD6E2] bg-white px-2.5 text-xs font-medium text-[#1B3B5C] shadow-none hover:bg-[#EFF4F8] hover:text-[#142D47]"
              >
                <MessageSquare className="size-3.5" />
                <span>AI Chat</span>
              </Button>
            )}
          </div>
        </header>

        <ScrollArea className="min-h-0 flex-1">
          <WorkspaceHeaderContext.Provider value={setHeader}>
            <WorkspaceEditorContext.Provider value={editorControls}>
              <ActiveDocumentContext.Provider value={setActiveDocument}>
                <DocumentsSyncContext.Provider value={documentsList.sync}>
                  <LandingPendingContext.Provider value={landingPending}>
                    <Outlet />
                  </LandingPendingContext.Provider>
                </DocumentsSyncContext.Provider>
              </ActiveDocumentContext.Provider>
            </WorkspaceEditorContext.Provider>
          </WorkspaceHeaderContext.Provider>
        </ScrollArea>
      </main>

      <AlertDialog
        open={workspaceSignOut.confirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            workspaceSignOut.cancelSignOut()
          }
        }}
      >
        <AlertDialogContent className="border-[#D6E0EA] bg-white">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#0F1E2E]">
              You have unsaved changes. Sign out anyway?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[#5E7287]">
              Signing out discards your unsaved edits and recent searches in this browser.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={workspaceSignOut.busy}
              className="border-[#CBD6E2] text-[#1E3145]"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={workspaceSignOut.busy}
              onClick={(event) => {
                event.preventDefault()
                void workspaceSignOut.confirmSignOut()
              }}
            >
              {workspaceSignOut.busy ? 'Signing out…' : 'Sign out'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <aside
        aria-label="AI Chat assistant"
        className={`flex h-full shrink-0 flex-col overflow-hidden bg-white transition-[width] duration-200 ease-out print:hidden ${
          rightOpen ? 'w-80 border-l border-[#D6E0EA]' : 'w-0 border-l-0'
        }`}
      >
        <div className="flex h-full w-80 flex-col">
          <Suspense fallback={null}>
            <AiChatPanel
              activeDocument={activeDocument}
              libraryDocuments={library.documents}
              mentionRequest={mentionRequest}
              view={chatView}
              onViewChange={setChatView}
              onCollapse={() => setRightOpen(false)}
            />
          </Suspense>
        </div>
      </aside>
    </div>
  )
}
