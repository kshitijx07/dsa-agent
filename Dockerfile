# Stage 1: Build React 19 + Vite Frontend Bundle
FROM node:22-alpine AS frontend-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Minimal Non-Root Production Runtime
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=frontend-builder --chown=10001:10001 /app/dist ./dist
COPY --chown=10001:10001 config ./config
COPY --chown=10001:10001 db ./db
COPY --chown=10001:10001 ingestion ./ingestion
COPY --chown=10001:10001 prompts ./prompts
COPY --chown=10001:10001 execution ./execution
COPY --chown=10001:10001 services ./services
COPY --chown=10001:10001 core ./core
COPY --chown=10001:10001 backend ./backend
COPY --chown=10001:10001 scripts ./scripts
COPY --chown=10001:10001 docs ./docs

USER 10001

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/health/live >/dev/null || exit 1

CMD ["node", "backend/server.js"]
