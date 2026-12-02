# 0022 — Document page and top bar controls

Status: accepted; amends 0021
Date: 2026-12-02

## Problem

The Analysis Document page mixed app controls into the page: the Export button sat beside a "Document" label, and the formatting toolbar sat above the title. The three styles looked alike, so the hierarchy was hard to read. The style called "Body" is also a weak name.

## Decision

- The page shows the document only: the title, then the content. It is centred at a reading width of 720px.
- The formatting toolbar and the Export menu sit in the workspace top bar, to the right of the title and save status. Below the medium breakpoint the toolbar hides; Export stays.
- The style "Body" is renamed **Normal text**. The styles read as Title, Subheading and Normal text, at three clearly different sizes: 30px, 20px and 16px.
- Word, Markdown and PDF export are unchanged. The Word file uses the same sizes.

## Success

An Analyst can read the page as the document: the title is clearly the title, and each Subheading stands out from the Normal text below it. The formatting and Export controls sit in the bar at the top, and the page itself holds no chrome.
