import { createFileRoute, redirect } from '@tanstack/react-router'
import { landingVisit, readLastOpenedDocumentId } from '../../modules/documents/landing'

export const Route = createFileRoute('/_authenticated/')({
  loader: ({ context }) => {
    const documentId = readLastOpenedDocumentId(context.auth.user?.id ?? null)

    if (documentId) {
      throw redirect({
        to: '/document/$documentId',
        params: { documentId },
        state: landingVisit(),
      })
    }

    throw redirect({ to: '/document', state: landingVisit() })
  },
})
