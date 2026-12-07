# Plano

Plano is an AI-assisted research workspace for urban and regional planning (planology) analysis. Analysts draft **Analysis Documents** backed by **Library Documents** (regulatory and planning PDFs), run **AI Chat** with verifiable **Library Citations** that link directly to exact PDF pages and **Passages**, and discover external regulations through **Find Documents**.

> **Live platform:** If you prefer not to run Plano locally, you can use the hosted instance at [https://plano.alroyspace.com](https://plano.alroyspace.com).

## Core Features

- **Analysis Documents**: Rich-text **Analysis Draft** editor with document styles and `.docx` export.
- **Library**: Upload regulatory/reference PDFs, automatically extract text (with Indonesian OCR fallback via `tesseract.js` for scanned pages), and index **Passages** in PostgreSQL and Qdrant.
- **AI Chat**: Multi-turn **Chat Threads** grounded in your **Library** with inline **Library Citations** and **Abstention** when evidence is missing.
- **Find Documents**: Search external government and open-web sources by **Jurisdiction Level** and **Source Credibility**, then import confirmed PDFs into your **Library**.

## Architecture

Monorepo managed with `pnpm` workspaces:

```text
apps/
  api/                   Hono HTTP API + Better Auth + ingestion worker
  platform/              React + Vite + TanStack Router web app
packages/
  agents/                Anvia agents, ingestion pipeline, evals
  db/                    Drizzle ORM schema and migrations (PostgreSQL)
  observability/         Logging and Anvia Lens tracing
  shared/                Shared types and helpers
  ui/                    Shared UI components
lens/                    Optional self-hosted Anvia Lens (Docker Compose)
tooling/                 Repo tooling (custom oxlint plugin)
```

## Running Locally on Your Machine

### Prerequisites

- **Node.js** `22+`
- **pnpm** `11+` (`corepack enable` or `npm install -g pnpm`)
- **Docker** and **Docker Compose** (for PostgreSQL and Qdrant)

### 1. Clone and install dependencies

```bash
git clone https://github.com/alroymuhammad/plano.git
cd plano
pnpm install
```

### 2. Start PostgreSQL and Qdrant

```bash
docker compose up -d
```

This starts:

- **PostgreSQL 17** on `localhost:54329`
- **Qdrant** on `localhost:6333` (REST + dashboard at `http://localhost:6333/dashboard`) and `6334` (gRPC)

### 3. Configure environment variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Fill in the required variables in `.env`:

| Variable             | Description                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------- |
| `DATABASE_URL`       | Defaults to `postgres://plano:plano@localhost:54329/plano` (matches `docker-compose.yml`).      |
| `BETTER_AUTH_SECRET` | Random 32+ character secret (e.g. `openssl rand -base64 32`).                                   |
| `BETTER_AUTH_URL`    | API URL, defaults to `http://localhost:3000`.                                                   |
| `PLATFORM_URL`       | Web app URL, defaults to `http://localhost:5173`.                                               |
| `GATEWAY_BASE_URL`   | LLM gateway base URL, defaults to `https://gateway.devscale.id/v1`.                             |
| `GATEWAY_API_KEY`    | API key for the LLM gateway.                                                                    |
| `OPENAI_API_KEY`     | OpenAI API key, used for embeddings (`text-embedding-3-small`) during PDF ingestion and search. |
| `TAVILY_API_KEY`     | Tavily API key, used by **Find Documents** web search.                                          |
| `QDRANT_URL`         | Defaults to `http://localhost:6333` for local Qdrant.                                           |
| `DISABLE_SIGNUP`     | Keep `false` locally so you can create an account from the sign-up page.                        |

> **Using another LLM provider:** By default, `packages/agents/src/utils/model.ts` uses `GATEWAY_BASE_URL` (`https://gateway.devscale.id/v1`) with `DEFAULT_MODEL = 'deepseek-v4.1-flash-1017'` (and `JUDGE_MODEL = 'gpt-6-luna'` for evals). You can point `GATEWAY_BASE_URL` and `GATEWAY_API_KEY` at any OpenAI-compatible provider if you update those model IDs in `packages/agents/src/utils/model.ts`.
>
> Note that `OPENAI_API_KEY` is still called directly on `OPENAI_BASE_URL` (`https://api.openai.com/v1`) for embeddings.

### 4. Run database migrations

```bash
pnpm db:migrate
```

### 5. Start the API and web platform

Run each in its own terminal:

```bash
pnpm dev:api
```

```bash
pnpm dev:platform
```

Open `http://localhost:5173` in your browser and sign up to start using Plano.

You can also create or delete accounts from the CLI:

```bash
pnpm user:create --email analyst@example.com --password your-password --name "Analyst"
pnpm user:delete --email analyst@example.com
```

> **Note on OCR:** The first time you upload a scanned PDF that requires OCR, `tesseract.js` downloads Indonesian language data (`ind.traineddata`, ~1.2 MB) from jsDelivr and caches it locally. Subsequent OCR runs work offline.

## Optional Services

### Anvia Lens (Tracing & Eval Tracking)

Lens is disabled while `ANVIA_LENS_*` variables are empty. To run it locally:

1. Copy `lens/.env.example` to `lens/.env` and set fresh secrets.
2. Start Lens:
   ```bash
   pnpm lens:up
   ```
3. Open `http://localhost:8082`, create a project, and copy its keys into `.env` (`ANVIA_LENS_BASE_URL`, `ANVIA_LENS_PUBLIC_KEY`, `ANVIA_LENS_SECRET_KEY`).

Stop Lens with `pnpm lens:down`.

### Cloudflare R2 (PDF Object Storage)

When `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET` are left empty, uploaded PDFs are stored on local disk in `apps/api/data/library/`. Set all four variables to store PDFs in Cloudflare R2 instead (providing only a partial set will fail at startup).

### Qdrant Cloud

To use Qdrant Cloud instead of local Docker Qdrant, set `QDRANT_URL` to your cluster URL and `QDRANT_API_KEY` to your database API key in `.env`.

## Useful Scripts

### Quality checks

```bash
pnpm format        # Fix lint issues and format with oxfmt
pnpm format:check  # Check formatting without writing
pnpm lint          # Run oxlint
pnpm build         # Build and typecheck all workspaces
```

### Database

```bash
pnpm db:generate   # Generate Drizzle migrations from schema changes
pnpm db:migrate    # Apply pending migrations
pnpm db:studio     # Open Drizzle Studio
```

### Tests & Evals

Ensure local Postgres (`docker compose up -d postgres`) and migrations (`pnpm db:migrate`) are running for database-backed tests:

```bash
pnpm --filter @plano/agents test
pnpm --filter api test
pnpm --filter platform test
```

Evals (make live LLM / Tavily / Qdrant calls):

```bash
pnpm eval:find-docs [caseId ...] [--no-judge]
pnpm eval:chat [caseId ...] [--no-judge]
```
