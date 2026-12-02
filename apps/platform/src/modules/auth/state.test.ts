import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { AuthSession } from './client'
import {
  AUTH_CHECK_DELAYS_MS,
  authReducer,
  initialAuthState,
  sessionEventOf,
  shouldInvalidateRouter,
  unauthenticatedRedirectSearch,
  type AuthEvent,
  type AuthState,
  type SessionQuery,
} from './state'

const user = { id: 'user-1', email: 'analyst@example.com' } as AuthSession['user']
const session = { id: 'session-1', userId: 'user-1' } as AuthSession['session']
const found: AuthEvent = { type: 'sessionFound', user, session }
const authenticated: AuthState = { status: 'authenticated', user, session }
const anonymousNone: AuthState = { status: 'anonymous', signOutOutcome: 'none' }
const anonymousClean: AuthState = { status: 'anonymous', signOutOutcome: 'clean' }
const anonymousFailed: AuthState = { status: 'anonymous', signOutOutcome: 'failed' }
const expiredUser1: AuthState = { status: 'expired', lastUserId: 'user-1' }

function run(state: AuthState, events: AuthEvent[]): AuthState {
  return events.reduce(authReducer, state)
}

function failChecksFrom(state: AuthState, count: number): AuthState {
  return run(
    state,
    Array.from({ length: count }, () => ({ type: 'sessionFailed' }) as const),
  )
}

describe('authReducer: boot check', () => {
  it('starts unknown with no retries used', () => {
    assert.deepEqual(initialAuthState, { status: 'unknown', attempt: 0 })
  })

  it('a failed check from unknown is never anonymous', () => {
    const state = failChecksFrom(initialAuthState, 1)

    assert.equal(state.status, 'unknown')
    assert.notEqual(state.status, 'anonymous')
  })

  it('a 401 while checking is a failed check, so the boot retries instead of stalling', () => {
    assert.deepEqual(run(initialAuthState, [{ type: 'unauthorized' }]), {
      status: 'unknown',
      attempt: 1,
    })
  })

  it('stays unknown through failures until the retry budget is spent, then is unreachable', () => {
    const attempts = AUTH_CHECK_DELAYS_MS.length

    assert.deepEqual(failChecksFrom(initialAuthState, attempts - 1).status, 'unknown')
    assert.deepEqual(failChecksFrom(initialAuthState, attempts), { status: 'unreachable' })
  })

  it('a successful check with no session is the only way to anonymous', () => {
    assert.deepEqual(run(initialAuthState, [{ type: 'sessionMissing' }]), anonymousNone)
  })

  it('a successful check with a session is authenticated, even after earlier failures', () => {
    const state = run(initialAuthState, [
      { type: 'sessionFailed' },
      { type: 'sessionFailed' },
      found,
    ])

    assert.deepEqual(state, authenticated)
  })

  it('recovers within the retry budget without signing the Analyst out', () => {
    const state = run(initialAuthState, [{ type: 'sessionFailed' }, found])

    assert.equal(state.status, 'authenticated')
  })
})

describe('authReducer: retry', () => {
  it('retry from unreachable starts a fresh check', () => {
    const state = run(initialAuthState, [
      ...Array.from(
        { length: AUTH_CHECK_DELAYS_MS.length },
        () => ({ type: 'sessionFailed' }) as const,
      ),
      { type: 'retryRequested' },
    ])

    assert.deepEqual(state, { status: 'unknown', attempt: 0 })
  })
})

describe('authReducer: authenticated', () => {
  it('a background "no session" moves to expired with lastUserId, not anonymous', () => {
    assert.deepEqual(run(authenticated, [{ type: 'sessionMissing' }]), expiredUser1)
  })

  it('a background failed check keeps the Analyst authenticated', () => {
    assert.deepEqual(run(authenticated, [{ type: 'sessionFailed' }]), authenticated)
  })

  it('an unauthorized response moves to expired with lastUserId', () => {
    assert.deepEqual(run(authenticated, [{ type: 'unauthorized' }]), expiredUser1)
  })

  it('sign-out moves to anonymous', () => {
    assert.deepEqual(run(authenticated, [{ type: 'signedOut' }]), anonymousClean)
    assert.deepEqual(run(authenticated, [{ type: 'signedOut', failed: true }]), anonymousFailed)
  })
})

