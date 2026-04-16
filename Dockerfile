# Stage 1: Build frontend
FROM node:22-slim AS build

WORKDIR /app
COPY package*.json ./
COPY packages/ packages/
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Production server
FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends dumb-init && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy only production files
COPY package*.json ./
COPY packages/ packages/
RUN npm ci --omit=dev

COPY server/ server/
COPY --from=build /app/dist dist/

# Non-root user for security
RUN addgroup --system app && adduser --system --ingroup app app
RUN mkdir -p /data && chown app:app /data
USER app

ENV NODE_ENV=production
ENV DATABASE_PATH=/data/bela.db
ENV PORT=3000

EXPOSE 3000

CMD ["dumb-init", "node", "server/index.js"]
