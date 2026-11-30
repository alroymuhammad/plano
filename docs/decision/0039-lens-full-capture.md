# 0039 — Lens captures prompt, response, and tool bodies by default

Status: accepted (amends 0013)
Date: 2026-11-30

## Context

[0013](0013-anvia-lens.md) kept Lens in `safe` capture mode. Every `runAgent` call and pipeline in `apps/api` already sends Lens spans, but in `safe` mode model turns and tool calls (such as `searchLibrary`) show "No data captured". That hides what the agent searched, which Passages it got back, and what it answered. We need those bodies to debug Library RAG and to read the eval runs. Lens is self-hosted locally, so the bodies stay on our own machine.

## Decision

- `createLens()` uses `captureMode: 'full'` by default. Setting `ANVIA_LENS_CAPTURE_MODE=safe` turns it back to `safe`. A caller's `captureMode` option still wins.
- Redaction stays off. Lens's default `captureMaxBytes` (256 KB per value) stays as it is.

## Consequences

Lens shows model inputs and outputs and tool inputs and outputs for chat, Find Documents, and ingestion. Traces hold Analyst prompts and Library Document text, so a shared or hosted Lens must set `ANVIA_LENS_CAPTURE_MODE=safe` or turn on redaction. A model input over 256 KB ends in `<truncated>`. That is roughly 80k input tokens: a 40k-token Library chat turn stored about 120 KB.

Memory compaction's summary model call still emits no span, because Anvia's compactor has no observability hook. A failed compaction shows only as the `agent.run` error message.
