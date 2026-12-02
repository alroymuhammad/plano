# 0018 — One landing rule

Status: accepted
Date: 2026-12-02

## Problem

`/` opened the most recently updated Analysis Document, not the one the Analyst was working on. Signing in from a bare `/signin` opened a blank document instead, so there were two ways in and two landing pages.

## Decision

Every way into Plano (`/`, a reopened tab, a bookmark, or signing in without a `redirect`) lands in the same place, resolved in this order:

1. The **last opened** Analysis Document in this browser. A visit counts as opening it once the document loads, including a visit that only views it.
2. Otherwise, the most recently updated Analysis Document.
3. Otherwise, a blank `/document`.

Last opened is stored per Analyst in the browser, not on the server. It survives sign-out and session expiry, so signing back in lands on it. If it no longer exists or isn't the Analyst's, `/` falls back quietly. A direct link to a document that doesn't exist or isn't the Analyst's still shows "Document not found". Signing in with a `redirect` still returns to that link.

This supersedes the landing rule in [0012](0012-documents-workspace.md).

## Success

An Analyst who closes the tab and opens Plano reopens the document they last opened. A fresh browser lands on the most recently updated one. No Analyst lands on another Analyst's document, and no one sees "Document not found" just for opening `/`.
