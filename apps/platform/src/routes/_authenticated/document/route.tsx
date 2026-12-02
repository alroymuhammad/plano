import { Spinner } from '@plano/ui/components/spinner'
import {
  Outlet,
  createFileRoute,
  useMatch,
  useNavigate,
  useParams,
  useRouterState,
} from '@tanstack/react-router'
import { useContext, useState } from 'react'
import { useAuth } from '../../../modules/auth/hooks/use-auth'
import { DocumentEditor } from '../../../modules/documents/components/document-editor'
import { useActiveDocument } from '../../../modules/documents/hooks/use-active-document'
import { useDocumentDraft } from '../../../modules/documents/hooks/use-document-draft'
import { LandingPendingContext } from '../-use-landing-fallback'
import { WorkspaceEditorContext, useWorkspaceHeader } from '../-workspace-header'
import type { AnalysisDocument } from '../../../modules/documents/types'

export const Route = createFileRoute('/_authenticated/document')({
  component: DocumentWorkspace,
})

function DocumentWorkspace() {
  const { documentId } = useParams({ strict: false })
  const visit = useRouterState({ select: (state) => state.resolvedLocation?.state.__TSR_key })
  const opened = useMatch({ from: '/_authenticated/document/$documentId', shouldThrow: false })
  const landingPending = useContext(LandingPendingContext)
  const [created, setCreated] = useState<{ key: string; id: string } | null>(null)
  const document = opened?.status === 'success' ? opened.loaderData : undefined
  const awaitingCreatedRoute = documentId === undefined && (visit ?? 'new') === created?.key
  const matchesCreated = created !== null && (created.id === documentId || awaitingCreatedRoute)

  if (created && !matchesCreated) {
    setCreated(null)
  }

  if (landingPending) {
    return (
      <div className="flex min-h-[calc(100dvh-3rem)] items-center justify-center text-[#1B3B5C]">
        <Spinner className="size-5" />
      </div>
    )
  }

  const sessionKey =
    created && created.id === documentId ? created.key : (documentId ?? visit ?? 'new')

  return (
    <>
      {(documentId === undefined || document) && (
        <DocumentSession
          key={sessionKey}
          sessionKey={sessionKey}
          document={document ?? null}
          onCreated={(createdDocument) => setCreated({ key: sessionKey, id: createdDocument.id })}
        />
      )}
      <Outlet />
    </>
  )
}

function DocumentSession({
  sessionKey,
  document,
  onCreated,
}: {
  sessionKey: string
  document: AnalysisDocument | null
  onCreated: (document: AnalysisDocument) => void
}) {
  const navigate = useNavigate()
  const auth = useAuth()
  const { setEditor, setTitleFocused } = useContext(WorkspaceEditorContext)
  const editor = useDocumentDraft({
    document,
    userId: auth.userId,
    expiredUserId: auth.expiredUserId,
    canSaveOnDetach: auth.status === 'authenticated',
    onCreated: (createdDocument) => {
      onCreated(createdDocument)
      void navigate({
        to: '/document/$documentId',
        params: { documentId: createdDocument.id },
        replace: true,
      })
    },
  })

  useWorkspaceHeader(editor.title, editor.status)
  useActiveDocument({
    key: sessionKey,
    title: editor.title,
    getContext: editor.getContext,
    appendContent: editor.appendContent,
    flush: editor.flush,
  })

  return (
    <DocumentEditor
      title={editor.title}
      content={editor.content}
      hint={document ? 'Changes save automatically' : 'Add a title to save this document'}
      onTitleChange={editor.changeTitle}
      onContentChange={editor.changeContent}
      onTitleCommit={editor.commitTitle}
      onTitleFocusChange={setTitleFocused}
      onEditor={setEditor}
    />
  )
}
