# 0055 — Tiptap editor on Markdown, client-side export

Status: accepted; amended by 0057
Date: 2026-12-02

## Context

Product decision [0021](../product/0021-document-styles-and-export.md) asks for three fixed styles shown as they will look, and export to Word, Markdown, and PDF. The Analysis Document is a plain `<Textarea>` over a string, and the draft and save logic ([0043](0043-document-draft-state-model.md), [0050](0050-stash-unsaved-drafts-on-expiry.md)) works on that string.

## Decision

- Analysis Document content is Markdown. The stored string and the API don't change.
- The editor is Tiptap (`@tiptap/react`, `@tiptap/markdown`), limited to heading level 2, paragraph, bold, italic, and lists. It loads Markdown and emits Markdown on change, so the draft engine keeps working on a string. When content changes from outside (such as "Add to document"), the editor re-syncs without losing the cursor or undo history.
- Export runs in the browser: Markdown downloads the string, Word is built with the `docx` package from the editor's document, and PDF uses a print stylesheet plus `window.print()`. No API route is added.

## Consequences

Three new dependencies, all in `apps/platform`. Server-side formats such as LaTeX would need a new decision. Markdown the editor can't show (tables, deeper headings) is turned into the closest allowed style the first time the document is edited.
