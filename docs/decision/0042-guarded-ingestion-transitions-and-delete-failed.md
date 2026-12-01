# 0042 — Guarded ingestion transitions, `delete_failed`, and an ingestion deadline

Status: accepted (amends 0038)
Date: 2026-12-01

## Context

0038 guards `failed → ingesting` and `ingesting → failed` in the SQL `WHERE`, but `markIndexed` and `replaceDocumentContent` only matched the id, and no constraint tied `ingestStatus`, `ingestError` and `indexedAt` together. A hung extract, embed or LLM call held one of the two runner slots forever. A failed delete reused `failed`, so Retry re-ingested the row instead of finishing the delete, and a retry that claimed the row while `remove` was deleting Qdrant points could leave orphan points.

## Decision

- Every `document` transition checks the current status in its `WHERE`. `markIndexed` and `replaceDocumentContent` throw `LibraryTransitionError` when the row isn't `ingesting`, so a stale run can't revive a failed or deleted row or rewrite its Passages. `markFailed` and `markDeleteFailed` return whether they changed a row.
- The enum gains `delete_failed`, set by `DELETE` when the Qdrant delete fails (from `ingesting` or `failed`). It is not claimable by Retry or re-upload, so it can't be re-ingested. Retry in the UI on that row calls `DELETE /library/:id` again, which finishes the delete; `POST /library/:id/retry` still answers `409`.
- The check constraint `document_ingest_state_check` allows only: `ingesting` with no error and no `indexedAt`; `ready` with no error and an `indexedAt`; `failed` or `delete_failed` with an error and no `indexedAt`. The migration repairs existing rows first: a `ready` row without `indexedAt` gets `indexedAt = createdAt` when it has Passages and becomes `failed` otherwise, and stray errors or timestamps are cleared.
- The in-process runner gives each job a 20 minute deadline. At the deadline it aborts the job's signal, marks the row `failed` ("Processing this PDF took too long — retry") and frees the slot.
- The service tracks removals in flight per document. While one runs, Retry and re-upload don't enqueue that document, which closes the remove-versus-retry window within one API instance.

## Consequences

A late pipeline write fails loudly instead of corrupting a row, and the pipeline's existing cleanup deletes the points it wrote. The 20 minute deadline is a constant, not a setting. The removal tracking is per process, like the runner, and goes away with the shared job queue 0038 anticipates. Tests and fixtures that insert `ready` rows must set `indexedAt`.
