# 0012 — Analysis Documents workspace and sidebar navigation

Status: accepted
Date: 2026-11-29

## Problem

An Analyst needs to create, browse, edit, rename, and delete their editable Analysis Documents without losing track of which document is open or cluttering the sidebar with a generic "Editor" tab. At the same time, the codebase already uses the term and table `document` for Library Documents (uploaded regulation PDFs), creating a domain naming collision if left unclarified.

## Decision

Adopt a Jenni.ai-style Documents workspace anchored on a single `/document` umbrella route, keeping each **Analysis Document** 1-to-1 with an **Analysis Session** (extending [0003](0003-analysis-session-workspace.md)) and distinct from **Library Documents** ([0004](0004-library-and-document-tiers.md)):

- **Umbrella routes**: Replace `/editor` with `/document` (fresh blank `"Untitled"` workspace) and `/document/$documentId` (open stored Analysis Document). Landing on `/` redirects to the most recently updated `/document/$documentId`, or `/document` when none exist. _Superseded by [0018](0018-one-landing-rule.md)._
- **No "Editor" sidebar item**: Remove the highlighted `"Editor"` navigation link from the left sidebar. While editing, no primary nav item appears selected; the active Analysis Document is identified by its title in the top workspace header and the editor heading.
- **In-sidebar `< Documents` drill-down**: Clicking **Documents >** transitions the left sidebar into a `< Documents` view with a back button, `+` new button, `Search docs…` filter, active document highlight, and per-item Rename / Delete actions (hard delete with confirmation; deleting the active document navigates to `/document`).
- **Lazy creation on first title**: `+ New` opens `/document` as an unsaved `"Untitled"` workspace. Storing happens via `POST /documents` once the Analyst enters a non-empty title, immediately updating the URL to `/document/$documentId` (`replace: true`). Leaving with an empty title stores nothing.
- **Auto-save**: Subsequent title and content edits persist via debounced auto-save (`PATCH /documents/:id`) with a subtle saving/saved indicator. Clearing a saved document's title reverts to the last saved title on blur rather than saving an empty title.

## Success

An Analyst opens Plano, creates an Analysis Document simply by typing a title, edits it with automatic persistence, switches between Analysis Documents via the `< Documents` sidebar drill-down, searches, renames, and deletes documents without ever seeing an "Editor" nav highlight or colliding with Library Documents.
