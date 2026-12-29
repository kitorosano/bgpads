# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY desktop/package.json ./desktop/package.json
COPY remote/package.json ./remote/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY relay/package.json ./relay/package.json

RUN pnpm install --frozen-lockfile --filter @bgpads/shared --filter @bgpads/relay

COPY packages/shared ./packages/shared
COPY relay ./relay

RUN pnpm --filter @bgpads/shared build \
  && pnpm --filter @bgpads/relay build \
  && pnpm --filter @bgpads/relay --prod deploy --legacy /prod/relay

FROM node:22-alpine AS runner

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0

WORKDIR /app

RUN addgroup -S relay && adduser -S relay -G relay

COPY --from=builder --chown=relay:relay /prod/relay ./

USER relay

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
