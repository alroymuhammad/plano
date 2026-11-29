import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authClient } from '../client'
import { AuthContext } from '../hooks/use-auth'
import type { AuthContextValue } from '../hooks/use-auth'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { data, isPending, refetch } = authClient.useSession()
  const commitWaiters = useRef<Array<() => void>>([])
  const [commitCount, setCommitCount] = useState(0)

  useEffect(() => {
    const waiters = commitWaiters.current
    commitWaiters.current = []
    waiters.forEach((resolve) => resolve())
  }, [commitCount])

  const syncSession = useCallback(async () => {
    await refetch()
    await new Promise<void>((resolve) => {
      commitWaiters.current.push(resolve)
      setCommitCount((count) => count + 1)
    })
  }, [refetch])

  const signIn = useCallback<AuthContextValue['signIn']>(
    async (input) => {
      const { error } = await authClient.signIn.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (error) {
        return { error: error.message ?? 'Unable to sign in' }
      }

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

      await syncSession()
      return {}
    },
    [syncSession],
  )

  const signOut = useCallback(async () => {
    await authClient.signOut({ fetchOptions: { disableSignal: true } })
    await syncSession()
  }, [syncSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthenticated: data !== null,
      isLoading: isPending,
      user: data?.user ?? null,
      session: data?.session ?? null,
      signIn,
      signUp,
      signOut,
    }),
    [data, isPending, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
