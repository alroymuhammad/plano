# Tooling

- Package manager: pnpm only. Add deps with `pnpm --filter <name> add`, root tooling with `pnpm add -Dw`.
- `pnpm lint` — oxlint. Must pass. Custom rules live in the local plugin `tooling/oxlint/plano.mjs` (decision 0012).
- `pnpm format` — `oxlint --fix`, then oxfmt (writes files). Run before committing. `pnpm format:check` checks formatting without writing.
- `pnpm build` — builds/typechecks all apps. Must pass.
- Pre-commit hook (decision 0060): Husky runs `pnpm format:check`, `pnpm lint`, and `pnpm build` via `.husky/pre-commit` (installed by `pnpm install` via `prepare`).
- CI/CD (decision 0060): `.github/workflows/ci-cd.yml` runs format check, lint, build, and automated tests on `main`, then deploys to the VPS via GHCR and SSH. Set repo variable `DEPLOY_ENABLED=false` to skip deploys while keeping CI active, or trigger `workflow_dispatch` with `action: stop` to run `docker compose down` without deleting volumes.
- Dev: `docker compose up -d` starts Postgres (`localhost:54329`) and Qdrant (REST on `localhost:6333`, dashboard at `http://localhost:6333/dashboard`, gRPC on `6334`). Then `pnpm db:migrate`, then `pnpm dev:api`, `pnpm dev:platform`.
- Qdrant and embeddings env (decisions 0020, 0026): `QDRANT_URL` (default `http://localhost:6333`) and `QDRANT_API_KEY` configure the Qdrant client in `packages/agents`. The key is sent only when set: leave it empty for local Qdrant, set it for Qdrant Cloud. `OPENAI_API_KEY` and `OPENAI_BASE_URL` (default `https://api.openai.com/v1`) are for embeddings only, called directly on OpenAI (decision 0026); chat models use `GATEWAY_*`. A Qdrant collection built with another embedding model must be dropped and re-ingested.
- Evals (decisions 0019, 0028, 0029, 0040, 0061): `pnpm eval:find-docs [caseId ...] [--no-judge]` (same as `pnpm --filter @plano/agents eval`) runs the live Find Documents pipeline for each case in `src/evals/find-documents/cases.ts` and scores it. It spends Tavily credits (up to 18 calls per in-scope case), so pass case ids while iterating. `pnpm eval:chat [caseId ...] [--no-judge]` (same as `pnpm --filter @plano/agents eval:chat`) seeds the fixture Library (`packages/agents/data/eval-fixtures/perwali-surabaya-89-2024.pdf` and `perda-surabaya-8-2018.pdf`, gitignored) once into Qdrant collection `passages_eval_library_chat` under `eval-library-chat-analyst` (requires local Postgres and Qdrant), runs 3 repeats per case through `runAgent` with web search off, and reports deterministic and judge scores and run metadata to Lens (`--no-judge` skips the judge). With `ANVIA_LENS_*` set, runs, judge calls and every score go to Lens (see Lens below).
- Tests (decision 0024): `pnpm --filter @plano/agents test` runs `src/**/*.test.ts` with Node's test runner through `tsx`. Ingest tests use the local Postgres (`docker compose up -d postgres`, `pnpm db:migrate`) and make no paid calls. Their synthetic-PDF tests need no fixture. The RTRW tests read `packages/agents/data/2025perda3578003.pdf` (gitignored; copy Perda Surabaya 3/2025 there) and skip with a message when it is missing. The `searchLibrary` tests use the same Postgres and Qdrant with generated PDFs and need no fixture. `pnpm --filter api test` runs the API's HTTP tests the same way: routers are built with an injected `Db` and session resolver and called through Hono's `app.request(...)` against the local Postgres. `pnpm --filter platform test` runs the platform's pure-module tests the same way, with no browser (decision 0052). Its `*.test.tsx` component tests render on happy-dom through `src/lib/test-dom.ts` (decision 0056).
- Library uploads (decisions 0038, 0060): with all four `R2_*` vars unset, the API stores uploaded PDFs in `apps/api/data/library/`; with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` all set, it stores them in Cloudflare R2 (`apps/api/src/lib/file-store.ts`; a partial set fails at startup). OCR language data in `apps/api/data/tessdata/` (both gitignored). Ingestion runs in-process after `POST /library/upload` returns `202`; on startup the API marks rows left `ingesting` as `failed`, and a job that runs past 20 minutes is aborted and marked `failed` (decision 0044).
- OCR (product 0011) reads scanned pages in Indonesian with tesseract.js. The first ingest that OCRs a page downloads `ind.traineddata` (about 1.2 MB gzipped) from the jsDelivr CDN into `packages/agents/data/tessdata/` (gitignored; tests and evals pass this folder as `ocrDataDir`). Every ingest that OCRs a page checks the file's sha256 against `OCR_LANG_SHA256` (`constants.ts`) first. A mismatch deletes the file and fails the ingest; the next run downloads it again. That first run needs network; later runs read the cached file and work offline. The tesseract.js build script is disabled in `pnpm-workspace.yaml` (`allowBuilds`).
- Lens (optional tracing, decision 0013): copy `lens/.env.example` to `lens/.env` with fresh secrets, `pnpm lens:up`, open `http://localhost:8082`, create a project key, set `ANVIA_LENS_*` in `.env`. Lens is a no-op while `ANVIA_LENS_*` is unset, and `createLens()` warns. Once it is set, Lens throws without a service name, so `createLens()` defaults it to `plano` (override with `ANVIA_LENS_SERVICE_NAME`). `createLens()` captures prompt, response, and tool bodies (`full`); set `ANVIA_LENS_CAPTURE_MODE=safe` for timing, usage, and ids only (decision 0039). `lens/docker-compose.yml` is vendored upstream; only local edits are the project name and no `rslave` bind propagation (fails on WSL Docker).
- Ops CLIs (decision 0060): `pnpm user:create --email <e> --password <p> [--name <n>]` and `pnpm user:delete --email <e>` add and remove Analysts against `DATABASE_URL` (production sets `DISABLE_SIGNUP=true`). `pnpm --filter api backup:r2 [--key <k>] [--file <dump>] [--retention-days <n>]` uploads a Postgres dump (from `--file` or stdin) to R2 under `backups/` and prunes old ones; `scripts/backup-postgres.sh` wraps it on the VPS (see `scripts/README.md`).
- DB: `pnpm db:generate` (migration from schema), `pnpm db:migrate` (apply), `pnpm db:studio` (Drizzle Studio browser UI).
- Style: no semicolons, single quotes, a blank line before and after every `if` (decision 0012), no nested ternaries, no conditional spread (`...(x && {...})`, `...(x ? a : b)`); use an `if` instead. Lint enforces all three. Match surrounding code. No single-line `//` comments; name things so they don't need one.

## Commits

[Karma format](https://karma-runner.github.io/6.4/dev/git-commit-msg.html):

```
<type>(<scope>): <subject>

<body>

<footer>
```

- `type`: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`.
- `scope`: the area touched, e.g. `api`, `platform`, `db`, `ui`, `auth`, `docs`. Optional.
- `subject`: imperative, lowercase, no trailing period, ≤ 72 chars.
- `body` (optional): what and why, not how. `footer` (optional): `Closes #123`, `BREAKING CHANGE: ...`.
- Small commits: one logical change each. Split unrelated changes, and keep docs with the code they describe.
- `pnpm format`, `pnpm lint`, `pnpm build` pass before committing.
