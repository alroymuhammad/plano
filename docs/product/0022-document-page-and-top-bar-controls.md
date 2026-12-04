# 0022 — Document page and top bar controls

Status: accepted; amends 0021; amended by 0023, 0024
Date: 2026-12-02

## Problem

The Analysis Document page mixed app controls into the page: the Export button sat beside a "Document" label, and the formatting toolbar sat above the title. The three styles looked alike, so the hierarchy was hard to read. The style called "Body" is also a weak name.

## Decision

- The document shows as a sheet on a desk, on medium and wider screens. The sheet is A4 width (794px) and at least A4 height, with 76px margins, so it reads as the page that Word and PDF export produce. Below the medium breakpoint the sheet fills the width with no desk. The page itself holds no chrome, and print removes the desk and the sheet edge.
- The formatting toolbar and the Export menu sit in the workspace top bar, to the right of the title and save status. Below the medium breakpoint the toolbar hides; Export stays.
- The style "Body" is renamed **Normal text**. The style picker is replaced by one **Subheading** toggle in the top bar: pressed on a Subheading line, not pressed on Normal text. The styles read as Title, Subheading and Normal text, at three clearly different sizes: 40px, 22px and 16px.
- Word, Markdown and PDF export are unchanged in behaviour. The Word file keeps the same proportions: Title 30pt, Subheading 16.5pt, Normal text 12pt.

## Success

An Analyst can read the page as the document: the title is clearly the title, and each Subheading stands out from the Normal text below it. The formatting and Export controls sit in the bar at the top, and the page itself holds no chrome.
