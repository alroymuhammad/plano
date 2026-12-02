# Packages (`packages/*`)

## Structure

Each package lives in `packages/<name>/` as `package.json` + `index.ts` (add files only as needed), named `@plano/<name>`.

## Rules

- Consumed as TypeScript source. No build step, no `dist`.
- `index.ts` is the only public entry. Import from `@plano/<name>`, never from deep paths.
- Shared types (exported, or used by more than one file) live in the package's `types.ts`, next to `index.ts`. `index.ts` re-exports the public ones.
- Anvia deps live in the package that owns the concern:
  - `agents` — `@anvia/core`, `@anvia/mcp`, `@anvia/openai` (chat through the gateway, decision 0018; embeddings directly on OpenAI, decision 0026), `@anvia/qdrant` (decision 0020), `@tavily/core` (decision 0009), `@anvia/studio` (dev only)
  - `ui` — `@anvia/react`, `@anvia/react-ui`, `@anvia/client` (decision 0033)
  - `observability` — `@anvia/lens` (decision 0013). `@anvia/core` is type-only, so it is a devDependency.
  - `db` — `@anvia/memory-drizzle` for agent memory (decision 0011), with its `@anvia/core` peer; otherwise `drizzle-orm` + `postgres` (decision 0007)
  - Exception: `apps/api` — `@anvia/server`, `@anvia/client`, to stream agent runs over HTTP (decision 0033)
- Exception: `ui` is a shadcn package. Code lives in `src/` (managed by the shadcn CLI, excluded from oxfmt/oxlint). Import via deep paths: `@plano/ui/components/<name>`, `@plano/ui/hooks/<name>`, `@plano/ui/lib/utils`, `@plano/ui/globals.css`. Hand-written UI lives outside `src/` so it is linted: the chat re-exports `@plano/ui/chat` (`packages/ui/chat.ts`, decision 0033) and `ConfirmDeleteDialog` is `@plano/ui/confirm-delete-dialog` (`packages/ui/confirm-delete-dialog.tsx`). Add components with `pnpm dlx shadcn@latest add <name>` from `packages/ui`; don't hand-edit them.
- Exception: `db` keeps code in `src/` (`client.ts`, `schema.ts`, `anvia-memory.ts`, `library.ts`, `types.ts`); `src/index.ts` is its only public entry. Migrations go in `drizzle/` (decision 0010).
- Exception: `agents` keeps code in `src/` (`core.ts`, `instruction.ts`, `types.ts`, `mcp/`, `tools/`, `workflows/` (one folder per workflow, such as `find-documents/`), `utils/`, `evals/`); `src/index.ts` is its only public entry. The dev-only entries `src/studio.ts`, `src/evals/find-documents/eval.ts`, and `src/evals/library-chat/eval.ts` run from package scripts and are not exported.
- Agent tracing: create one `createLens()` per process from `@plano/observability` and pass its `observability` to `runAgent`, and its `pipelineObservability` to pipelines (`findDocuments(prompt, { observability: pipelineObservability })`). Library code under `agents/src` never imports `observability`. `@plano/observability` is a devDependency of `agents`, used only by the dev entries `agents/src/studio.ts`, `agents/src/evals/find-documents/eval.ts`, and `agents/src/evals/library-chat/eval.ts`. Only `studio.ts` imports `@anvia/studio`. The eval judge takes `pipelineObservability` through `createJudgeMetrics()`, because `gEval` has no observability option.
- `agents` imports the `LibraryStore` type from `@plano/db` with `import type` (decision 0020). `@plano/db` is a devDependency: `studio.ts` and `evals/library-chat/eval.ts` build the store, and the tests create one.
- Each agent tool lives in `agents/src/tools/<name>/`: `index.ts` defines the tool (name, description, input schema) and calls `service.ts`, which holds the logic and external clients. Register it in `tools/tools.ts`. A tool made per Analyst, such as `searchLibrary` (`createSearchLibraryTool(analystId)`), is not in that default list; its caller adds it.
- Packages never import from `apps/*`.
- Add dependencies with `pnpm --filter @plano/<name> add <dep>`.
- Config comes from the caller (env or arguments). Packages don't read app-specific files.

## Database (`packages/db`)

- Every table is defined in `src/schema.ts`. Never change the database by hand.
- After changing `src/schema.ts`: `pnpm db:generate`, review the SQL, then `pnpm db:migrate`. Commit the migration with the schema change.
- Never edit a migration that has been applied; generate a new one.
- Column names are the TS keys (camelCase), matching better-auth's defaults. Exception: the `agent_memory_*` tables re-exported from `@anvia/memory-drizzle` keep its snake_case columns (decision 0011).
