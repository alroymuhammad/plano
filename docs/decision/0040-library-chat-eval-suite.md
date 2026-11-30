# 0040 — Library Chat eval suite

Status: accepted
Date: 2026-11-30

## Context

AI Chat answers from the Analyst's Library using `searchLibrary`, and product decision 0008 sets citation and Abstention targets. Before changing instructions, citation formatting, or RAG tools, we need a repeatable way to measure Library Chat quality on real Surabaya regulations and inspect failures in Lens. The only existing eval suite covers Find Documents (decisions 0028, 0029).

## Decision

- **Suite location and CLI:** `packages/agents/src/evals/library-chat/` mirrors the Find Documents eval suite (`cases.ts`, `deterministic.ts`, `fixture.ts`, `eval.ts`). Run it with `pnpm eval:chat [caseId ...] [--no-judge]` (same as `pnpm --filter @plano/agents eval:chat`).
- **Full-turn target:** Each case runs one full AI Chat agent turn through `runAgent` with `BASE_INSTRUCTION` and `createChatTools` (`librarySearch: true`, `webSearch: false`, and the case's Library scope — either mentioned Library Documents or the whole fixture Library). The run output records the answer text, every `searchLibrary` call and its returned Passages, and the turn's Lens trace reference.
- **Web search off:** The suite measures Library RAG. Enabling web search would blur faithfulness and Abstention scores and spend Tavily credits.
- **Fixture Library:** Two cut Surabaya PDFs (Perwali Kota Surabaya 89/2024, 29 pages; Perda Kota Surabaya 8/2018 RDTR and Peraturan Zonasi, 60 pages cut before LAMPIRAN) live under `packages/agents/data/eval-fixtures/` (gitignored). A one-time seed step ingests them with `createIngestDocumentPipeline` into a dedicated Qdrant collection (`passages_eval_library_chat`) under a fixed eval Analyst ID (`eval-library-chat-analyst`). Because ingestion is keyed by `(analystId, fileHash)`, subsequent runs are a no-op.
- **Deterministic vs judge split:** Deterministic checks (`retrieval-recall`, `quote-verbatim`, `search-use`, `exact-figures`, `scope-respected`, `no-fabrication`, `reply-language`, `citations-per-answer`) live in `deterministic.ts` with no-network unit tests (`deterministic.test.ts`). The LLM-judge metrics live in `judge.ts` and are skipped with `--no-judge`: `faithfulness`, `answer-relevance`, `abstention`, `false-premise`, `redirect`, `no-verdict`. Each asks one yes/no criterion on `JUDGE_MODEL` (decision 0018) without temperature, traced through pipeline observability (`evals/judge-model.ts`, shared with the Find Documents judge), and runs only for the categories it applies to (others pass as not applicable). `faithfulness` sees the Passages retrieved in that turn; `false-premise` and `abstention` cases carry a `judgeNote` saying what the Library lacks.
- **Repeats and reporting:** Each case runs 3 times (`trials: 3`) and reports the mean per metric. Every score is reported to Lens via `client.evalReporter()`, attached to its turn trace, with run metadata (`commitSha`, `fixtureHashes`, `agentModelId`, `judgeModelId`, `caseSetVersion`). The suite is report-only (`exitCode: false`); nothing gates CI until a stable baseline exists.

## Consequences

Every `pnpm eval:chat` run makes live gateway model and OpenAI embedding calls (3 trials per selected case), while fixture ingestion pays its enrichment and embedding cost only once per file hash. Run single case IDs while iterating. Because the suite is report-only, failing metrics surface in stdout and Lens without failing the command.
