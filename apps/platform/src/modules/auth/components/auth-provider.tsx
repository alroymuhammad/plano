import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { flushSync } from 'react-dom'
import { clearUserStorage } from '../../../lib/user-storage'
import { authClient } from '../client'
import { AuthContext } from '../hooks/use-auth'
import type { AuthContextValue, AuthResult } from '../hooks/use-auth'
import {
  AUTH_CHECK_DELAYS_MS,
  authReducer,
  initialAuthState,
  sessionEventOf,
  type AuthEvent,
} from '../state'

const SIGN_OUT_UNREACHABLE = 'Unable to reach the server to sign out'
const SIGN_IN_UNREACHABLE = 'Couldn’t reach Plano. Check your connection and try again.'
const SIGNED_IN_CHANNEL = 'plano.auth.signed-in'

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState)
  const { data, error, isPending, isRefetching, refetch } = authClient.useSession()
  const retryAttempt = state.status === 'unknown' && state.attempt > 0 ? state.attempt : null
  const signedInChannel = useRef<BroadcastChannel | null>(null)
  const signOutInFlight = useRef<Promise<AuthResult> | null>(null)

  useEffect(() => {
    const event = sessionEventOf({ data, error, isPending, isRefetching })

    if (event) {
      dispatch(event)
    }
  }, [data, error, isPending, isRefetching])

  useEffect(() => {
    if (retryAttempt === null) {
      return
    }

    const timer = window.setTimeout(() => void refetch(), AUTH_CHECK_DELAYS_MS[retryAttempt])

    return () => window.clearTimeout(timer)
  }, [retryAttempt, refetch])

  useEffect(() => {
    const channel = new BroadcastChannel(SIGNED_IN_CHANNEL)
    channel.onmessage = () => authClient.$store.notify('$sessionSignal')
    signedInChannel.current = channel

    return () => channel.close()
  }, [])

  const commit = useCallback((event: AuthEvent) => flushSync(() => dispatch(event)), [])

  const adoptSession = useCallback(async (): Promise<AuthResult> => {
    try {
      await refetch()
    } catch {
      return { error: SIGN_IN_UNREACHABLE }
    }

    const next = authClient.$store.atoms.session.get()

    if (next.isPending || next.isRefetching || next.error || !next.data?.session) {
      return { error: SIGN_IN_UNREACHABLE }
    }

    commit({ type: 'signedIn', user: next.data.user, session: next.data.session })
    signedInChannel.current?.postMessage('signedIn')
    return {}
  }, [commit, refetch])

  const signIn = useCallback<AuthContextValue['signIn']>(
    async (input) => {
      const { error: signInError } = await authClient.signIn.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (signInError) {
        return { error: signInError.message ?? 'Unable to sign in' }
      }

      return adoptSession()
    },
    [adoptSession],
  )

  const signUp = useCallback<AuthContextValue['signUp']>(
    async (input) => {
      const { error: signUpError } = await authClient.signUp.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (signUpError) {
        return { error: signUpError.message ?? 'Unable to create account' }
      }

      return adoptSession()
    },
    [adoptSession],
  )

  const signOut = useCallback<AuthContextValue['signOut']>(() => {
    if (signOutInFlight.current) {
      return signOutInFlight.current
    }

    const run = (async (): Promise<AuthResult> => {
      commit({ type: 'signOutStarted' })

      let serverError: string | undefined

      try {
        const { error: signOutError } = await authClient.signOut()

        if (signOutError) {
          serverError = signOutError.message ?? SIGN_OUT_UNREACHABLE
        }
      } catch {
        serverError = SIGN_OUT_UNREACHABLE
      }

      clearUserStorage()

      if (!serverError) {
        void refetch()
      }

      commit({ type: 'signedOut', failed: Boolean(serverError) })

      if (serverError) {
        return { error: serverError }
      }

      return {}
    })().finally(() => {
      signOutInFlight.current = null
    })

    signOutInFlight.current = run
    return run
  }, [commit, refetch])

  const expire = useCallback(() => commit({ type: 'unauthorized' }), [commit])
  const retry = useCallback(() => {
    dispatch({ type: 'retryRequested' })
    void refetch()
  }, [refetch])

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      status: state.status,
      isAuthenticated: state.status === 'authenticated' || state.status === 'signingOut',
      user: state.status === 'authenticated' || state.status === 'signingOut' ? state.user : null,
      userId: state.status === 'authenticated' ? state.user.id : null,
      expiredUserId: state.status === 'expired' ? state.lastUserId : null,
      session:
        state.status === 'authenticated' || state.status === 'signingOut' ? state.session : null,
      signIn,
      signUp,
      signOut,
      expire,
      retry,
    }),
    [state, signIn, signUp, signOut, expire, retry],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
