# app-estudantes

Monorepo da aplicação para estudantes, composto por dois workspaces npm:

- **`backend/`** — API em [NestJS](https://nestjs.com/) e TypeScript.
- **`frontend/`** — frontend em [Vue 3](https://vuejs.org/) + Vite + Pinia + Vue Router.

A API expõe suas rotas sob o prefixo `/api/v1`. Em desenvolvimento, o Vite do frontend faz proxy de `/api` para a API, então o browser sempre fala com `http://localhost:5173` e as chamadas são encaminhadas automaticamente.

## Estrutura

```
.
├── backend/          # API NestJS, dependências e imagem Docker
├── frontend/         # frontend Vue
├── docs/             # decisões e visão de arquitetura
├── package.json      # workspaces e comandos do monorepo
├── package-lock.json # lockfile único do monorepo
└── docker-compose.yml # sobe API + frontend juntos, com hot-reload
```

Comece por [Estado atual](docs/CURRENT_STATE.md), [Arquitetura](docs/ARCHITECTURE.md), [Domínio](DOMAIN.md), [Regras de negócio](BUSINESS_RULES.md) e [Guia de contribuição](CONTRIBUTING.md).

## Rodando com Docker (recomendado)

Requer Docker e Docker Compose.

```bash
docker compose up --build
```

- API: http://localhost:3000/api/v1/health
- Frontend: http://localhost:5173

Ambos os serviços rodam em modo desenvolvimento com hot-reload: alterações em `backend/src/` reiniciam a API (via `nodemon`) e alterações em `frontend/src` são refletidas no navegador pelo Vite (HMR).

Para derrubar:

```bash
docker compose down
```

## Rodando localmente (sem Docker)

A API lê as variáveis de ambiente direto de `process.env` (não usa dotenv), então elas precisam estar exportadas no shell antes de rodar qualquer comando do backend — copiar `.env.example` para `.env` sozinho não é suficiente.

**1. Instale as dependências** (sempre a partir da raiz, sempre com npm — este projeto não usa Yarn, nem gerenciado via corepack):

```bash
npm install
```

**2. Suba um Postgres.** O mais simples é usar só o serviço de banco do Compose (não precisa subir API nem frontend em container):

```bash
cp .env.example .env
docker compose up -d database
```

**3. Exporte as variáveis e rode as migrations** (uma vez, ou sempre que houver migration nova):

```bash
set -a && source .env && set +a
npm run db:migrate --workspace @app-estudantes/backend
```

**4. Suba a API e o frontend em terminais separados.** Cada processo novo precisa das variáveis exportadas de novo (são shells diferentes):

API (terminal 1):

```bash
set -a && source .env && set +a
npm run dev:backend        # http://localhost:3000/api/v1/health
```

Frontend (terminal 2):

```bash
npm run dev:frontend       # http://localhost:5173
```

O atalho `npm run dev` (sem variável nenhuma) só inicia o frontend — a API precisa do passo 4 em outro terminal, com as variáveis exportadas.

Para derrubar só o banco: `docker compose down`.

## Testes

```bash
npm test                  # testes unitários de todos os workspaces
npm run test:e2e          # testes e2e de todos os workspaces
npm run check             # formato, lint, testes e build
```

## Build de produção

```bash
npm run build            # compila backend e frontend
```

As imagens Docker também têm um estágio `prod`: `docker build -f backend/Dockerfile --target prod .` (API) e `docker build -f frontend/Dockerfile --target prod .` (frontend, servido via nginx com proxy de `/api` para o serviço `api`).

## Convenções do monorepo

- Use npm a partir da raiz; não crie lockfiles dentro dos workspaces.
- Não use Yarn neste projeto — nem instalado direto, nem gerenciado via corepack (`packageManager` no `package.json`, `corepack enable` no Dockerfile etc.). É só npm.
- Código da API fica somente em `backend/` e código da interface somente em `frontend/`.
- Comandos compartilhados pertencem ao `package.json` da raiz; comandos específicos pertencem ao workspace.
- Arquivos gerados (`dist`, `coverage`, `node_modules`) não entram no Git.
