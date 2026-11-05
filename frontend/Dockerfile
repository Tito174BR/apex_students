# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace frontend --include-workspace-root=false

# --- dev: hot-reload via Vite dev server ---
FROM dependencies AS dev
COPY frontend ./frontend
EXPOSE 5173
CMD ["npm", "run", "dev", "--workspace", "frontend", "--", "--host", "0.0.0.0"]

# --- build: static assets ---
FROM dependencies AS build
COPY frontend ./frontend
RUN npm run build --workspace frontend

# --- prod: serve static assets + proxy /api to the backend ---
FROM nginx:1.27-alpine AS prod
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
