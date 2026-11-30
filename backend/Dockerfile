# syntax=docker/dockerfile:1

# Yarn 1.22 já vem na imagem oficial do Node (mesma versão do packageManager).
FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package.json yarn.lock .yarnrc ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json

# shortcut: Yarn 1 não instala um workspace isolado, então vêm as deps dos dois;
# migrar para Yarn 4 (`workspaces focus`) se o tamanho da imagem pesar.
FROM base AS dependencies
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn,sharing=locked \
    yarn install --frozen-lockfile --non-interactive

# --- dev: hot-reload via `nest start --watch` ---
FROM dependencies AS dev
COPY backend ./backend
EXPOSE 3000
CMD ["yarn", "workspace", "@app-estudantes/backend", "start:dev"]

# --- build: compile to dist/ ---
FROM dependencies AS build
COPY backend ./backend
RUN yarn workspace @app-estudantes/backend build

# --- prod: só dependências de runtime + dist, rodando sem root ---
FROM base AS prod-dependencies
ENV NODE_ENV=production
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn,sharing=locked \
    yarn install --frozen-lockfile --non-interactive --production

FROM prod-dependencies AS prod
COPY --from=build /app/backend/dist ./backend/dist
USER node
EXPOSE 3000
# Aplica as migrations antes de subir a API (migrate-and-start).
CMD ["node", "backend/dist/platform/database/migrate-and-start.js"]
