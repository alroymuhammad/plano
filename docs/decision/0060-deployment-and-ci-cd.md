# 0060 — Single-VPS Docker deployment, R2 storage, invite-only auth, and CI/CD

Status: accepted (amends 0025)
Date: 2026-12-03

## Context

Plano is a demo and final-assignment app accessed by the author, a mentor, and invited test users ([product 0001](../product/0001-mvp-scope-and-first-user.md)). `apps/api` runs an in-process PDF + Indonesian Tesseract OCR ingestion runner up to 20 minutes per job ([0038](0038-in-process-library-ingestion-and-delete.md)) and SSE chat streaming, so it requires a persistent Node process rather than serverless functions. `apps/platform` is a static Vite SPA calling `/api/*` with Better Auth session cookies ([0035](0035-plano-auth-cookie-prefix.md)). We need predictable flat-rate hosting, zero surprise bills, off-box PDF and database durability, strict protection against uninvited users spending AI credits, and low-friction push-to-main delivery.

## Decision

- **Hosting and topology**: Single production-only VPS (4 GB RAM, 2 GB swap, flat-rate billing, Singapore/Asia preferred for latency to Surabaya) running Docker Compose with four services: `caddy`, `api`, `postgres` (17-alpine), and `qdrant` (v1.20.2). No staging environment; verification uses a test account in production and local Docker Compose for development.
- **Domain and reverse proxy**: Serve Plano on a dedicated subdomain (`plano.<domain>`) with Cloudflare Registrar and Cloudflare DNS in DNS-only (grey cloud) mode so Caddy provisions Let's Encrypt HTTPS directly and long SSE/upload requests avoid Cloudflare's 100s proxy timeout. Caddy serves `apps/platform` static files (`dist/`) with SPA fallback and proxies `/api/*` to `api:3000` (stripping `/api`), keeping auth cookies first-party on one origin.
- **API container runtime**: Run `apps/api` in Docker with `tsx` honoring `PORT` (default `3000`), with Indonesian OCR data (`ind.traineddata`) baked into the image. Deploy runs `pnpm db:migrate` before starting the new `api` container and accepts a ~5s restart window (`recoverInterrupted()` handles in-flight jobs per [0038](0038-in-process-library-ingestion-and-delete.md)).
- **Object storage and backups (amends [0025](0025-defer-file-store-area-payload-and-locking.md))**: Wire a private Cloudflare R2 bucket behind a small file-store abstraction in `apps/api` (falling back to local disk when `R2_*` env vars are unset in dev/tests). Run a daily VPS cron job that uploads a gzipped `pg_dump` to a private R2 backup prefix with 14-day retention; Qdrant remains rebuildable from Postgres and R2 ([0020](0020-qdrant-vectors-postgres-source.md)).
- **Invite-only access**: Disable public signup in production (`DISABLE_SIGNUP=true` in `apps/api/src/auth.ts`, hiding/blocking `/signup` in `apps/platform`). Provision and remove invited demo accounts via CLI scripts (`user:create`, `user:delete`) run against the VPS container.
- **Observability**: Anvia Lens ([0013](0013-anvia-lens.md)) stays strictly local-only for development and evals and is not deployed to the VPS.
- **Secrets and VPS security**: Store all runtime secrets only in `/opt/plano/.env` (`chmod 600`, never committed). GitHub Actions stores only SSH deploy credentials (`VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY`). UFW exposes only ports `22` (key-only SSH, password auth disabled), `80`, and `443`; Postgres (`5432`) and Qdrant (`6333`) stay on Docker's internal network only.
- **CI/CD and pre-commit**:
  - Local pre-commit via Husky (`lint-staged` / format, `pnpm lint`, `pnpm build`).
  - GitHub Actions on push to `main`: CI gate runs lint, format check, `pnpm build`, and automated tests (`platform`, `api`, `@plano/agents` with Postgres + Qdrant service containers; paid evals remain manual/local). Only when CI passes does CD build and push images to GHCR, SSH into the VPS, pull images, run `pnpm db:migrate`, and run `docker compose up -d`. `workflow_dispatch` is also enabled for manual re-deploys.
  - Vendor `dmmulroy/anti-slop` Oxlint rules in a separate commit so new lint rules do not tangle with deployment work.

## Consequences

Flat, predictable monthly cost (domain + single VPS; R2, Cloudflare DNS, and GitHub Actions stay on free tiers with $0 default caps) and a single-origin setup with no CORS or third-party cookie issues. Single-VPS deployment accepts brief (~5s) deploy restarts and relies on daily R2 Postgres dumps rather than managed DB HA, which is appropriate for an invite-only demo. Horizontal scaling or open self-signup later will require replacing the in-process runner ([0038](0038-in-process-library-ingestion-and-delete.md)) and re-enabling/gating signup.
