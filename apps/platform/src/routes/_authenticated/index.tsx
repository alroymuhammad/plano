import { createFileRoute, redirect } from '@tanstack/react-router'
import { listDocuments } from '../../modules/documents/client'
import { readLastOpenedDocumentId, resolveLanding } from '../../modules/documents/landing'
import { createWorkspaceErrorComponent } from '../-error-view'

const DocumentsIndexError = createWorkspaceErrorComponent({
  headerTitle: 'Workspace',
  title: 'Couldn’t load your documents',
  description:
    'We couldn’t load your workspace right now. You can retry, open a blank document, or sign out.',
})

export const Route = createFileRoute('/_authenticated/')({
  loader: async ({ context }) => {
    const documents = await listDocuments()
    const documentId = resolveLanding(
      readLastOpenedDocumentId(context.auth.user?.id ?? null),
      documents,
    )

    if (documentId) {
      throw redirect({ to: '/document/$documentId', params: { documentId } })
    }

    throw redirect({ to: '/document' })
  },
  errorComponent: DocumentsIndexError,
})
