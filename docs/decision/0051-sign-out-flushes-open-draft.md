# 0051 — Sign-out flushes the open draft first

Status: accepted (extends 0037, 0043, and 0050; amended by 0053)
Date: 2026-12-02

## Context

Explicit sign-out clears per-user storage (0048), which includes the stashed drafts (0050). An Analyst who signed out right after typing, before autosave sent the edit, lost that text without a prompt.

## Decision

- The open draft exposes `flush(): Promise<boolean>` through the active document context (`useActiveDocument`), next to `getContext` and `appendContent`. The workspace layout reads that context and owns both Sign out buttons.
- `flush` sends a pending edit now, and retries once if the last save failed. It resolves `true` when nothing is left unsaved, and `false` when a save failed or a new document has text but no title (the text cannot be stored, 0050). The outcome rule is the pure `flushOutcomeOf` in `draft.ts`.
- The layout calls `flush` before `useSignOut`. If it resolves `false`, an `AlertDialog` asks "You have unsaved changes. Sign out anyway?". Cancel stays in the workspace. Confirm runs `useSignOut`, which wipes drafts and recent searches as before.

## Consequences

- With the API unreachable and unsaved edits, the confirm appears before the `signout-error` notice (0037). Confirming still lands on `/signin?notice=signout-error`.
- A clean or blank draft signs out without any extra step.
- After a confirmed sign-out, the editor's detach save may send one request the server rejects with 401. The rejection is ignored because the status is already `anonymous`.
