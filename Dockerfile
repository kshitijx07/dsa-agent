# Stage 1: Build Frontend Assets
FROM node:22-alpine AS frontend-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: Production Minimal Security Runtime
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

# Copy production package manifests & install non-dev dependencies
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Copy backend & core modules and compiled dist bundle
COPY --from=frontend-builder /app/dist ./dist
COPY backend ./backend
COPY core ./core
COPY docs ./docs

# Run as non-root unprivileged node user (UID 10001)
USER 10001

EXPOSE 3001

CMD ["node", "backend/server.js"]
