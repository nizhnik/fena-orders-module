# syntax=docker/dockerfile:1
# One workspace install, four runnable targets: api, worker, web, migrate.
# api/worker/migrate run TypeScript directly via tsx (no build step), like `pnpm dev`.

FROM node:22-alpine AS base
RUN corepack enable
ENV COREPACK_HOME=/home/node/.cache/corepack
WORKDIR /app
RUN chown node:node /app
USER node

FROM base AS deps
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node packages/contracts/package.json packages/contracts/
COPY --chown=node:node packages/core/package.json packages/core/
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/worker/package.json apps/worker/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node e2e/package.json e2e/
RUN pnpm install --frozen-lockfile

FROM deps AS source
COPY --chown=node:node tsconfig.base.json ./
COPY --chown=node:node packages packages
COPY --chown=node:node apps apps

FROM source AS migrate
WORKDIR /app/apps/api
CMD ["node", "--import", "tsx", "src/migrate-cli.ts"]

FROM source AS api
ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "--import", "tsx", "src/server.ts"]

FROM source AS worker
ENV NODE_ENV=production
WORKDIR /app/apps/worker
CMD ["node", "--import", "tsx", "src/main.ts"]

FROM source AS web-build
# Demo-only switch: shows the dev panel in this production build (the API still gates /dev/*).
ARG VITE_DEV_TOOLS=false
ENV VITE_DEV_TOOLS=$VITE_DEV_TOOLS
RUN pnpm -F @fena/web build

FROM web-build AS web
WORKDIR /app/apps/web
EXPOSE 5173
# vite preview serves dist/ and proxies /api to API_PROXY_TARGET (see vite.config.ts).
CMD ["node_modules/.bin/vite", "preview", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]
