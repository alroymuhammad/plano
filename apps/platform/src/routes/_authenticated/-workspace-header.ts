import { createContext, useContext, useEffect } from 'react'
import type { SaveStatus } from '../../modules/documents/types'

export type WorkspaceHeader = {
  title: string
  status: SaveStatus
}

export const WorkspaceHeaderContext = createContext<(header: WorkspaceHeader) => void>(() => {})

export function useWorkspaceHeader(title: string, status: SaveStatus) {
  const setHeader = useContext(WorkspaceHeaderContext)

  useEffect(() => {
    setHeader({ title, status })
  }, [setHeader, title, status])
}