describe('authReducer: signingOut', () => {
  it('enters signingOut and ignores unauthorized, missing, failed, or found results until signedOut', () => {
    const signingOut = authReducer(authenticated, { type: 'signOutStarted' })

    assert.deepEqual(signingOut, { status: 'signingOut', user, session })

    const ignoredEvents: AuthEvent[] = [
      { type: 'unauthorized' },
      { type: 'sessionMissing' },
      { type: 'sessionFailed' },
      found,
      { type: 'signedIn', user, session },
      { type: 'signOutStarted' },
      { type: 'retryRequested' },
    ]

    for (const event of ignoredEvents) {
      assert.equal(authReducer(signingOut, event), signingOut, `signingOut + ${event.type}`)
    }

    assert.deepEqual(authReducer(signingOut, { type: 'signedOut' }), anonymousClean)
    assert.deepEqual(authReducer(signingOut, { type: 'signedOut', failed: true }), anonymousFailed)
  })
})

describe('authReducer: background session results', () => {
  it('a session found while anonymous (signed in in another tab) is authenticated', () => {
    assert.deepEqual(run(anonymousNone, [found]), authenticated)
    assert.deepEqual(run(anonymousClean, [found]), authenticated)
  })

  it('a session found while anonymous after a failed sign-out is ignored', () => {
    assert.equal(authReducer(anonymousFailed, found), anonymousFailed)
    assert.deepEqual(
      authReducer(anonymousFailed, { type: 'signedIn', user, session }),
      authenticated,
    )
  })

  it('a session found while expired is authenticated', () => {
    assert.deepEqual(run(expiredUser1, [found]), authenticated)
  })

  it('a session found for the same user keeps the Analyst authenticated', () => {
    const newSession = { id: 'session-2', userId: 'user-1' } as AuthSession['session']
    const state = run(authenticated, [{ type: 'sessionFound', user, session: newSession }])

    assert.equal(state.status, 'authenticated')
  })

  it('a session found for a different user moves to expired with the previous lastUserId', () => {
    const otherUser = { id: 'user-2', email: 'other@example.com' } as AuthSession['user']
    const otherSession = { id: 'session-3', userId: 'user-2' } as AuthSession['session']

    assert.deepEqual(
      run(authenticated, [{ type: 'sessionFound', user: otherUser, session: otherSession }]),
      expiredUser1,
    )
  })
})

describe('authReducer: signing in and out', () => {
  it('signed in from anonymous or expired is authenticated', () => {
    const signedIn: AuthEvent = { type: 'signedIn', user, session }

    assert.deepEqual(run(anonymousNone, [signedIn]), authenticated)
    assert.deepEqual(run(expiredUser1, [signedIn]), authenticated)
  })

  it('signed out from expired is anonymous', () => {
    assert.deepEqual(run(expiredUser1, [{ type: 'signedOut' }]), anonymousClean)
    assert.deepEqual(
      run(expiredUser1, [{ type: 'signOutStarted' }, { type: 'signedOut', failed: true }]),
      anonymousFailed,
    )
  })
})

describe('authReducer: illegal events', () => {
  it('leave the state unchanged', () => {
    const sameSignedIn: AuthEvent = { type: 'signedIn', user, session }
    const cases: Array<[AuthState, AuthEvent]> = [
      [{ status: 'unknown', attempt: 2 }, { type: 'signedOut' }],
      [{ status: 'unknown', attempt: 2 }, { type: 'signOutStarted' }],
      [expiredUser1, { type: 'signOutStarted' }],
      [{ status: 'unknown', attempt: 2 }, { type: 'retryRequested' }],
      [{ status: 'unreachable' }, { type: 'sessionFound', user, session }],
      [{ status: 'unreachable' }, { type: 'signedOut' }],
      [anonymousNone, { type: 'unauthorized' }],
      [anonymousNone, { type: 'retryRequested' }],
      [anonymousNone, { type: 'sessionFailed' }],
      [expiredUser1, { type: 'unauthorized' }],
      [expiredUser1, { type: 'sessionFailed' }],
      [authenticated, { type: 'retryRequested' }],
      [authenticated, sameSignedIn],
    ]

    for (const [state, event] of cases) {
      assert.equal(authReducer(state, event), state, `${state.status} + ${event.type}`)
    }
  })
})

