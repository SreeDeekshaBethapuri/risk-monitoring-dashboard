# Production image for the Next.js frontend, using `output: "standalone"`
# (see next.config.ts) so the runtime image only needs the traced
# server bundle, not the full node_modules tree.
#
# NEXT_PUBLIC_* variables are inlined into the client bundle at BUILD
# time, not read at container start — pass NEXT_PUBLIC_API_BASE_URL as
# a build arg (docker-compose.yml does this) and rebuild the image if
# the backend's public URL changes.

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS builder
WORKDIR /app
ARG NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# Docker sets HOSTNAME to the container id by default, which the
# standalone server picks up and binds to instead of all interfaces —
# breaking both 127.0.0.1 (healthcheck) and container-to-container
# calls even though the published port still happens to work. Force it.
ENV HOSTNAME=0.0.0.0

# node:22-slim already ships a "node" user (uid 1000) — reuse it
# instead of creating a new one, since that uid is already taken.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/dashboard').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
