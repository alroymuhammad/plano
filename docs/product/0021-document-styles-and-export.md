# 0021 — Fixed document styles and export

Status: accepted; amended by 0022
Date: 2026-12-02

## Problem

The Analysis Document is a plain text box. Text added from AI Chat shows raw Markdown symbols, and the Analyst can't take the draft out of Plano as a file to hand in.

## Decision

- An Analysis Document has three styles: **Title** (the title field, one per document), **Subheading**, and **Body**. Inline formatting is limited to bold, italic, and bulleted or numbered lists. Any other heading level, pasted or added from AI Chat, becomes a Subheading.
- An **Export** button sits directly in the document header, not inside a ⋯ menu, and offers Word (.docx), Markdown (.md), and PDF.
- Word maps Title, Subheading, and Body to its Title, Heading 2, and Normal styles. PDF goes through the browser's print dialog ("Save as PDF") and shows only the title and content.
- Citations stay inline as text. There is no reference list at the end.
- Files are named after the document title, minus characters not allowed in file names. An untitled document exports as `Untitled`.

## Success

An Analyst exports a draft to Word, Markdown, or PDF in two clicks, and each file shows the same headings, formatting, and inline citations as the editor.
