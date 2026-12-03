# 0058 — Editor and title focus handed to the top bar by context

Status: accepted; amended by 0059
Date: 2026-12-02

## Context

Product decision [0022](../product/0022-document-page-and-top-bar-controls.md) moves the formatting toolbar and Export into the workspace top bar. The top bar is rendered by the authenticated layout, but the editor is mounted by the document route, and the toolbar needs the editor instance and whether the title field has focus.

## Decision

- The layout holds the editor instance and title focus as state, and passes the setters down through `WorkspaceEditorContext`, the same pattern as `WorkspaceHeaderContext`. The document route calls them from `DocumentEditor`, which clears both when it unmounts.
- Export reads the Markdown from the editor when a format is picked, instead of the layout tracking content on every keystroke.
- The style picker applies its change after its menu closes. Its focus trap would otherwise pull focus back into the menu while the change runs.

## Consequences

The layout re-renders once when the editor mounts and when title focus changes, not on each keystroke. The top bar shows the controls only on the document route.
