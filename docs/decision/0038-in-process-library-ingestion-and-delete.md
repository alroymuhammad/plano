# 0038 — In-process Library ingestion runner, Ingestion Status, and delete ordering

Status: accepted (amends 0023, 0025)
Date: 2026-11-30

## Context

`ingestDocument` runs `unpdf` (+ Indonesian Tesseract OCR fallback), LLM Passage enrichment ([0030](0030-passage-llm-enrichment.md)), OpenAI embeddings ([0026](0026-openai-embeddings.md)), and Qdrant upsert ([0020](0020-qdrant-vectors-postgres-source.md), [0023](0023-qdrant-payload-text-and-passage-ids.md)). For long regulation PDFs this takes 15 seconds to several minutes, too slow for a blocking HTTP upload request. There is no external job queue yet ([0025](0025-defer-file-store-area-payload-and-locking.md)). At the same time, Analysts must be able to see live ingestion state (`ingesting` / `ready` / `failed`), rename or retry documents, and delete documents at any point — including while ingestion is still queued or running — without leaving orphan Qdrant vectors, Postgres rows, or stuck `ingesting` states after an API restart.

## Decision

- **Schema (`packages/db`)**: Add `ingestStatus` (`'ingesting' | 'ready' | 'failed'`, default `'ready'` for existing rows) and `ingestError` (nullable text) to `document`, and allow `pageCount` to start at `0` while `ingesting`. Extend `ChatSource` in `chat_message.sources` to a backward-compatible union supporting web sources and Library Passage citations (`documentId`, `documentTitle`, `pageStart`, `pageEnd`, `heading`, `quote`).
- **Async upload + in-process bounded runner (`apps/api`)**:
  - `POST /library/upload` validates boundaries: `application/pdf` (or empty/`application/octet-stream` MIME with `.pdf` name), `25 MB` max checked before buffering, `%PDF-` magic bytes, `5` files per batch, and `30` Library Documents per Analyst.
  - Each new insert takes a per-Analyst `pg_advisory_xact_lock` around the count + insert; duplicate file hashes return `duplicate` instead of failing with a unique-violation `500`. Re-uploading or retrying a `failed` document claims the row atomically with `WHERE ingestStatus = 'failed'` (concurrent calls get `duplicate` or `409`); retrying when the PDF file is missing on disk returns `409`.
  - Valid files are saved to local `storageDir`, inserted/reset with `ingestStatus: 'ingesting'`, return `202 Accepted` immediately, and enqueue onto an in-process FIFO runner capped at concurrency `2`.
- **Crash recovery**: On API startup, any `document` row still in `ingestStatus: 'ingesting'` is transitioned to `'failed'` with a clear retryable message (`"Interrupted by server restart — retry"`).
- **Live UI updates**: The platform polls `GET /library` every `2.5s` (chained timeout after each response, with a monotonic request-epoch guard) only while at least one Library Document is `ingesting`, stopping automatically when idle.
- **Qdrant mutations (amends [0023](0023-qdrant-payload-text-and-passage-ids.md))**:
  - Deletions continue to delete by Passage IDs read from Postgres per [0023](0023-qdrant-payload-text-and-passage-ids.md) (no filter-delete).
  - Title updates (`PATCH /library/:id`) are allowed to use a `documentId`-filter `setPayload` in Qdrant. `PATCH /library/:id` updates Qdrant first (when Passages exist) and returns `503` without changing Postgres if Qdrant fails. After upserting during ingestion, the pipeline re-reads the document title and runs `setPayload` if it was renamed mid-ingest.
- **Delete lifecycle & cancellation**:
  - The runner tracks active jobs in an in-memory `Map<DocumentId, AbortController>` and pending jobs in its queue, propagating `abortSignal` into PDF extraction/OCR, enrichment, and embedding.
  - `DELETE /library/:id` cancels any queued/active job for that `documentId` first, then deletes in strict order: **Qdrant points first** (by Passage IDs from Postgres) → **Postgres `document` row** (cascades `document_page` and `passage`) → **local PDF file** (best-effort, `ENOENT` ignored).
  - If Qdrant deletion fails, `DELETE` marks any cancelled `ingesting` row `failed` (`"Delete didn’t finish — try again"`) and returns a retryable `503` without deleting the Postgres row so Qdrant and Postgres never drift and rows never stay stuck `ingesting`.
  - Before writing Qdrant points or marking `ready`, the runner checks `abortSignal.aborted` and that the Postgres row still exists; if aborted, deleted, or failing after upsert, it deletes the upserted Passage IDs and exits cleanly without recreating rows.
- **Server-enforced `@mention` & `ready` scoping**:
  - `POST /chat/messages` accepts `libraryDocumentIds?: string[]` and `tools.librarySearch: boolean`.
  - When `libraryDocumentIds` are provided, the chat service resolves those `ready` Library Documents via `@plano/db`'s `LibraryStore` (returning `400` if any are missing, unowned, or not `ready`), injects an untrusted `<mentioned_library_documents>` block into the agent prompt, specializes `searchLibrary`'s description, and hard-clamps `documentIds` to the mentioned set.
  - When `tools.librarySearch` is ON without mentions, the chat service loads the Analyst's `ready` Library Document IDs (≤30) from Postgres and passes them as a hard allowlist to `searchLibrary`, guaranteeing non-`ready` Passages never leak into broad search.

## Consequences

Upload and RAG chat ship cleanly without introducing Redis/BullMQ or `pg-boss` for MVP, while preventing OOM from unbounded concurrent OCR, stuck rows across restarts or failed deletes, rename drift, concurrent quota races, and orphan Qdrant points. Multi-instance horizontal scaling of the API will later require replacing the in-process runner with a shared Postgres/Redis job queue, keeping the same `ingestStatus` schema and delete contract.
