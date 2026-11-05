# app-estudantes

Aplicação para estudantes, dividida em dois projetos:

- **API** (raiz deste repositório) — backend em [NestJS](https://nestjs.com/), TypeScript, gerenciado com Yarn (Plug'n'Play).
- **`web/`** — frontend em [Vue 3](https://vuejs.org/) + Vite + Pinia + Vue Router, gerenciado com npm.

A API expõe suas rotas sob o prefixo `/api`. Em desenvolvimento, o Vite do frontend faz proxy de `/api` para a API, então o browser sempre fala com `http://localhost:5173` e as chamadas `/api/*` são encaminhadas automaticamente.

## Estrutura

```
.
├── src/              # código-fonte da API (NestJS)
├── test/             # testes e2e da API
├── web/               # frontend Vue (projeto próprio, com seu package.json)
├── Dockerfile         # imagem da API (estágios dev/build/prod)
├── web/Dockerfile     # imagem do frontend (dev/build + nginx em prod)
└── docker-compose.yml # sobe API + frontend juntos, com hot-reload
```

## Rodando com Docker (recomendado)

Requer Docker e Docker Compose.

```bash
docker compose up --build
```

- API: http://localhost:3000/api/hello
- Frontend: http://localhost:5173

Ambos os serviços rodam em modo desenvolvimento com hot-reload: alterações em `src/` reiniciam a API (via `nodemon`) e alterações em `web/src` são refletidas no navegador pelo Vite (HMR).

Para derrubar:

```bash
docker compose down
```

## Rodando localmente (sem Docker)

Em dois terminais separados.

**API** (raiz do repositório):

```bash
yarn install
yarn start:dev        # http://localhost:3000/api
```

**Frontend** (`web/`):

```bash
cd web
npm install
npm run dev            # http://localhost:5173
```

## Testes

**API:**

```bash
yarn test              # testes unitários
yarn test:e2e          # testes end-to-end
yarn test:cov          # cobertura
```

**Frontend** (dentro de `web/`):

```bash
npm run test:unit      # testes unitários (Vitest)
npm run test:e2e       # testes end-to-end (Playwright)
```

## Build de produção

```bash
# API
yarn build && yarn start:prod

# Frontend
cd web && npm run build   # gera web/dist, servido via nginx na imagem de produção
```

As imagens Docker também têm um estágio `prod`: `docker build --target prod .` (API) e `docker build --target prod ./web` (frontend, serve os arquivos estáticos via nginx e faz proxy de `/api` para o serviço `api`).
