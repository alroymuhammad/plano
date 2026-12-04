FROM node:22-slim AS base

WORKDIR /app
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable && corepack prepare pnpm@11.24.0 --activate

FROM base AS deps

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/platform/package.json ./apps/platform/package.json
COPY packages/agents/package.json ./packages/agents/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/observability/package.json ./packages/observability/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/ui/package.json ./packages/ui/package.json

RUN pnpm install --frozen-lockfile --filter api... --filter @plano/db...

FROM base AS tessdata

RUN mkdir -p /tessdata && node -e "\
  const fs = require('node:fs');\
  const zlib = require('node:zlib');\
  const crypto = require('node:crypto');\
  const url = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/ind/4.0.0_best_int/ind.traineddata.gz';\
  const expected = '431ad6931126cfd70a35db57eb14823c090fc6174e0eaf1f400dd06b9cb1baf3';\
  fetch(url).then(async (res) => {\
    if (!res.ok) throw new Error('HTTP ' + res.status);\
    const data = zlib.gunzipSync(Buffer.from(await res.arrayBuffer()));\
    const hash = crypto.createHash('sha256').update(data).digest('hex');\
    if (hash !== expected) throw new Error('SHA-256 mismatch: ' + hash);\
    fs.writeFileSync('/tessdata/ind.traineddata', data);\
  }).catch((err) => { console.error(err); process.exit(1); });"

FROM deps AS runner

ENV NODE_ENV=production

COPY apps/api ./apps/api
COPY packages/agents ./packages/agents
COPY packages/db ./packages/db
COPY packages/observability ./packages/observability
COPY packages/shared ./packages/shared
COPY --from=tessdata /tessdata/ind.traineddata ./apps/api/data/tessdata/ind.traineddata

EXPOSE 3000

CMD ["pnpm", "--filter", "api", "start"]
