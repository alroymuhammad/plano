import { Button } from '@plano/ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@plano/ui/components/empty'
import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { getDocument } from '../../../modules/documents/client'
import { DocumentEditor } from '../../../modules/documents/components/document-editor'
import { useActiveDocument } from '../../../modules/documents/hooks/use-active-document'
import {
  takeCreatedDocument,
  useDocumentDraft,
  type OpenedDocument,
} from '../../../modules/documents/hooks/use-document-draft'
import { useWorkspaceHeader } from '../../../modules/documents/hooks/use-workspace-header'
import { createWorkspaceErrorComponent } from '../../-error-view'

const DocumentLoadError = createWorkspaceErrorComponent({
  headerTitle: 'Couldn’t load document',
  title: 'Couldn’t load this document',
  description:
    'We couldn’t open this document right now. You can retry, open a blank document, or sign out.',
})

export const Route = createFileRoute('/_authenticated/document/$documentId')({
  loader: async ({ params }): Promise<OpenedDocument> => {
    const created = takeCreatedDocument(params.documentId)

    if (created) {
      return created
    }

    const document = await getDocument(params.documentId)

    if (!document) {
      throw notFound()
    }

    return { document }
  },
  gcTime: 0,
  component: OpenDocument,
  errorComponent: DocumentLoadError,
  notFoundComponent: DocumentNotFound,
})

function OpenDocument() {
  const { document, draft, activeKey } = Route.useLoaderData()

  return <SavedDocument key={document.id} document={document} draft={draft} activeKey={activeKey} />
}

function SavedDocument({ document, draft, activeKey }: OpenedDocument) {
  const editor = useDocumentDraft({ document, draft })

  useWorkspaceHeader(editor.title, editor.status)
  useActiveDocument({
    key: activeKey ?? document.id,
    title: editor.title,
    getContext: editor.getContext,
    appendContent: editor.appendContent,
  })

  return (
    <DocumentEditor
      title={editor.title}
      content={editor.content}
      hint="Changes save automatically"
      onTitleChange={editor.changeTitle}
      onContentChange={editor.changeContent}
      onTitleCommit={editor.commitTitle}
      continueFocus={draft !== undefined}
    />
  )
}

function DocumentNotFound() {
  useWorkspaceHeader('Document not found', 'idle')

  return (
    <Empty className="min-h-[calc(100dvh-3rem)]">
      <EmptyHeader>
        <EmptyTitle className="text-[#0F1E2E]">Document not found</EmptyTitle>
        <EmptyDescription className="text-[#5E7287]">
          This document doesn’t exist or isn’t yours to open.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild className="bg-[#1B3B5C] text-white hover:bg-[#142D47]">
          <Link to="/document">Start a new document</Link>
        </Button>
      </EmptyContent>
    </Empty>
  )
}
