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
  - `authenticated`: missing or unauthorized → `expired`; failed → unchanged; found for a different user → `expired`.
  - `anonymous` and `expired`: signed in or found → `authenticated`. `authenticated` and `expired`: signed out → `anonymous`.
- `AuthProvider` runs the boot check with `authClient.getSession()` on the delays above. It dispatches sign-in and sign-up results as `signedIn`, and sign-out as `signedOut` even when the server call fails (decision 0037). After boot it also feeds `authClient.useSession()` results (focus refetch, better-auth's cross-tab sign-out broadcast) into the reducer as found, missing, or unauthorized; network errors are ignored. better-auth does not broadcast sign-in, so a tab that signs in posts on the `plano.auth.signed-in` BroadcastChannel and other tabs refetch. Sign-out must not pass `disableSignal`, or better-auth skips its broadcast.
- Each transition is committed synchronously with `flushSync`. A route guard or `router.invalidate()` that runs right after a transition therefore sees the new status.
- `main.tsx` shows a spinner while `unknown`, and the full-screen "Can’t reach Plano" state with Retry while `unreachable`. It mounts the router otherwise, and it keeps the router mounted after `expired`, so the guards can redirect.
- The auth context exposes `status`, `isAuthenticated`, `user`, `session`, `signIn`, `signUp`, `signOut`, `expire()` and `retry()`. `isLoading` and `clearSession` are removed.

- `useSessionExpiry` calls `router.invalidate()` whenever the status enters `authenticated` or `expired` after boot, so the guards run again for changes the Analyst didn't trigger. A 401 only calls `expire()`; the `_authenticated` guard redirects an `expired` Analyst to `/signin?notice=expired&redirect=…`.
- Entering `expired` does not clear per-user storage. Only an explicit sign-out clears it.

## Consequences

- A boot-time failure can only become a spinner or Retry, never the sign-in form.
- The reducer holds the only auth state. New background sources (for example a `useSession` subscription) feed the same events.
- A sign-out or sign-in in another tab reaches this tab on its next session refetch (broadcast or focus). A 401 always sends the Analyst to sign-in.
- `useSession` issues its own get-session at boot alongside the boot check.
- `isLoading`, `clearSession`, and the `sessionResolved` latch from decision 0032 are gone. Decision 0032 is otherwise unchanged.
