# 0050 — Stash unsaved drafts on session expiry

Status: accepted (extends 0043 and 0048; amended by 0053)
Date: 2026-12-02

## Context

Product 0016 promises that a failed save never loses what the Analyst typed while the page is open. Session expiry (0048) unmounts the editor, and the draft lived only in the draft engine's memory. Expiry keeps per-user storage (0048), so the unsaved text needs its own per-user copy.

## Decision

- When the auth status enters `expired` while the draft is dirty, creating, saving, or in error, its title and content are written to per-user localStorage under `documentDraft.<document id, or new>` (`modules/documents/draft-stash.ts`, key from `userStorageKey`). A clean or blank draft stores nothing.
- The write runs in an effect on that status change. The editor is still mounted then and the engine still holds the text, so nothing is written from a cleanup after the redirect.
- When the editor opens for that document, `openDraftState` restores the stash as `dirty` over the server copy. Autosave stores it under last-write-wins (0043), with no conflict prompt.
- The stash is removed when the draft goes from a non-clean phase to `clean`: under the phase's key, and under `new` once a new document is created. Explicit sign-out clears it with the rest of the per-user storage (0048).

## Consequences

- A new document with body text but no title is not stashed, because the editor does not store it either (the hint says "Add a title to save this document").
- Text typed after the expiry, in the moment before the redirect, is not stashed.
- Two tabs open on the same new document share the `new` key.
