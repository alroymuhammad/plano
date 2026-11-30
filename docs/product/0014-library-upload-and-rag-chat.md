# 0014 — Library PDF upload, `@mention` scoping, and RAG in AI Chat

Status: accepted (amends 0006 for MVP)
Date: 2026-11-30

## Problem

An Analyst can already find regulatory PDFs via **Find Documents** ([0013](0013-find-documents-sidebar-panel.md)) and draft in **Analysis Documents** ([0012](0012-documents-workspace.md)), and the backend already has ingestion and Library search pipelines, but the Analyst has no way to upload PDFs into their **Library**, see when they are ready, delete or manage them, or ground **AI Chat** answers in specific **Library Documents** with verifiable **Library Citations**. Meanwhile, [0006](0006-metadata-card.md) blocks searchability until a **Metadata Card** is confirmed, which has no UI yet and blocks the core upload-and-chat loop.

## Decision

Wire a Jenni.ai-style **Library** upload and **AI Chat** RAG workflow into the existing 3-pane workspace:

- **`< Library` sidebar drill-down**: Wire the left sidebar's **Library** button into a fixed-width (`w-64`) in-sidebar drill-down matching `< Documents` ([0012](0012-documents-workspace.md)) and `< Find Documents` ([0013](0013-find-documents-sidebar-panel.md)), keeping the **Analysis Document** open in the center and **AI Chat** on the right.
- **Auto-ingest PDF upload with MVP guardrails**: Support multi-file PDF upload via file picker and drag-and-drop. Uploading a PDF automatically starts ingestion (`ingesting` → `ready` or `failed`). Enforce `25 MB` max per file, `5` files per batch, and `30` **Library Documents** per Analyst. Identical PDFs (same file hash) already `ready` or `ingesting` are not duplicated and surface `"Already in your Library"`; re-uploading a `failed` PDF retries it cleanly.
- **Library Document management**: Each item supports title search/filter, **Rename**, **Retry** (when `failed`), **Add to chat** (inserts it into the AI Chat composer and opens AI Chat), and **Delete** (with confirmation; safely cancels if still `ingesting`, cleans up vectors/records/file, and prunes active chat mentions while leaving historical citations readable).
- **MVP searchability (amends [0006](0006-metadata-card.md))**: A **Library Document** becomes searchable and injectable in **AI Chat** as soon as its **Ingestion Status** reaches `ready`, without waiting for **Metadata Card** confirmation. Metadata Card extraction and confirmation remain a separate later slice.
- **`@mention` scoping & `Library` toggle in AI Chat**: Typing `@` in the chat composer opens a keyboard-navigable popover of `ready` **Library Documents** (showing `ingesting`/`failed` items disabled with status). Selected items appear as removable chips. When one or more Library Documents are mentioned, retrieval is strictly scoped to those documents; when none are mentioned, a `Library` toggle (default ON when at least one `ready` document exists) lets AI Chat search across all `ready` Library Documents.
- **Inline/expandable Library Citations**: Persist **Library Citations** (document title, page span, heading, verbatim **Passage** quote) alongside web sources on each assistant message and render them in **AI Chat**. An in-app PDF viewer with page highlighting ([0003](0003-analysis-session-workspace.md)) is deferred to a later slice.

## Success

An Analyst drags one or more Surabaya regulation PDFs into `< Library`, watches them transition from `ingesting` to `ready`, renames or deletes documents cleanly (including mid-ingest), `@mentions` a specific Library Document in **AI Chat**, and receives grounded answers with persisted **Library Citations** quoting the exact document and page span.
