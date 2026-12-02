# 0015 — Inline citation markers, only cited Library Citations

Status: accepted; Find Documents clause superseded by 0019; citation display amended by 0020
Date: 2026-12-01

## Problem

An AI Chat answer showed every Passage that Library search returned as a Library Citation, about 23 cards, most of them unused. The Analyst can't tell which card backs which claim. The citation rule in [0008](0008-cited-claims-and-abstention.md) also asks for the document's version, but Library Documents have no version, which invites made-up versions.

## Decision

- Each Library claim in an AI Chat answer ends with an inline numbered marker, such as "PBG untuk bangunan tambahan harus memiliki PBG bangunan induk [1]".
- Only the Passages the answer cites become Library Citations, in order of first use, each once. Each card shows its marker number.
- A Library Citation shows document, page, heading, and quote. It shows a version only once Library Documents have one. This supersedes the version clause of 0008; the rest of 0008 stands.
- When the Library lacks the answer, AI Chat abstains and offers Find Documents or web search, instead of answering from the web.

## Success

Citations per answer drop from about 23 to a handful, and every marker in an answer matches a card (`cited-ids-valid` in the Library Chat eval suite).
