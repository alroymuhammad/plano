# 0043 — Document draft state model and shared document layout route

Status: accepted (amended by 0050, 0051)
Date: 2026-12-01

## Context

The document editor kept its save phase in five refs, one `useState`, and two module-level globals (`createdDocuments` and `carriedFocus`). That allowed the header to say "Saved" with unsaved edits, saving to stop silently when a navigation after the first save did not unmount the editor, and a stale handed-off draft to overwrite newer server content on a later visit. The handoff was also a destructive one-shot read, but a loader can run again: `router.invalidate()` (session expiry, sign-in) marks every committed match invalid and re-runs its loader.

## Decision

- The draft is a reducer over one discriminated union (`modules/documents/draft.ts`): `new`, `dirty`, `creating`, `saving`, `clean`, `error`, `deleted`. Events that are illegal for the current phase leave the state unchanged. The header status is derived from the phase, never stored.
- A small engine in `use-document-draft.ts` owns the timer and requests and reports their results as events. It outlives the component so that unmounting flushes edits; a detached engine saves again until the draft is clean or a save fails.
- `/document` is a layout route that renders the editor for both `/document` and `/document/$documentId`. The first save navigates with `replace` while the same editor instance stays mounted, so text, focus, and the chat's active key carry over without globals. The editor never depends on loader reruns: it reads the loaded document once, when it mounts.
- The layout remembers which session created which id, so re-opening that id keeps the live editor instead of remounting it.
- Saves stay last-write-wins. Server-side versioning (an `updatedAt` precondition on `PATCH`) is not part of this change.

## Consequences

- No module-level state holds user content, and nothing outlives sign-out.
- A failed navigation after the first save no longer stops saving; the URL may just stay at `/document`.
- A failed save stays in `error` until the next edit, title blur or Enter, or leaving the document. There is no automatic retry.
- If the document request fails right after the first save (or on a later `router.invalidate()`), the layout swaps the editor for the error view; leaving flushes pending edits.