describe('shouldInvalidateRouter', () => {
  it('ignores boot transitions and signingOut, and invalidates on authenticated, expired, and anonymous', () => {
    assert.equal(shouldInvalidateRouter('unknown', 'authenticated'), false)
    assert.equal(shouldInvalidateRouter('unknown', 'anonymous'), false)
    assert.equal(shouldInvalidateRouter('unreachable', 'authenticated'), false)
    assert.equal(shouldInvalidateRouter('authenticated', 'authenticated'), false)
    assert.equal(shouldInvalidateRouter('authenticated', 'signingOut'), false)

    assert.equal(shouldInvalidateRouter('anonymous', 'authenticated'), true)
    assert.equal(shouldInvalidateRouter('expired', 'authenticated'), true)
    assert.equal(shouldInvalidateRouter('authenticated', 'expired'), true)
    assert.equal(shouldInvalidateRouter('signingOut', 'anonymous'), true)
    assert.equal(shouldInvalidateRouter('authenticated', 'anonymous'), true)
  })
})

describe('unauthenticatedRedirectSearch', () => {
  it('builds redirect search params per auth state', () => {
    assert.deepEqual(unauthenticatedRedirectSearch(expiredUser1, '/document/1'), {
      redirect: '/document/1',
      notice: 'expired',
    })
    assert.deepEqual(unauthenticatedRedirectSearch(anonymousFailed, '/document/1'), {
      notice: 'signout-error',
    })
    assert.deepEqual(unauthenticatedRedirectSearch(anonymousClean, '/document/1'), {})
    assert.deepEqual(unauthenticatedRedirectSearch(anonymousNone, '/document/1'), {
      redirect: '/document/1',
    })
  })
})

const completed: SessionQuery = { data: null, error: null, isPending: false, isRefetching: false }

describe('sessionEventOf', () => {
  it('reports nothing while the first check or a refetch is in progress', () => {
    assert.equal(sessionEventOf({ ...completed, isPending: true }), null)
    assert.equal(
      sessionEventOf({ ...completed, data: { user, session }, isRefetching: true }),
      null,
    )
  })

  it('reports a completed result with a session as found, and without one as missing', () => {
    assert.deepEqual(sessionEventOf({ ...completed, data: { user, session } }), found)
    assert.deepEqual(sessionEventOf(completed), { type: 'sessionMissing' })
  })

  it('reports a failed result as a failed check, even when the old session is still held', () => {
    const failed = { ...completed, data: { user, session }, error: { status: 502 } }

    assert.deepEqual(sessionEventOf(failed), { type: 'sessionFailed' })
  })

  it('reports a 401 as unauthorized', () => {
    assert.deepEqual(sessionEventOf({ ...completed, error: { status: 401 } }), {
      type: 'unauthorized',
    })
  })

  it('a refetch that starts after a failed one cannot bring an expired Analyst back', () => {
    const failedRefetch: SessionQuery = {
      data: { user, session },
      error: { status: 502 },
      isPending: false,
      isRefetching: false,
    }
    const refetchStarted: SessionQuery = { ...failedRefetch, error: null, isRefetching: true }
    const state = [failedRefetch, refetchStarted].reduce<AuthState>((current, query) => {
      const event = sessionEventOf(query)

      return event ? authReducer(current, event) : current
    }, expiredUser1)

    assert.deepEqual(state, expiredUser1)
  })
})
