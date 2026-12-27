# The server side as one image with three parts, started with the same settings:
# the API (the default command), the code-execution worker
# (node apps/sandbox/dist/main.js) and the web app (node scripts/serve-web.mjs).
# GitHub builds it (.github/workflows/image.yml), never the server. Nothing
# secret goes in, and the app builds people download live in /data, outside it.
FROM node:24-bookworm-slim AS base
# openssl: Prisma's engines. tini: reaps what the sandbox's child processes leave.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS source
ENV CI=true
COPY package.json ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
# Learn's built-in plugins (docs/learn.md): the web app bundles them, the API reads their outline.
COPY plugins ./plugins
COPY apps/api ./apps/api
COPY apps/sandbox ./apps/sandbox
COPY apps/web ./apps/web

FROM source AS web
RUN pnpm install --frozen-lockfile --filter '@offerpath/web...'
# With no VITE_OFFERPATH_API_URL it calls port 50005 of the address it is opened at.
RUN pnpm --filter '@offerpath/web...' build

# The build tools stay in: the Prisma CLI among them applies the migrations.
FROM source AS server
RUN pnpm install --frozen-lockfile --filter '@offerpath/api...' --filter '@offerpath/sandbox-worker...'
RUN pnpm --filter '@offerpath/api...' --filter '@offerpath/sandbox-worker...' build
RUN rm -rf apps/web

FROM base
ENV NODE_ENV=production CHECKPOINT_DISABLE=1 DOWNLOADS_DIR=/data/downloads PLAYGROUNDS_DIR=/data/downloads/playgrounds EXECUTION_WORK_DIR=/tmp/sandbox-runs
COPY --from=server /app /app
COPY --from=web /app/apps/web/dist ./apps/web/dist
COPY scripts/start-api.sh scripts/serve-web.mjs ./scripts/
ENTRYPOINT ["tini", "--"]
CMD ["sh", "scripts/start-api.sh"]
