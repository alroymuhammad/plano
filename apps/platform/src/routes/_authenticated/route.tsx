import { Avatar, AvatarFallback } from '@plano/ui/components/avatar'
import { Badge } from '@plano/ui/components/badge'
import { Bubble, BubbleContent } from '@plano/ui/components/bubble'
import { Button } from '@plano/ui/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@plano/ui/components/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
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
import {
  Link,
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useParams,
  useRouter,
} from '@tanstack/react-router'
import {
  ArrowUp,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FileText,
  Library,
  MessageSquare,
  PlusCircle,
  Search,
} from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../modules/auth/hooks/use-auth'
import {
  DocumentsPanel,
  startNewDocument,
} from '../../modules/documents/components/documents-panel'
import {
  DocumentsSyncContext,
  useDocumentsList,
} from '../../modules/documents/hooks/use-documents-list'
import {
  WorkspaceHeaderContext,
  type WorkspaceHeader,
} from '../../modules/documents/hooks/use-workspace-header'
import type { SaveStatus } from '../../modules/documents/types'
import { FindDocumentsPanel } from '../../modules/find-documents/components/find-documents-panel'
import { useFindDocuments } from '../../modules/find-documents/hooks/use-find-documents'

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

function getEmailInitial(email: string): string {
  const trimmed = email.trim()

  if (!trimmed) {
    return 'A'
  }

  return trimmed[0].toUpperCase()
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
  const [sidebarView, setSidebarView] = useState<'menu' | 'documents' | 'find-documents'>('menu')
  const documentsList = useDocumentsList()
  const findDocuments = useFindDocuments()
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
                  className="h-9 justify-start gap-2.5 px-2.5 text-sm font-medium text-[#465A70] hover:bg-[#E2EBF3] hover:text-[#0F1E2E]"
                >
                  <Library className="size-4 text-[#5E7287]" />
                  <span className="truncate">Library</span>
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
                <ChevronsRight className="size-4" />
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
                <MessageSquare className="size-3.5" />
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
                <ChevronsRight className="size-4" />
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
                  <ArrowUp className="size-4" />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </div>
        </div>
      </aside>
    </div>
  )
}
