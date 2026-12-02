# 0052 — Node's test runner through tsx for platform pure modules

Status: accepted (extends 0024; amended by 0056)
Date: 2026-12-02

## Context

`apps/platform` had no test command. Its auth and landing logic (reducers, the notice parser, the landing rule) is pure TypeScript that needs no browser, so it should be tested the same way as `packages/agents`. Without a `test` script, `pnpm --filter platform test` exits 0 and runs nothing, so a green result proves nothing.

## Decision

- Tests are `*.test.ts` files next to their code under `apps/platform/src`. `pnpm --filter platform test` runs them with `tsx --test` on Node's built-in `node:test`, the same setup as decision 0024.
- Only pure modules are tested. Tests do not render React, use a DOM, or make network calls.
- Assertions use `node:assert/strict`; there is no matcher library.
- `tsx` and `@types/node` are dev dependencies of `apps/platform`, at the versions `packages/agents` uses.
- Test files are not imported by the app, so the Vite build leaves them out. `tsc --noEmit` in `pnpm build` still type-checks them.

## Consequences

Pure platform logic gets fast tests with no browser. The browser checks for auth recovery and startup stay manual and local (this decision does not add Playwright to CI). Platform tests run through `tsx`, so they cannot exercise Vite-only features such as `import.meta.env` without extra setup.
