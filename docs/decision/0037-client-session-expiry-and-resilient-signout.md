# 0037 — Client 401 session expiry, best-effort sign-out, and route error recovery

Status: accepted (amended by 0048)
Date: 2026-11-30

## Context

Decision [0032](0032-tanstack-router-auth-context.md) caches session state in `AuthProvider` and protects routes via `beforeLoad`, but left three recovery gaps:

1. If a route loader threw (e.g. `GET /api/documents` returning `500`), TanStack Router's default error boundary unmounted the workspace layout and hid Sign out, trapping authenticated users.
2. If a session expired or was wiped while a tab was open, API calls returned `401` while `AuthProvider` still reported `isAuthenticated: true`.
3. If the server was unreachable during `signOut()`, `AuthProvider` did not catch the error or clear client auth state.

## Decision

Extend [0032](0032-tanstack-router-auth-context.md) with app-level session recovery and route error boundaries:

- **Shared `apiFetch` & single unauthorized handler (`apps/platform/src/lib/api.ts`)**: Module HTTP clients call `apiFetch`, which notifies a single app-level unauthorized handler on `401` (keeping modules decoupled from `modules/auth`).
- **Session expiry (`apps/platform/src/lib/session-expiry.ts`)**: `useSessionExpiry` intercepts `401` while authenticated, calls `auth.clearSession()`, navigates to `/signin?redirect=...&notice=expired`, and calls `router.invalidate()`.
- **Best-effort `signOut` (`apps/platform/src/modules/auth/components/auth-provider.tsx`)**: Tracks `clearedSessionId` so `clearSession()` and `signOut()` immediately drop the active session in memory even if the server cannot be reached, returning `{ error }` when server sign-out fails so `/signin?notice=signout-error` warns the user that the httpOnly cookie may persist until the server is reachable.
- **Route error recovery**: Generic `ErrorState` lives in `packages/ui/src/components/error-state.tsx`; route-level `RouteErrorView` and `createWorkspaceErrorComponent` live in `apps/platform/src/routes/-error-view.tsx` and are wired into `__root.tsx`, `_authenticated/index.tsx`, and `_authenticated/document/$documentId.tsx`.

## Consequences

- Authenticated users always retain Retry, Open blank document, and Sign out controls when a loader or layout fails.
- Mid-session `401`s redirect cleanly to `/signin` instead of stranding users on generic error screens.
- If the API is completely unreachable during sign-out, the browser's httpOnly session cookie cannot be cleared client-side; reloading once the API returns may restore the session, which the `signout-error` notice makes explicit.
