# 0053 — Auth, draft recovery, and landing hardening

Status: accepted (amends 0048, 0049, 0050, and 0051)
Date: 2026-12-02

## Context

Review of decisions 0048–0051 surfaced edge cases across auth transitions, draft stashing, workspace landing, and sign-out:

- On session expiry, `userId` became `null` in the same commit that set `status: 'expired'`, so the draft stash effect had no user id to key storage. Detach saves could also fire during sign-out or expiry.
- Signing out from the workspace had no in-flight guard, could re-enter on double-click, and needed to keep the confirmation dialog visible while signing out after confirmation.
- A landing visit to `/document` flashed a blank editor before `useDocumentsList` finished loading, and couldn't tell a loading list from an empty or failed one.
- Renaming the open document from the sidebar did not update the mounted draft engine, and the `created` key-latch in `document/route.tsx` stayed set after navigating away.

## Decision

- **Auth state and router sync (amends 0048, 0051):**
  - `authReducer` (`modules/auth/state.ts`) adds `signingOut` (keeping `user` and `session` so `isAuthenticated` remains `true` until sign-out settles), `signOutOutcome` (`'none' | 'clean' | 'failed'`) on `anonymous`, and `lastUserId` on `expired` (exposed as `expiredUserId` on `AuthContextValue`).
  - `AuthProvider.signOut` deduplicates concurrent calls, commits `signOutStarted`, clears per-user storage, refetches on success, and commits `signedOut`.
  - `useSessionExpiry` is replaced by `useAuthRouterSync`, which uses `shouldInvalidateRouter` to invalidate on post-boot transitions into `authenticated`, `expired`, or `anonymous`. The `_authenticated` `beforeLoad` guard builds its `/signin` search params via `unauthenticatedRedirectSearch`.
- **Draft phases, stash, and sync (amends 0050, 0051):**
  - `draft.ts` splits `'new'` into `'empty'` and `'untitled'`, and exports `hasUnsavedDraft` and `restoreDraftState`.
  - `useDocumentDraft` keys expiry stashing off `expiredUserId`, guards detach saves with `canSaveOnDetach` (`auth.status === 'authenticated'`) and disables detach saves once stashed, and clears the stash via `clearStashOnSettled` whenever a draft leaves unsaved phases.
  - `DocumentsSyncContext` adds `subscribeRename` so sidebar renames dispatch `{ type: 'renamed', title }` into the open draft engine.
- **Landing fallback and workspace sign-out (amends 0049, 0051):**
  - `useDocumentsList` exposes `status` (`'loading' | 'ready' | 'error'`). `landingResolutionOf` (`modules/documents/landing.ts`) resolves landing visits to `'idle' | 'pending' | 'redirect' | 'blank'`.
  - `routes/_authenticated/-use-landing-fallback.ts` performs the `replace: true` redirect and provides `LandingPendingContext` so `document/route.tsx` renders a centered spinner while landing is pending or redirecting. `document/route.tsx` also clears its `created` key-latch when navigating away.
  - `routes/_authenticated/-use-workspace-sign-out.ts` manages `'idle' | 'flushing' | 'confirming' | 'signingOut'` with a re-entrancy ref guard. Both Sign out controls disable while busy, and the `AlertDialog` prevents auto-close on confirm and shows `'Signing out…'` with disabled buttons while signing out.

## Consequences

- Session expiry reliably stashes unsaved drafts (including untitled body text) under `expiredUserId`, and neither expiry nor sign-out triggers stray detach saves.
- Landing visits never flash a blank editor before redirecting to the target document, and list errors fall back cleanly to a blank editor.
- Double-clicking Sign out or Confirm cannot run parallel flushes or sign-out calls, and failed sign-out routes to `/signin?notice=signout-error` without carrying a stale `redirect`.
