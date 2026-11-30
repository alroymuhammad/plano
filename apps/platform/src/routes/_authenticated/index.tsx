import { createFileRoute, redirect } from '@tanstack/react-router'
import { listDocuments } from '../../modules/documents/client'
import { createWorkspaceErrorComponent } from '../-error-view'

const DocumentsIndexError = createWorkspaceErrorComponent({
  headerTitle: 'Workspace',
  title: 'Couldn’t load your documents',
  description:
    'We couldn’t load your workspace right now. You can retry, open a blank document, or sign out.',
})

export const Route = createFileRoute('/_authenticated/')({
  loader: async () => {
    const [latest] = await listDocuments()

    if (latest) {
      throw redirect({ to: '/document/$documentId', params: { documentId: latest.id } })
    }

    throw redirect({ to: '/document' })
  },
  errorComponent: DocumentsIndexError,
})
