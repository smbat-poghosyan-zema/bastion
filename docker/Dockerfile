# Stage 1: Install dependencies
FROM node:22-alpine AS deps
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/auth-server/package.json ./apps/auth-server/
COPY packages/auth-types/package.json ./packages/auth-types/
COPY packages/auth-core/package.json ./packages/auth-core/
COPY packages/auth-db/package.json ./packages/auth-db/
COPY packages/auth-authz/package.json ./packages/auth-authz/
COPY packages/auth-events/package.json ./packages/auth-events/
COPY packages/auth-observability/package.json ./packages/auth-observability/
COPY packages/auth-sdk/package.json ./packages/auth-sdk/
COPY packages/openapi-spec/package.json ./packages/openapi-spec/
RUN pnpm install --frozen-lockfile

# Stage 2: Build
FROM node:22-alpine AS builder
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN pnpm build

# Stage 3: Production
FROM node:22-alpine AS runner
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/pnpm-lock.yaml ./
COPY --from=builder /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/auth-server/dist ./apps/auth-server/dist
COPY --from=builder /app/apps/auth-server/package.json ./apps/auth-server/
COPY --from=builder /app/packages ./packages

RUN addgroup --system --gid 1001 bastion && \
    adduser --system --uid 1001 bastion
USER bastion

EXPOSE 3000
CMD ["node", "apps/auth-server/dist/server.js"]
