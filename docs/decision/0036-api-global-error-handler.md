# 0036 — Global Hono JSON error handler in `apps/api`

Status: accepted
Date: 2026-11-30

## Context

`apps/api` previously relied on Hono's default error handler, which returns plain-text `"Internal Server Error"` for uncaught exceptions (such as missing tables or database outages) without consistent server-side logging or structured JSON bodies.

## Decision

Register a global `app.onError` handler in `apps/api/src/index.ts`:

- If the error is an `HTTPException` with a custom response (`error.res`), return `error.getResponse()` unchanged.
- Otherwise, if it is an `HTTPException`, return `{ error: error.message || 'Request failed' }` as JSON with `error.status`.
- For all unexpected errors, log the method, path, and error server-side and return `{ error: 'Internal server error' }` with status `500`.

## Consequences

- Clients receive consistent JSON `{ error }` bodies instead of plain text for expected and unexpected failures.
- Server logs always capture the full underlying error for unexpected `500`s without leaking internal details to clients.
