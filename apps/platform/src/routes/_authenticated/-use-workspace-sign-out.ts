import { useCallback, useRef, useState } from 'react'
import type { ActiveDocument } from '../../modules/documents/hooks/use-active-document'

export type WorkspaceSignOutPhase = 'idle' | 'flushing' | 'confirming' | 'signingOut'

type SignOutState = {
  phase: WorkspaceSignOutPhase
  fromConfirm: boolean
}

const initialState: SignOutState = { phase: 'idle', fromConfirm: false }

export function useWorkspaceSignOut({
  activeDocument,
  signOut,
}: {
  activeDocument: ActiveDocument | null
  signOut: () => Promise<void>
}) {
  const [state, setState] = useState<SignOutState>(initialState)
  const phaseRef = useRef<WorkspaceSignOutPhase>('idle')

  const transition = useCallback((phase: WorkspaceSignOutPhase, fromConfirm = false) => {
    phaseRef.current = phase
    setState({ phase, fromConfirm })
  }, [])

  const requestSignOut = useCallback(async () => {
    if (phaseRef.current !== 'idle') {
      return
    }

    transition('flushing')

    const saved = (await activeDocument?.flush()) ?? true

    if (saved) {
      transition('signingOut')

      try {
        await signOut()
      } finally {
        transition('idle')
      }

      return
    }

    transition('confirming', true)
  }, [activeDocument, signOut, transition])

  const confirmSignOut = useCallback(async () => {
    if (phaseRef.current !== 'confirming') {
      return
    }

    transition('signingOut', true)

    try {
      await signOut()
    } finally {
      transition('idle')
    }
  }, [signOut, transition])

  const cancelSignOut = useCallback(() => {
    if (phaseRef.current !== 'confirming') {
      return
    }

    transition('idle')
  }, [transition])

  return {
    busy: state.phase === 'flushing' || state.phase === 'signingOut',
    confirmOpen:
      state.phase === 'confirming' || (state.phase === 'signingOut' && state.fromConfirm),
    requestSignOut,
    confirmSignOut,
    cancelSignOut,
  }
}
