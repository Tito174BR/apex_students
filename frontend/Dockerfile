# syntax=docker/dockerfile:1

# Yarn 1.22 já vem na imagem oficial do Node (mesma versão do packageManager).
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json yarn.lock ./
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
COPY frontend ./frontend
RUN yarn workspace @app-estudantes/frontend build

# --- prod: nginx serve o PWA e faz proxy de /api para o backend ---
FROM nginx:1.27-alpine AS prod
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
