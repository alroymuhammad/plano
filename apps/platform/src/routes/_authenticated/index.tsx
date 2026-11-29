import { createFileRoute, redirect } from '@tanstack/react-router'
import { listDocuments } from '../../modules/documents/client'

export const Route = createFileRoute('/_authenticated/')({
  loader: async () => {
    const [latest] = await listDocuments()

    if (latest) {
      throw redirect({ to: '/document/$documentId', params: { documentId: latest.id } })
    }

    throw redirect({ to: '/document' })
  },
})
