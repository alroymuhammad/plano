import type { Editor } from '@tiptap/react'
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

/** Lets the open document hand its editor and title focus up to the top bar, which owns the formatting controls. */
export type WorkspaceEditorControls = {
  setEditor: (editor: Editor | null) => void
  setTitleFocused: (focused: boolean) => void
}

export const WorkspaceEditorContext = createContext<WorkspaceEditorControls>({
  setEditor: () => {},
  setTitleFocused: () => {},
})
