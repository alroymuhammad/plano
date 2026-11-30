# 0035 — Dedicated `plano` cookie prefix for better-auth

Status: accepted
Date: 2026-11-30

## Context

Decision [0006](0006-better-auth.md) uses better-auth with its default `better-auth` cookie prefix. Browser cookies on `localhost` are shared across ports, so running another local better-auth application can collide with or overwrite Plano's session cookie.

## Decision

Set `advanced: { cookiePrefix: 'plano' }` in `apps/api/src/auth.ts`.

## Consequences

- Plano's session cookies are isolated from other better-auth apps sharing the same host (including `localhost`).
- Existing signed-in sessions using the old `better-auth.*` cookie name are signed out once when this change rolls out.
