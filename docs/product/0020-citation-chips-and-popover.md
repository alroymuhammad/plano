# 0020 — Citation chips with a quote popover

Status: accepted (amends 0015)
Date: 2026-12-02

## Problem

AI Chat answers show `[2]` markers as plain text and hide Library Citations in a collapsed "Sources" card, so the Analyst can't check a claim where they read it. Answers also repeat long verbatim quotes in their prose, which makes them bulky in the narrow chat panel.

## Decision

- Each cited claim ends with an inline chip. A claim with one citation shows a short label (document type, Pasal, page), such as `RDTR · Ps. 12(3) · p. 42`. A claim with several shows numbered chips (`❝ 1` `❝ 2`).
- Hovering or tapping a chip opens a popover: full document title, heading and page span, and the verbatim sentence the claim relies on. When only a whole Passage is cited, the popover shows it clamped to about four lines. No "Open in PDF" until the PDF viewer exists.
- Web claims get chips too, styled apart from Library chips (globe icon and hostname), so web text never looks like Library evidence.
- The "Sources" card is removed. It stays only for older messages whose citations have no marker.
- Answers paraphrase and leave the verbatim text to the popover. They use compact Markdown: headings only for long answers that cover several topics, bold only for figures such as KDB 60%.
- Copy and "Add to document" turn chips into readable inline citations, such as `(RDTR, Ps. 12 ayat (3), p. 42)`, and a web chip into `(hostname)`.

## Success

Every chip opens a quote that appears word for word in its Passage, no answer shows a "Sources" card, and text added to an Analysis Document carries readable citations, not `[2]` markers.
