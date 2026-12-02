import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { flushSync } from 'react-dom'
import { clearUserStorage } from '../../../lib/user-storage'
import { authClient } from '../client'
import { AuthContext } from '../hooks/use-auth'
import type { AuthContextValue, AuthResult } from '../hooks/use-auth'
import { AUTH_CHECK_DELAYS_MS, authReducer, initialAuthState, type AuthEvent } from '../state'

const SIGN_OUT_UNREACHABLE = 'Unable to reach the server to sign out'
const SIGN_IN_UNREACHABLE = 'Couldn’t reach Plano. Check your connection and try again.'
const SIGNED_IN_CHANNEL = 'plano.auth.signed-in'

async function checkSession(): Promise<AuthEvent> {
  try {
    const { data, error } = await authClient.getSession()

    if (error) {
      return { type: 'sessionFailed' }
    }

    if (!data?.session) {
      return { type: 'sessionMissing' }
    }

    return { type: 'sessionFound', user: data.user, session: data.session }
  } catch {
    return { type: 'sessionFailed' }
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState)
  const checkAttempt = state.status === 'unknown' ? state.attempt : null
  const settled = state.status !== 'unknown' && state.status !== 'unreachable'
  const { data, error, isPending } = authClient.useSession()
  const signedInChannel = useRef<BroadcastChannel | null>(null)

  useEffect(() => {
    if (checkAttempt === null) {
      return
    }

    let cancelled = false
    const timer = window.setTimeout(() => {
      void checkSession().then((event) => {
        if (!cancelled) {
          dispatch(event)
        }
      })
    }, AUTH_CHECK_DELAYS_MS[checkAttempt])

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [checkAttempt])

  useEffect(() => {
    if (!settled || isPending) {
      return
    }

    if (error?.status === 401) {
      dispatch({ type: 'unauthorized' })
    }

    if (!error) {
      dispatch(
        data
          ? { type: 'sessionFound', user: data.user, session: data.session }
          : { type: 'sessionMissing' },
      )
    }
  }, [settled, isPending, error, data])

  useEffect(() => {
    const channel = new BroadcastChannel(SIGNED_IN_CHANNEL)
    channel.onmessage = () => authClient.$store.notify('$sessionSignal')
    signedInChannel.current = channel

    return () => channel.close()
  }, [])

  const commit = useCallback((event: AuthEvent) => flushSync(() => dispatch(event)), [])

  const adoptSession = useCallback(async (): Promise<AuthResult> => {
    const event = await checkSession()

    if (event.type !== 'sessionFound') {
      return { error: SIGN_IN_UNREACHABLE }
    }

    commit({ type: 'signedIn', user: event.user, session: event.session })
    signedInChannel.current?.postMessage('signedIn')
    return {}
  }, [commit])

  const signIn = useCallback<AuthContextValue['signIn']>(
    async (input) => {
      const { error } = await authClient.signIn.email({
        ...input,
        fetchOptions: { disableSignal: true },
      })

      if (error) {
        return { error: error.message ?? 'Unable to sign in' }
      }

      return adoptSession()
    },
    [adoptSession],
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

      return adoptSession()
    },
    [adoptSession],
  )

  const signOut = useCallback<AuthContextValue['signOut']>(async () => {
    let serverError: string | undefined

    try {
      const { error } = await authClient.signOut()

      if (error) {
        serverError = error.message ?? SIGN_OUT_UNREACHABLE
      }
    } catch {
      serverError = SIGN_OUT_UNREACHABLE
    }

    clearUserStorage()
    commit({ type: 'signedOut' })

    if (serverError) {
      return { error: serverError }
    }

    return {}
  }, [commit])

  const expire = useCallback(() => commit({ type: 'unauthorized' }), [commit])
  const retry = useCallback(() => dispatch({ type: 'retryRequested' }), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status: state.status,
      isAuthenticated: state.status === 'authenticated',
      user: state.status === 'authenticated' ? state.user : null,
      session: state.status === 'authenticated' ? state.session : null,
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
