# 0016 — Document save states in the workspace header

Status: accepted
Date: 2026-12-01

## Problem

The workspace header said "Saved" while the Analyst had edits that were not stored yet, so a reader could trust a document that was still unsaved.

## Decision

Refines the auto-save indicator in [0012](0012-documents-workspace.md). The header shows one of: nothing (a blank new document), "Unsaved changes" (edits not sent yet), "Saving…", "Saved", or "Couldn’t save". "Saved" appears only when the stored copy matches what is on screen. After "Couldn’t save", editing again, leaving the title field, or leaving the document tries again; the text stays in the editor.

## Success

The Analyst never sees "Saved" next to text that is not stored, and a failed save never loses what they typed while the page is open.
