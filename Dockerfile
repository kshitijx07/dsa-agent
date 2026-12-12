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
RUN npm ci --only=production && npm cache clean --force

COPY --from=frontend-builder /app/dist ./dist
COPY config ./config
COPY db ./db
COPY ingestion ./ingestion
COPY prompts ./prompts
COPY execution ./execution
COPY services ./services
COPY core ./core
COPY backend ./backend
COPY docs ./docs

USER 10001

EXPOSE 3001

CMD ["node", "backend/server.js"]
