import type { AuthSession } from './client'

/** Delay before each check. Check 0 is the boot check started by client.ts, so it waits for nothing. */
export const AUTH_CHECK_DELAYS_MS = [0, 500, 1000, 1500, 2000]

export type SignOutOutcome = 'none' | 'clean' | 'failed'

export type AuthState =
  | { status: 'unknown'; attempt: number }
  | { status: 'unreachable' }
  | { status: 'authenticated'; user: AuthSession['user']; session: AuthSession['session'] }
  | {
      status: 'signingOut'
      user: AuthSession['user'] | null
      session: AuthSession['session'] | null
    }
  | { status: 'anonymous'; signOutOutcome: SignOutOutcome }
  | { status: 'expired'; lastUserId: string }

export type AuthStatus = AuthState['status']

export type AuthEvent =
  | { type: 'sessionFound'; user: AuthSession['user']; session: AuthSession['session'] }
  | { type: 'sessionMissing' }
  | { type: 'sessionFailed' }
  | { type: 'retryRequested' }
  | { type: 'signedIn'; user: AuthSession['user']; session: AuthSession['session'] }
  | { type: 'signOutStarted' }
  | { type: 'signedOut'; failed?: boolean }
  | { type: 'unauthorized' }

export const initialAuthState: AuthState = { status: 'unknown', attempt: 0 }

/** The fields of better-auth's useSession result that decide an event. */
export type SessionQuery = {
  data: AuthSession | null
  error: { status?: number } | null
  isPending: boolean
  isRefetching: boolean
}

/**
 * better-auth clears `error` and keeps the old `data` when a refetch starts, so a result
 * is final only once the fetch completes. Anything earlier yields no event.
 */
export function sessionEventOf(query: SessionQuery): AuthEvent | null {
  if (query.isPending || query.isRefetching) {
    return null
  }

  if (query.error?.status === 401) {
    return { type: 'unauthorized' }
  }

  if (query.error) {
    return { type: 'sessionFailed' }
  }

  return query.data
    ? { type: 'sessionFound', user: query.data.user, session: query.data.session }
    : { type: 'sessionMissing' }
}

export function shouldInvalidateRouter(from: AuthStatus, to: AuthStatus): boolean {
  if (from === to || from === 'unknown' || from === 'unreachable') {
    return false
  }

  return to === 'authenticated' || to === 'expired' || to === 'anonymous'
}

export function unauthenticatedRedirectSearch(
  state: AuthState,
  locationHref: string,
): { redirect?: string; notice?: 'expired' | 'signout-error' } {
  if (state.status === 'expired') {
    return { redirect: locationHref, notice: 'expired' }
  }

  if (state.status === 'anonymous') {
    if (state.signOutOutcome === 'failed') {
      return { notice: 'signout-error' }
    }

    if (state.signOutOutcome === 'clean') {
      return {}
    }
  }

  return { redirect: locationHref }
}

export function authReducer(state: AuthState, event: AuthEvent): AuthState {
  switch (state.status) {
    case 'unknown':
      return reduceUnknown(state, event)
    case 'unreachable':
      return event.type === 'retryRequested' ? { status: 'unknown', attempt: 0 } : state
    case 'authenticated':
      return reduceAuthenticated(state, event)
    case 'signingOut':
      return event.type === 'signedOut' ? signedOutState(event) : state
    case 'anonymous':
      return reduceAnonymous(state, event)
    case 'expired':
      return reduceExpired(state, event)
  }
}

function reduceUnknown(
  state: Extract<AuthState, { status: 'unknown' }>,
  event: AuthEvent,
): AuthState {
  switch (event.type) {
    case 'sessionFound':
      return signedInState(event)
    case 'sessionMissing':
      return { status: 'anonymous', signOutOutcome: 'none' }
    case 'sessionFailed':
    case 'unauthorized':
      return nextCheckState(state.attempt + 1)
    default:
      return state
  }
}

function nextCheckState(attempt: number): AuthState {
  if (attempt < AUTH_CHECK_DELAYS_MS.length) {
    return { status: 'unknown', attempt }
  }

  return { status: 'unreachable' }
}

function reduceAuthenticated(
  state: Extract<AuthState, { status: 'authenticated' }>,
  event: AuthEvent,
): AuthState {
  switch (event.type) {
    case 'sessionMissing':
    case 'unauthorized':
      return { status: 'expired', lastUserId: state.user.id }
    case 'sessionFound':
      return event.user.id === state.user.id
        ? state
        : { status: 'expired', lastUserId: state.user.id }
    case 'signedIn':
      return event.user.id === state.user.id && event.session.id === state.session.id
        ? state
        : signedInState(event)
    case 'signOutStarted':
      return { status: 'signingOut', user: state.user, session: state.session }
    case 'signedOut':
      return signedOutState(event)
    default:
      return state
  }
}

function reduceAnonymous(
  state: Extract<AuthState, { status: 'anonymous' }>,
  event: AuthEvent,
): AuthState {
  switch (event.type) {
    case 'signedIn':
      return signedInState(event)
    case 'sessionFound':
      return state.signOutOutcome === 'failed' ? state : signedInState(event)
    default:
      return state
  }
}

function reduceExpired(state: AuthState, event: AuthEvent): AuthState {
  switch (event.type) {
    case 'signedIn':
    case 'sessionFound':
      return signedInState(event)
    case 'signOutStarted':
      return { status: 'signingOut', user: null, session: null }
    case 'signedOut':
      return signedOutState(event)
    default:
      return state
  }
}

function signedInState(event: {
  user: AuthSession['user']
  session: AuthSession['session']
}): AuthState {
  return { status: 'authenticated', user: event.user, session: event.session }
}

function signedOutState(event: { failed?: boolean }): AuthState {
  return { status: 'anonymous', signOutOutcome: event.failed ? 'failed' : 'clean' }
}
