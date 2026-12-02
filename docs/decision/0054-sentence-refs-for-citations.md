# 0054 — Sentence refs for Library Citations

Status: accepted (supersedes the quote and marker parts of 0041)
Date: 2026-12-02

## Context

Product decision [0020](../product/0020-citation-chips-and-popover.md) shows the exact sentence a claim relies on. Under [0041](0041-passage-refs-and-cited-only-citations.md), a Library Citation quotes the whole Passage. Having the agent type the phrase back would cost output tokens and need fuzzy matching that can fail. It would also stream badly.

## Decision

- `searchLibrary` returns each Passage split into numbered sentences. The agent cites a sentence as `[ref.n]`, such as `[2.3]`. A bare `[ref]` still cites the whole Passage.
- The API looks up the sentence by its ref, so the saved quote is always word for word. A marker for a Passage or sentence that wasn't returned is dropped, as in 0041.
- Web results are numbered too (`[w1]`), and only the web sources an answer cites are saved, in order of first use.
- A Library Citation stores the sentence index alongside its `ref`. Both are optional, so older rows still load.
- `cited-ids-valid` in the Library Chat eval accepts sentence and web refs.

The rest of 0041 stands: refs are created per turn, and only cited Passages are saved.

## Consequences

Quotes are exact without a verifier call, and markers stay short while streaming. Splitting regulatory text into sentences has to cope with abbreviations such as "No." and "ayat (3)". A bad split gives a shorter or longer quote, never a made-up one.
