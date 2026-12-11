# Production image. Staging on Railway uses Dockerfile.staging instead.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml* ./
RUN corepack enable && pnpm install --frozen-lockfile

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Official launch day for the legal pages (YYYY-MM-DD); empty shows "takes effect on launch".
ARG VITE_LEGAL_EFFECTIVE_DATE=
ENV VITE_LEGAL_EFFECTIVE_DATE=$VITE_LEGAL_EFFECTIVE_DATE
RUN corepack enable && pnpm exec prisma generate && pnpm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S app && adduser -S app -G app
# Vite writes the client to client/dist; the server serves ./dist in production.
COPY --from=build /app/client/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
# JSON storage lives in dist-server/backend/data by default (or STORAGE_DATA_DIR).
# Create it owned by the runtime user; mount a volume here to keep data.
RUN mkdir -p /app/dist-server/backend/data && chown app:app /app/dist-server/backend/data
VOLUME ["/app/dist-server/backend/data"]
USER app
EXPOSE 3000
HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "dist-server/backend/server.js"]
