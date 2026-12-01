import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { clearUserStorage } from '../../../lib/user-storage'
import { authClient } from '../client'
import { AuthContext } from '../hooks/use-auth'
import type { AuthContextValue } from '../hooks/use-auth'

const SIGN_OUT_UNREACHABLE = 'Unable to reach the server to sign out'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data, isPending, refetch } = authClient.useSession()
  const [clearedSessionId, setClearedSessionId] = useState<string | null>(null)
  const commitWaiters = useRef<Array<() => void>>([])
  const [commitCount, setCommitCount] = useState(0)

  useEffect(() => {
    const waiters = commitWaiters.current
    commitWaiters.current = []
    waiters.forEach((resolve) => resolve())
  }, [commitCount])

  const flushCommit = useCallback(
    () =>
      new Promise<void>((resolve) => {
        commitWaiters.current.push(resolve)
        setCommitCount((count) => count + 1)
      }),
    [],
  )

  const syncSession = useCallback(async () => {
    await refetch()
    await flushCommit()
  }, [refetch, flushCommit])

  const currentSessionId = data?.session.id ?? null

  const clearSession = useCallback(async () => {
    clearUserStorage()
    setClearedSessionId(currentSessionId)
    await flushCommit()
  }, [currentSessionId, flushCommit])

  const signIn = useCallback<AuthContextValue['signIn']>(
    async (input) => {
      const { error } = await authClient.signIn.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (error) {
        return { error: error.message ?? 'Unable to sign in' }
      }

      setClearedSessionId(null)
      await syncSession()
      return {}
    },
    [syncSession],
  )

  const signUp = useCallback<AuthContextValue['signUp']>(
    async (input) => {
      const { error } = await authClient.signUp.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (error) {
        return { error: error.message ?? 'Unable to create account' }
      }

      setClearedSessionId(null)
      await syncSession()
      return {}
    },
    [syncSession],
  )

  const signOut = useCallback<AuthContextValue['signOut']>(async () => {
    let serverError: string | undefined

    try {
      const { error } = await authClient.signOut({ fetchOptions: { disableSignal: true } })

      if (error) {
        serverError = error.message ?? SIGN_OUT_UNREACHABLE
      }
    } catch {
      serverError = SIGN_OUT_UNREACHABLE
    }

    clearUserStorage()
    setClearedSessionId(currentSessionId)

    try {
      await refetch()
    } catch {
      serverError ??= SIGN_OUT_UNREACHABLE
    }

    await flushCommit()

    if (serverError) {
      return { error: serverError }
    }

    return {}
  }, [currentSessionId, refetch, flushCommit])

  const activeSession = data && data.session.id !== clearedSessionId ? data : null

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: activeSession !== null,
      isLoading: isPending,
      user: activeSession?.user ?? null,
      session: activeSession?.session ?? null,
      signIn,
      signUp,
      signOut,
      clearSession,
    }),
    [activeSession, isPending, signIn, signUp, signOut, clearSession],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
