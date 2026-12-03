# 0059 — Subheading toggle replaces the style picker

Status: accepted
Date: 2026-12-03

## Context

Decision [0058](0058-editor-handoff-to-top-bar.md) hands the editor and title focus to the top bar. Its style picker lived in a menu, so it applied its change after the menu closed, because its focus trap would otherwise pull focus back into the menu. Product [0022](../product/0022-document-page-and-top-bar-controls.md) replaces the picker with one Subheading toggle.

## Decision

- The style picker is gone. The top bar has one Subheading toggle with no menu, as product 0022 describes.
- The 0058 bullet "The style picker applies its change after its menu closes" no longer applies. The toggle has no menu and no focus trap to work around.
- The other 0058 decisions are unchanged.

## Consequences

The top bar needs no menu state or focus handling for styles. The toggle applies its change directly.
