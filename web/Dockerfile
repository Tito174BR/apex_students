# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app

# --- dev: hot-reload via Vite dev server ---
FROM base AS dev
COPY package.json package-lock.json ./
RUN npm install
COPY . .
EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host"]

# --- build: static assets ---
FROM base AS build
COPY package.json package-lock.json ./
RUN npm install
COPY . .
RUN npm run build

# --- prod: serve static assets + proxy /api to the backend ---
FROM nginx:1.27-alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
