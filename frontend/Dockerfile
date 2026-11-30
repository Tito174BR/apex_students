# syntax=docker/dockerfile:1

# Yarn 1.22 já vem na imagem oficial do Node (mesma versão do packageManager).
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json yarn.lock .yarnrc ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn,sharing=locked \
    yarn install --frozen-lockfile --non-interactive

# --- dev: hot-reload via Vite dev server ---
FROM dependencies AS dev
COPY frontend ./frontend
EXPOSE 5173
CMD ["yarn", "workspace", "@app-estudantes/frontend", "dev", "--host", "0.0.0.0"]

# --- build: assets estáticos + manifest e service worker do PWA ---
FROM dependencies AS build
# Chaves públicas que o Vite embute no bundle.
ARG VITE_HCAPTCHA_SITE_KEY=
ARG VITE_GOOGLE_CLIENT_ID=
ENV VITE_HCAPTCHA_SITE_KEY=$VITE_HCAPTCHA_SITE_KEY \
    VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID
COPY frontend ./frontend
RUN test -n "$VITE_HCAPTCHA_SITE_KEY" || { echo "VITE_HCAPTCHA_SITE_KEY is required for a production build" >&2; exit 1; }
# vue-tsc e vite em sequência (run-s) e heap limitado: o build em paralelo estourava a RAM do notebook.
ENV NODE_OPTIONS=--max-old-space-size=3072
RUN yarn workspace @app-estudantes/frontend build

# --- prod: nginx serve o PWA e faz proxy de /api para o backend ---
FROM nginx:1.27-alpine AS prod
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/templates/default.conf.template
ENV API_UPSTREAM=http://api:3000 \
    WEB_LISTEN_ADDRESS=0.0.0.0 \
    WEB_LISTEN_PORT=80
EXPOSE 80
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- "http://127.0.0.1:${WEB_LISTEN_PORT}/healthz" || exit 1
