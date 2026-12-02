import type { AuthSession } from './client'

export const AUTH_CHECK_DELAYS_MS = [0, 500, 1000, 1500, 2000]

export type AuthState =
  | { status: 'unknown'; attempt: number }
  | { status: 'unreachable' }
  | { status: 'authenticated'; user: AuthSession['user']; session: AuthSession['session'] }
  | { status: 'anonymous' }
  | { status: 'expired' }

export type AuthStatus = AuthState['status']

export type AuthEvent =
  | { type: 'sessionFound'; user: AuthSession['user']; session: AuthSession['session'] }
  | { type: 'sessionMissing' }
  | { type: 'sessionFailed' }
  | { type: 'retryRequested' }
  | { type: 'signedIn'; user: AuthSession['user']; session: AuthSession['session'] }
  | { type: 'signedOut' }
  | { type: 'unauthorized' }

export const initialAuthState: AuthState = { status: 'unknown', attempt: 0 }

export function authReducer(state: AuthState, event: AuthEvent): AuthState {
  switch (state.status) {
    case 'unknown':
      return reduceUnknown(state, event)
    case 'unreachable':
      return event.type === 'retryRequested' ? { status: 'unknown', attempt: 0 } : state
    case 'authenticated':
      return reduceAuthenticated(state, event)
    case 'anonymous':
      return event.type === 'signedIn' || event.type === 'sessionFound'
        ? signedInState(event)
        : state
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
      return { status: 'anonymous' }
    case 'sessionFailed':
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
      return { status: 'expired' }
    case 'sessionFound':
      return event.user.id === state.user.id ? state : { status: 'expired' }
    case 'signedOut':
      return { status: 'anonymous' }
    default:
      return state
  }
}

function reduceExpired(state: AuthState, event: AuthEvent): AuthState {
  switch (event.type) {
    case 'signedIn':
    case 'sessionFound':
      return signedInState(event)
    case 'signedOut':
      return { status: 'anonymous' }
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
