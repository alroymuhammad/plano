import { createFileRoute, useNavigate, useRouterState } from '@tanstack/react-router'
import { DocumentEditor } from '../../../modules/documents/components/document-editor'
import { useActiveDocument } from '../../../modules/documents/hooks/use-active-document'
import { useDocumentDraft } from '../../../modules/documents/hooks/use-document-draft'
import { useWorkspaceHeader } from '../../../modules/documents/hooks/use-workspace-header'

export const Route = createFileRoute('/_authenticated/document/')({
  component: NewDocumentRoute,
})

function NewDocumentRoute() {
  const visit = useRouterState({ select: (state) => state.resolvedLocation?.state.__TSR_key })

  return <NewDocument key={visit} draftKey={visit ?? 'new'} />
}

function NewDocument({ draftKey }: { draftKey: string }) {
  const navigate = useNavigate()
  const draft = useDocumentDraft({
    document: null,
    activeKey: draftKey,
    onCreated: (document) =>
      navigate({
        to: '/document/$documentId',
        params: { documentId: document.id },
        replace: true,
      }),
  })

  useWorkspaceHeader(draft.title, draft.status)
  useActiveDocument({
    key: draftKey,
    title: draft.title,
    getContext: draft.getContext,
    appendContent: draft.appendContent,
  })

  return (
    <DocumentEditor
      title={draft.title}
      content={draft.content}
      hint="Add a title to save this document"
      onTitleChange={draft.changeTitle}
      onContentChange={draft.changeContent}
      onTitleCommit={draft.commitTitle}
    />
  )
}
