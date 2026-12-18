# ── Stage 1: Build Vite SPA ──────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ── Stage 2: Production Server (Express Proxy + Static SPA) ───────────────
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY package*.json ./
RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/src/core ./src/core
COPY --from=builder /app/src/data ./src/data
COPY --from=builder /app/src/utils ./src/utils

EXPOSE 3001
CMD ["node", "server/proxy.js"]
