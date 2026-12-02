# 0049 — Workspace layout owns the documents fetch; AI Chat loads lazily

Status: accepted (extends product 0018 and 0043; amended by 0053)
Date: 2026-12-02

## Context

`/` awaited the full Analysis Document summary list before it redirected, and the workspace layout fetched the same list again. The workspace chunk also carried all of AI Chat (the anvia client and UI), which made it 994 kB. The editor appeared only after the list round trip, the redirect, and the chunk parse.

## Decision

- The `/` loader does no network. It reads the last opened id from per-user storage and redirects to that document. Without one, it redirects to a blank `/document`. Both redirects carry the location state from `landingVisit()`.
- A landing visit whose document is not found redirects quietly to `/document` with the same state. A visit without that state still shows "Document not found" (product 0018).
- The workspace layout owns the only `GET /api/documents` (`useDocumentsList`). When a landing visit reaches a blank `/document`, the layout replaces it with `resolveLanding(...)` once the list loads.
- AI Chat (`routes/_authenticated/-ai-chat-panel.tsx`) loads through `React.lazy` from the layout. The layout passes the active document, the library documents, and a mention request for "Add to chat". The chat owns its session and threads.

## Consequences

- The editor's data requests start on the redirect, not after the list. A fresh browser, or one with cleared storage, shows a blank document for a moment before the most recently updated one opens.
- Dev StrictMode runs the list fetch twice. Production runs it once.
- The layout must not import `@plano/ui/chat` or the chat hooks statically. Otherwise the 834 kB AI Chat chunk moves back into the workspace chunk.
- Production build: workspace chunk 994 kB → 163 kB. AI Chat chunk 834 kB, loaded after the layout mounts.
