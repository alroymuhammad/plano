# 0056 — Component tests on happy-dom for platform

Status: accepted (amends 0052); amended by 0057
Date: 2026-12-02

## Context

Decision 0052 keeps `apps/platform` tests to pure modules: no React, no DOM. Spec #67 needs UI tests for citation chips, the popover, the editor, and Export, and those components can't be checked without rendering them.

## Decision

- `apps/platform` may test small React components with `@testing-library/react` on `@testing-library/dom`, running on `happy-dom`. These are the only new devDependencies, and they live in `apps/platform` only.
- A component test is a `*.test.tsx` file next to the component. It imports `src/lib/test-dom.ts` first, which installs the happy-dom globals. The shim is not global: pure `*.test.ts` files do not load a DOM.
- `pnpm --filter platform test` stays the one test command. Its glob is `src/**/*.test.{ts,tsx}`, on `tsx --test` and `node:test`.
- Pure logic still gets pure tests. A component test covers rendering and interaction, not reducer or parser behavior.
- Assertions use `node:assert/strict` and `node:test` mocks. Component tests make no network calls and do not start a browser. Playwright stays out of CI (0052).
- Tests still do not call the API.

## Consequences

Components and interactions can be tested without a browser. happy-dom is not a real browser: layout, CSS, focus behavior in real engines, and rich-text editor edge cases still need manual or browser checks. Each test file that needs the DOM has to import the shim, which is one line but easy to forget.
