# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable
ENV YARN_NODE_LINKER=node-modules

# --- dev: hot-reload via `nest start --watch` ---
FROM base AS dev
COPY package.json yarn.lock ./
RUN yarn install --immutable
COPY . .
EXPOSE 3000
CMD ["yarn", "start:dev"]

# --- build: compile to dist/ ---
FROM base AS build
COPY package.json yarn.lock ./
RUN yarn install --immutable
COPY . .
RUN yarn build

# --- prod: run the compiled app ---
FROM base AS prod
ENV NODE_ENV=production
COPY package.json yarn.lock ./
RUN yarn install --immutable
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["yarn", "start:prod"]
