# 0042 — Shared API request errors in lib/api

Status: accepted
Date: 2026-12-01

## Context

Decision [0037](0037-client-session-expiry-and-resilient-signout.md) made `apps/platform/src/lib/api.ts` the shared `apiFetch` and unauthorized handler, but each module client still wrote its own `request<T>` and `*RequestError` class. Error-body parsing and 401 checks differed from module to module. `useSessionExpiry` also lived in `lib/` and imported `AuthContextValue` from `modules/auth`, so shared code depended on module internals.

## Decision

- **`apiJson<T>` and `ApiRequestError` live in `lib/api.ts`.** `apiJson` calls `apiFetch`, reads the `{ error }` body of a failed response, and throws `ApiRequestError` with that message and the HTTP status. Module clients call `apiJson` and define no error classes.
- **`isUnauthorizedError` is the one 401 check.** It also accepts an error that carries a 401 `Response`, which is how the chat stream's transport error reports an expired session.
- **`useSessionExpiry` lives in `modules/auth/hooks/use-session-expiry.ts`.** This replaces the file location that 0037 names. The rest of 0037 still stands.

## Consequences

- `apiJson` does not set `content-type`. JSON request bodies set it explicitly, and FormData uploads must not.
- Callers check `ApiRequestError` and `isUnauthorizedError`, not module classes. Stream errors that have no HTTP response carry no status.
