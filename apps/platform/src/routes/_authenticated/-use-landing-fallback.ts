import { useNavigate, useRouterState } from '@tanstack/react-router'
import { createContext, useEffect } from 'react'
import type { DocumentsListStatus } from '../../modules/documents/hooks/use-documents-list'
import {
  isLandingVisit,
  landingResolutionOf,
  readLastOpenedDocumentId,
} from '../../modules/documents/landing'
import type { AnalysisDocumentSummary } from '../../modules/documents/types'

export const LandingPendingContext = createContext(false)

export function useLandingFallback({
  documentId,
  listStatus,
  documents,
  userId,
}: {
  documentId: string | undefined
  listStatus: DocumentsListStatus
  documents: AnalysisDocumentSummary[]
  userId: string | null
}): boolean {
  const navigate = useNavigate()
  const isLanding = useRouterState({ select: (state) => isLandingVisit(state.location.state) })
  const resolution = landingResolutionOf({
    isLanding,
    documentId,
    listStatus,
    lastOpenedId: readLastOpenedDocumentId(userId),
    summaries: documents,
  })
  const redirectId = resolution.kind === 'redirect' ? resolution.documentId : null

  useEffect(() => {
    if (redirectId) {
      void navigate({
        to: '/document/$documentId',
        params: { documentId: redirectId },
        replace: true,
      })
    }
  }, [redirectId, navigate])

  return resolution.kind === 'pending' || resolution.kind === 'redirect'
}
