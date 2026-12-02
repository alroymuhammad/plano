# 0046 — Remove `valid-files` metric and PDF probing from Find Documents evals

Status: accepted (amends 0029)
Date: 2026-12-02

## Context

In [0029](0029-find-documents-anchored-evals-and-six-rules.md), `valid-files` required every returned Find Documents entry to carry a `pdfUrl` that answered an HTTP range probe with a `%PDF-` header of at least 20 KB. Indonesian regulation sites (such as `peraturan.bpk.go.id` and municipal JDIH portals) frequently serve landing pages without direct PDF links, block or throttle automated range requests, or return HTML redirects, making `valid-files` noisy and unrelated to whether the pipeline found the right regulations.

## Decision

- Remove the `valid-files` deterministic metric from `packages/agents/src/evals/find-documents/deterministic.ts`.
- Remove HTTP PDF range-probing (`probePdf`) and the `PdfProbe` / `pdfs` fields from `packages/agents/src/evals/find-documents/eval.ts` and `cases.ts`.
- Keep the remaining four deterministic metrics (`status`, `anchors`, `url-in-source`, `same-region`) and all three judge metrics (`in-force`, `redirect`, `relevance-grounded`) unchanged.

## Consequences

Find Documents eval runs no longer make external range requests to third-party PDF hosts and no longer fail on unreachable or landing-page-only regulation links. Broken or missing direct PDF links are not caught by the eval suite.
