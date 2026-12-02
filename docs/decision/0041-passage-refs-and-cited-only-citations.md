# 0041 — Passage refs and cited-only Library Citations

Status: accepted; quote and marker parts superseded by 0054
Date: 2026-12-01

## Context

AI Chat saved every Passage that any `searchLibrary` call returned as a Library Citation, about 23 per answer, most never used. Product decision 0015 asks for inline numbered markers and only the cited Passages as Library Citations. The agent needs a short, stable number to cite, and the API needs to map that number back to a Passage without rewriting streamed text.

## Decision

- **Refs come from the tool.** Each `searchLibrary` tool instance numbers the Passages it returns: a new Passage gets the next `ref` (1, 2, …), and a Passage returned again keeps its `ref`. The tool is created per turn (`createChatTools` per request, per eval case), so refs are unique within a turn and start at 1.
- **The agent writes `[ref]` markers.** `BASE_INSTRUCTION` and the tool description ask for `[2]` after each Library claim, `[2][5]` for several.
- **The AI Chat service saves only cited Passages.** At the end of a turn it reads the markers from the reply (`citationRefs` in `@plano/shared`), keeps those that match a retrieved Passage, in order of first use and deduplicated, and saves them before web sources. Markers for unretrieved Passages are dropped. The reply text is saved unchanged.
- **Library Citations carry their `ref`** (optional, so older rows still load), and the card shows `[ref]` so each card matches its marker. Card order is first use, but the numbers are the agent's refs and may skip.
- **Eval:** `cited-ids-valid` (deterministic) passes when every marker maps to a Passage retrieved in the turn and every paragraph quoting a retrieved Passage carries a marker. `citations-per-answer` counts the cited Passages the service would save. This extends decision 0040's metric list.

## Consequences

The answer and its cards always agree without rewriting streamed text, at the cost of card numbers that are not always 1..n. Web sources are still saved whenever webSearch ran; they have no markers.
