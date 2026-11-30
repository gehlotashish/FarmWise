# Backend Dockerfile
FROM node:22-alpine AS base

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./
RUN npm ci

# Production dependencies only
FROM base AS prod-deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Build stage (not needed for JS, but kept for consistency)
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Production image
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

# Create non-root user
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 appuser

# Copy production dependencies and source
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --chown=appuser:nodejs src ./src
COPY --chown=appuser:nodejs package.json ./

USER appuser

EXPOSE 5000

ENV PORT=5000

CMD ["node", "src/server.js"]