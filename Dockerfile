# ---- frontend build ----
FROM node:20-bookworm-slim AS frontend-build
WORKDIR /app
# BUILD_TAG is baked into the frontend at build time (see docker-compose.yml
# build.args and scripts/deploy.sh) so the running app can show which build
# is live — Footer.jsx reads it back out as import.meta.env.VITE_BUILD_TAG.
ARG BUILD_TAG=dev
ENV VITE_BUILD_TAG=$BUILD_TAG
COPY package.json package-lock.json ./
RUN npm install
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# ---- backend deps ----
FROM node:20-bookworm-slim AS backend-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# ---- final image: postgres + node backend + nginx, all in one container ----
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      postgresql postgresql-contrib nginx \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/index.js backend/db.js backend/ollama.js backend/dailyTips.js ./backend/
COPY --from=backend-deps /app/backend/node_modules ./backend/node_modules
COPY --from=frontend-build /app/dist /usr/share/nginx/html

COPY docker/nginx.conf /etc/nginx/sites-enabled/default
COPY docker/schema.sql /app/db/schema.sql
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

ENV PGDATA=/var/lib/postgresql/data
# Without this, Express's default error handler sends the full stack trace
# (internal file paths, library versions) back in the HTTP response body to
# whoever triggered the error — verified by triggering one deliberately.
# "production" here is just Express's dev/prod switch, unrelated to which
# TapStudy deployment (homelab vs public demo) this image is running as.
ENV NODE_ENV=production
VOLUME ["/var/lib/postgresql/data"]
EXPOSE 80

ENTRYPOINT ["/entrypoint.sh"]
