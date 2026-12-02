import { Button } from '@plano/ui/components/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@plano/ui/components/empty'
import { Link, createFileRoute, notFound, redirect } from '@tanstack/react-router'
import { getDocument } from '../../../modules/documents/client'
import {
  isLandingVisit,
  landingVisit,
  writeLastOpenedDocumentId,
} from '../../../modules/documents/landing'
import { useWorkspaceHeader } from '../-workspace-header'
import { createWorkspaceErrorComponent } from '../../-error-view'

const DocumentLoadError = createWorkspaceErrorComponent({
  headerTitle: 'Couldn’t load document',
  title: 'Couldn’t load this document',
  description:
    'We couldn’t open this document right now. You can retry, open a blank document, or sign out.',
})

export const Route = createFileRoute('/_authenticated/document/$documentId')({
  loader: async ({ context, params, location }) => {
    const document = await getDocument(params.documentId)

    if (!document) {
      if (isLandingVisit(location.state)) {
        throw redirect({ to: '/document', state: landingVisit() })
      }

      throw notFound()
    }

    writeLastOpenedDocumentId(context.auth.user?.id ?? null, document.id)

    return document
  },
  gcTime: 0,
  errorComponent: DocumentLoadError,
  notFoundComponent: DocumentNotFound,
})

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
