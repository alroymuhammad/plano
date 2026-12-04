import { useEffect, useReducer } from 'react'
import {
  WORKSPACE_LAYOUT_STORAGE_KEY,
  createWorkspaceLayoutState,
  parseStoredPaneWidths,
  resolveWorkspaceLayout,
  serializeStoredPaneWidths,
  workspaceLayoutReducer,
} from './-workspace-layout'

function readInitialViewportWidth(): number {
  if (typeof window === 'undefined') {
    return 1280
  }

  return window.innerWidth
}

function readStoredLayoutRaw(): string | null {
  if (typeof window === 'undefined') {
    return null
  }

  try {
    return window.localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY)
  } catch {
    return null
  }
}

export function useWorkspaceLayout() {
  const [state, dispatch] = useReducer(workspaceLayoutReducer, undefined, () =>
    createWorkspaceLayoutState({
      viewportWidth: readInitialViewportWidth(),
      storedWidths: parseStoredPaneWidths(readStoredLayoutRaw()),
    }),
  )

  useEffect(() => {
    function handleResize() {
      dispatch({ type: 'viewportResized', viewportWidth: window.innerWidth })
    }

    window.addEventListener('resize', handleResize)

    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        WORKSPACE_LAYOUT_STORAGE_KEY,
        serializeStoredPaneWidths({
          left: state.savedLeftWidth,
          right: state.savedRightWidth,
        }),
      )
    } catch {
      /* Ignore storage quota or privacy-mode errors. */
    }
  }, [state.savedLeftWidth, state.savedRightWidth])

  return {
    state,
    layout: resolveWorkspaceLayout(state),
    viewportWidth: state.viewportWidth,
    dispatch,
  }
}
