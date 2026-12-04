# 0047 — Tavily Remote MCP for Find Documents clarification

Status: accepted (amends 0029; call budget amended by 0061)
Date: 2026-12-02

## Context

In [0009](0009-tavily-web-search.md), `packages/agents` adopted `@tavily/core` behind a single `webSearch` tool (`searchDepth: 'basic'`, `maxResults: 5`, no domain filtering or page extraction). In [0027](0027-find-documents-clarify-by-rule-kind.md) and [0029](0029-find-documents-anchored-evals-and-six-rules.md), the Find Documents `clarify` step used `createWebSearchTool(4)` to identify applicable, in-force Indonesian regulations before planning up to 6 rule searches. Because `webSearch` only returns short snippets and cannot filter by domain or read regulation detail pages, `clarify` could miss whether an RTRW, RDTR, or municipal permit rule on `peraturan.go.id`, `peraturan.bpk.go.id`, or JDIH portals had been revoked (`Dicabut`) or replaced (`Diubah`).

## Decision

- `packages/agents` connects to Tavily's Remote MCP server (`https://mcp.tavily.com/mcp/`, `streamableHttp` transport with Bearer `TAVILY_API_KEY`) via `@anvia/mcp` (`packages/agents/src/mcp/tavily.ts`), and `runAgent` accepts optional `mcpServers` (`@anvia/core/mcp`).
- The Find Documents `clarify` step connects to Tavily Remote MCP per run, passes `tools: []` and `mcpServers: [mcp.server]` to `runAgent`, and always closes the MCP session in a `finally` block on success, error, and `AbortSignal` cancellation.
- Only `search` and `extract` tools are allowlisted (`crawl`, `map`, and other remote tools are filtered out). Total MCP tool calls in `clarify` are capped at 6 in code (`TAVILY_MCP_MAX_CALLS = 6`), amending the 4-call clarification budget in [0029](0029-find-documents-anchored-evals-and-six-rules.md).
- `CLARIFY_INSTRUCTIONS` guides the agent to run domain-filtered searches on official Indonesian regulation portals (`peraturan.go.id`, `peraturan.bpk.go.id`, JDIH sites) and call `extract` on regulation detail pages to verify in-force status.
- `FindDocumentsOptions` exposes an optional `mcpTransport` seam so pipeline tests can run deterministically with an in-memory MCP transport.
- AI Chat's `webSearchTool` and Find Documents' deterministic per-rule `search` step keep `@tavily/core` ([0009](0009-tavily-web-search.md)) unchanged so AI Chat guardrails and structured web citations stay intact.

## Consequences

A Find Documents run makes at most 12 Tavily calls (up to 6 MCP `search`/`extract` calls in `clarify` plus up to 6 deterministic rule searches in `search`), up from 10 in [0029](0029-find-documents-anchored-evals-and-six-rules.md). `packages/agents` depends on `@anvia/mcp` alongside `@tavily/core`, and still loads without `TAVILY_API_KEY` set until a live call runs.
