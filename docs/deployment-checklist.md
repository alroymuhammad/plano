# Deployment & Setup Checklist

Split into **your human-only / financial tasks** and **guided setup steps** we can do together, based on [decision 0060](decision/0060-deployment-and-ci-cd.md).

## 1. Your Tasks (Accounts, Billing & Financial Caps)

Only you can do these because they require your identity, payment method, and account logins:

- [ ] **Cloudflare account** (1 account covers Domain + DNS + R2):
  - [ ] Register `<myname>.com` on **Cloudflare Registrar** (~$10–20/yr at-cost).
  - [ ] Activate **Cloudflare R2** (requires a card/PayPal on file; free tier is 10 GB storage, 1M writes, 10M reads/mo, $0 egress).
  - [ ] Create a **private** R2 bucket (e.g., `plano-prod`).
  - [ ] Create an R2 **S3 API Token** scoped to `plano-prod` (Object Read & Write) and copy down: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- [ ] **VPS purchase** (pick one — 4 GB RAM, 2+ vCPU, 40+ GB SSD, Ubuntu 24.04 LTS, flat monthly billing):
  - _Hetzner Cloud (Singapore)_ — reliable, fast to Surabaya, ~$6–10/mo.
  - _Netcup_ — strong price/RAM ratio (check Asia/Singapore availability; cheapest tiers are EU/US).
  - _Contabo_ — cheap high-RAM plans (Singapore available; watch for one-time setup fee).
  - _Layerbeat_ — check Singapore/Jakarta availability and flat-rate billing.
  - [ ] Note your VPS public IPv4 address once provisioned.
- [ ] **Cost guardrails (no surprise bills)**:
  - [ ] **GitHub**: confirm Actions spending limit is `$0` (default on Free plan).
  - [ ] **OpenAI**: set a hard monthly spend limit (e.g., $5–10/mo) in Billing → Limits.
  - [ ] **Tavily**: verify you're on the free tier (stops at 1,000 credits/mo without charging).
  - [ ] **Devscale Gateway**: keep an eye on remaining credits (~700 left).

## 2. Guided Setup (We Can Do Together Step-by-Step)

Once you have the domain, R2 token, and VPS IP above, ask me to walk you through (or generate an interactive setup script for) each of these:

- [ ] **Cloudflare DNS**: add `A` record `plano` → `<VPS_IP>` with **DNS only (grey cloud)** so Caddy handles HTTPS and avoids Cloudflare's 100s timeout.
- [ ] **VPS SSH & hardening**: create non-root `deploy` user, configure SSH key login, disable root/password SSH login, enable UFW firewall (`22`, `80`, `443` only — Postgres `5432` and Qdrant `6333` stay internal).
- [ ] **VPS runtime prep**: add 2 GB swap file (OCR OOM cushion), install Docker Engine + Compose plugin, create `/opt/plano/`.
- [ ] **Secrets wiring**:
  - [ ] Generate `BETTER_AUTH_SECRET` and strong Postgres password, write `/opt/plano/.env` (`chmod 600`) on the VPS.
  - [ ] Generate a dedicated GitHub Actions deploy SSH key and add `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` to GitHub repo **Settings → Secrets → Actions**.
- [ ] **Automated backups**: install the daily `pg_dump` → R2 backup cron job (14-day retention) on the VPS.
- [ ] **First deploy & demo accounts**: push to `main`, verify `https://plano.<myname>.com`, create your account + mentor's account via the CLI, and run a live smoke test (upload PDF, ingest, chat with citations).
