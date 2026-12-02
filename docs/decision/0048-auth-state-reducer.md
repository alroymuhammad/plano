# 0048 — Auth state reducer with unknown, unreachable, and expired states

Status: accepted (extends 0032 and 0037)
Date: 2026-12-02

## Context

Auth state was spread over `useSession`'s `isPending`, a `sessionResolved` latch in `main.tsx`, a `clearedSessionId` value, and an `expiring` ref. A failed session check (offline, or a 502 while the API restarts) looked like "no session", so the Analyst was sent to `/signin` with a valid cookie and stayed there after the API recovered. Decision 0043 requires multi-phase flows to be one reducer over a discriminated union.

## Decision

- `apps/platform/src/modules/auth/state.ts` holds `authReducer` over one union:
  - `unknown` (with the check attempt): checking or retrying.
  - `unreachable`: the retry budget is spent. Retry returns to `unknown`.
  - `authenticated` (user and session).
  - `anonymous`: the server said there is no session.
  - `expired`: the session ended while the app was open.
- Events: `sessionFound`, `sessionMissing`, `sessionFailed`, `retryRequested`, `signedIn`, `signedOut`, `unauthorized`. An event that does not apply to the current state returns the same state object.
- Transitions:
  - `unknown`: found → `authenticated`; missing → `anonymous`; failed → next attempt, or `unreachable` after the last delay in `AUTH_CHECK_DELAYS_MS` (about 5 s).
  - Only a successful "no session" response yields `anonymous`. A failed check never does.
  - `authenticated`: missing or unauthorized → `expired`; failed → unchanged.
  - `anonymous` and `expired`: signed in → `authenticated`. `authenticated` and `expired`: signed out → `anonymous`.
- `AuthProvider` runs the boot check with `authClient.getSession()` on the delays above. It dispatches sign-in and sign-up results as `signedIn`, and sign-out as `signedOut` even when the server call fails (decision 0037). It does not use `useSession`: the boot check needs explicit retries, and background sources are not wired yet.
- Each transition is committed synchronously with `flushSync`. A route guard or `router.invalidate()` that runs right after a transition therefore sees the new status.
- `main.tsx` shows a spinner while `unknown`, and the full-screen "Can’t reach Plano" state with Retry while `unreachable`. It mounts the router otherwise, and it keeps the router mounted after `expired`, so the guards can redirect.
- The auth context exposes `status`, `isAuthenticated`, `user`, `session`, `signIn`, `signUp`, `signOut`, `expire()` and `retry()`. `isLoading` and `clearSession` are removed.

### For the next tickets

- Invalidate on every transition (#60): any transition that changes `isAuthenticated` calls `router.invalidate()`, so guards run again. Background session results and 401s go to `expired`. The 401 handler navigates to `/signin?notice=expired&redirect=…`.
- Expiry keeps per-user data (#61): entering `expired` does not clear per-user storage. Only an explicit sign-out clears it.

## Consequences

- A boot-time failure can only become a spinner or Retry, never the sign-in form.
- The reducer holds the only auth state. New background sources (for example a `useSession` subscription) feed the same events.
- Until #60, session changes in another tab are not seen until the next request returns 401. A 401 now always sends the Analyst to sign-in.
- `isLoading`, `clearSession`, and the `sessionResolved` latch from decision 0032 are gone. Decision 0032 is otherwise unchanged.
