# 0057 — Corrections to 0055 and 0056

Status: accepted
Date: 2026-12-02

## Context

Review of spec #67 found two statements in accepted decisions that the code does not match. Accepted decisions are not edited, so the corrections are recorded here.

## Decision

- **0055, dependencies:** the Consequences say three new dependencies. There are five, all in `apps/platform`: `@tiptap/react`, `@tiptap/markdown`, `@tiptap/starter-kit`, `@tiptap/pm`, and `docx`.
- **0056, shim scope:** the Decision says the shim is not global. Importing `src/lib/test-dom.ts` copies happy-dom's window properties onto `globalThis` (names Node does not already define) and replaces Node's `Event` and `CustomEvent` with happy-dom's. The effect lasts for the test file's process. Scope is per file, not per import: `node:test` runs each test file in its own process, so a pure `*.test.ts` file that does not import the shim runs without a DOM.
- **0056, "one line":** the import is one line, but it must be the first import in the file. ES imports run in order, so a testing-library import listed above the shim would load before the DOM globals exist.

## Consequences

The rules themselves are unchanged: pure logic is tested without a DOM, and component tests import the shim first. Readers of 0055 and 0056 should use the corrected facts above.
