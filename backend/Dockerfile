# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace backend --include-workspace-root=false

# --- dev: hot-reload via `nest start --watch` ---
FROM dependencies AS dev
COPY backend ./backend
EXPOSE 3000
CMD ["npm", "run", "start:dev", "--workspace", "backend"]

# --- build: compile to dist/ ---
FROM dependencies AS build
COPY backend ./backend
RUN npm run build --workspace backend

# --- prod: run the compiled app ---
FROM node:22-bookworm-slim AS prod-dependencies
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace backend --include-workspace-root=false --omit=dev

FROM prod-dependencies AS prod
COPY --from=build /app/backend/dist ./backend/dist
EXPOSE 3000
CMD ["node", "backend/dist/main.js"]
