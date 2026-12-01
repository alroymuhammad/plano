# 0045 — Chat turn state and idempotent turn ids

Status: accepted
Date: 2026-12-01

## Context

A chat turn could fail or be stopped after the server had already run the agent, and the client then resent the message. The retry ran the agent again and saved the question and answer twice. Recovery was also implicit: `useChat` status, a failure flag, and draft text were tracked separately, so a failed turn could leave a stale bubble or lose the user's text on "New chat".

## Decision

- **Explicit turn state (`apps/platform/src/modules/chat/turn.ts`).** A turn is `idle{interrupted}`, `running{turn}`, or `failed{turn, failure}`, driven by `turnReducer`. A failure is one of `retryable`, `session_expired`, `thread_gone` (404), or `documents_gone` (400). Only `retryable` and `documents_gone` can be retried. After `thread_gone`, "New chat" keeps the text as the draft, and the failed bubble is dropped.
- **Client turn ids.** Each new turn gets a uuid `turnId`. Resending the same text after a failure or Stop reuses that id. The id travels as metadata on the user message, so `regenerate()` resends the same id without any separate ref.
- **Server idempotency (`apps/api/src/modules/chat/service.ts`).** The user message is stored under `turnId` and the reply under `${turnId}:reply`. When `turnId` is already stored for the Analyst, the server replays the stored reply and sources and does not run the agent again.
- **Typed errors.** `thread_not_found` returns 404. `library_documents_unavailable` returns 400 with the missing `documentIds`. The client maps these codes to failure kinds.

## Consequences

- A retried or resent turn never duplicates messages or runs the agent twice for the same `turnId`.
- A stored reply is replayed as a single text delta. Its streaming shape differs from a live turn, but its content is identical.
- Clients that omit `turnId` keep the old behavior: a fresh turn is run and saved.
- The server does not validate that a replayed `turnId` matches the original message text. A client that reuses an id with different text gets the stored reply.
