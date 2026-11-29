# 0033 — Where the Anvia chat streaming deps live

Status: accepted
Date: 2026-11-29

## Context

AI Chat streams agent runs from `apps/api` to `apps/platform` with Anvia's client stream protocol. The server side needs `@anvia/client` (`agentToClientStream`) and `@anvia/server` (`createClientStreamResponse`); the web side needs `@anvia/client` (HTTP transport, `messageText`) next to `@anvia/react` and `@anvia/react-ui`. `packages/ui/src` is shadcn-managed and excluded from lint, so hand-written re-exports don't belong there.

## Decision

- `apps/api` depends on `@anvia/server` and `@anvia/client` directly. Turning an agent run into an HTTP stream is the API's job, not `agents` (which stays transport-free) or another package.
- `packages/ui` owns `@anvia/client` alongside `@anvia/react` and `@anvia/react-ui`, and re-exports the chat pieces the web app uses from a hand-written `packages/ui/chat.ts`, imported as `@plano/ui/chat`. It lives outside `src/`, so lint and format apply.

## Consequences

The web app still imports no Anvia package directly. Adding a chat primitive means adding it to `packages/ui/chat.ts`.
