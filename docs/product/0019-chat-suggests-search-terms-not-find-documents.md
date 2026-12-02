# 0019 — AI Chat suggests search terms instead of offering Find Documents

Status: accepted (supersedes the Find Documents clause of 0015)
Date: 2026-12-02

## Problem

AI Chat presents Find Documents as something it can do: its greeting promises to "find candidate documents", and its Abstention offers Find Documents. Find Documents is a separate pipeline with its own panel ([0013](0013-find-documents-sidebar-panel.md)), and AI Chat cannot run it, so the Analyst is promised something chat never delivers.

## Decision

- AI Chat never lists Find Documents as one of its capabilities, in a greeting, an off-topic reply, or anywhere else.
- When no Library Document is mentioned and the Library doesn't support an answer, AI Chat abstains, asks one short question about what the Analyst is looking for, and then suggests 2–4 search keywords or likely document titles (such as "Perda Kota Surabaya No. 8 Tahun 2018 tentang RDTR") for the Analyst to use in Find Documents or a Library upload.
- Suggestions are plain text. Find Documents itself is unchanged.

This supersedes the clause of [0015](0015-inline-citation-markers.md) that says AI Chat "offers Find Documents or web search"; the rest of 0015 stands.

## Success

No AI Chat reply claims it will find or import documents, and every Abstention without mentioned Library Documents ends with a question and concrete keywords or titles.
