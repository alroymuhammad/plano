# 0061 — Find Documents extract step and Tavily MCP retry

Status: accepted (amends 0027, 0047)
Date: 2026-12-04

## Context

The find-documents evals failed `relevance-grounded` because the answer step wrote each relevance line from search snippets alone. Regulation detail pages on BPK and JDIH hold only metadata and an abstract, so nothing named the provision that matters for the request. Clarify also always weighed "building law", which padded answers with framework rules. One case crashed on `Version negotiation probe failed: fetch failed`, a network failure during the MCP handshake. Our error kept only the top message, so the real cause was lost, and nothing retried.

## Decision

- The plan gives each rule a `topic`: a short Indonesian phrase built from the request, such as "garis sempadan bangunan rumah tinggal".
- The per-rule search query ends in `pdf`, so download links rank higher.
- The search sub-pipeline becomes `clarify → plan → queries → search → select → extract → answer`:
  - `select` is a completion that picks each rule's document, `url` and `pdfUrl` from the search results. It is the old answer step without relevance.
  - `extract` is code only (`workflows/find-documents/extract.ts`). For each selected document it calls `@tavily/core` `extract` once, with `query: topic` and `chunksPerSource: 3` (`EXTRACT_CHUNKS_PER_SOURCE`).
    - URLs are tried in this order: `pdfUrl`, then the JDIH Surabaya download page derived from `/peraturan/<id>` (used only for reading, never shown), then the detail page, which is flagged `detail_page`.
    - A failed extract marks the document `unreadable` and does not fail the run.
    - The passages stay in the stage output, for Lens and the eval judge.
  - `answer` writes each relevance line from the passages (product [0025](../product/0025-find-documents-relevance-from-provisions.md)).
- Clarify picks rule kinds only from what the request asks. A kind is not needed just because it is listed. Amends [0027](0027-find-documents-clarify-by-rule-kind.md).
- `connectTavilyMcp` retries once after 500 ms, only when the cause chain shows a network or timeout failure and never on 401 or 403. Its error message carries the full cause chain, with error codes.
- No new UI stage: `select`, `extract` and `answer` all report the `answer` stage.

## Consequences

- A run makes at most 18 Tavily calls (6 MCP in clarify, 6 searches, 6 extracts), up from 12 in [0047](0047-tavily-mcp-for-find-documents-clarify.md).
- A run makes one more model call, because select and answer are now separate.
- The eval run carries the extracted text, and the `relevance-grounded` judge grades each line against it.
- Amendment detection (a newer rule changing the selected one) is still not handled.
