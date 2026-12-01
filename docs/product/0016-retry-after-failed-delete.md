# 0016 — Retry after a failed delete finishes the delete

Status: accepted
Date: 2026-12-01

## Problem

When deleting a Library Document fails ("Delete didn’t finish — try again"), the row looked like an ingestion failure and offered the same Retry, which re-ingested a document the Analyst had chosen to delete.

## Decision

- A Library Document whose delete didn't finish shows a "Delete failed" badge and a "Retry delete" action. It finishes the delete without asking again, since the Analyst already confirmed. Rename and Delete stay available. It can't be searched or mentioned, like any non-`ready` document.
- Uploading the same PDF again shows "Already in your Library" instead of re-ingesting it; the Analyst finishes the delete first.
- A document that takes more than 20 minutes to ingest becomes `failed` with "Processing this PDF took too long — retry". Retry works as for any failed document.
- Amends [0014](0014-library-upload-and-rag-chat.md): Retry applies to failed ingestions only.

## Success

An Analyst whose delete failed can finish it from the same row, and never sees the document start ingesting again.
