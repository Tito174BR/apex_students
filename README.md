# Apex Student

App de estudos com sessões guiadas, tutor socrático e progresso por conceito. Versão do hackathon, publicada em [github.com/Tito174BR/apex_students](https://github.com/Tito174BR/apex_students).

```bash
git clone https://github.com/Tito174BR/apex_students.git
```

Monorepo com dois workspaces Yarn (v1, classic):

- **`backend/`** — API em [NestJS](https://nestjs.com/) e TypeScript.
- **`frontend/`** — frontend em [Vue 3](https://vuejs.org/) + Vite + Pinia + Vue Router.

A API expõe suas rotas sob o prefixo `/api/v1`. Em desenvolvimento, o Vite do frontend faz proxy de `/api` para a API, então o browser sempre fala com `http://localhost:5173` e as chamadas são encaminhadas automaticamente.

## Funcionalidades

- **Site público:** início, `/objetivos` (busca por objetivo), `/ferramentas`, `/planos`, `/grupos`, `/quem-somos` e `/apoie`. Na home, o planejador leva objetivo, horas por semana e prazo para o cadastro (`/comecar?objetivo=&horas=&prazo=`), que já abre com essas escolhas marcadas.
- **Conta e onboarding:** cadastro, login, Google opcional, sessão por cookie HttpOnly e wizard em `/comecar`.
- **Sessão de estudo (`/estudar`):** painel do aluno. A próxima atividade (aprender, praticar, revisar, corrigir um erro, reforçar uma base, avaliar ou avançar) vem de uma política pedagógica determinística (`backend/src/core`) e aparece com o motivo. Tentativas, domínio por conceito e decisões auditáveis.
- **Raio-X do raciocínio:** a IA sugere uma hipótese sobre o erro do aluno. Ela só é gravada em `cognition.misconceptions` quando o aluno confirma, e só misconceptions `CONFIRMED` pesam na próxima atividade. O aluno pode marcá-las como `WEAKENING` ou `RESOLVED`.
- **Tutor socrático:** uma pergunta guia, três pistas liberadas uma por vez e a resposta direta só depois da terceira. Não altera nota nem mastery.
- **Radar do Futuro (`/radar-do-futuro`):** compara a retenção projetada em três cenários. É estimativa, sem persistência.
- **Planos Free, Pro e Apex:** cotas aplicadas ao tutor, com consumo em `GET /users/me/ai-usage` e uso liquidado pelo worker. O enforcement das cotas nas demais chamadas de IA e estudo ainda falta.
- **Social:** perfil público em `/u/:username`, feed, grupos e moderação de denúncias.
- **PWA:** instalável em desktop e celular, sem cache da API.
- **Apex Lens:** extensão de navegador experimental, sem distribuição publicada.

O que já existe e o que falta está em [Estado atual](docs/CURRENT_STATE.md).

As regras de produto estão em [Regras de negócio](BUSINESS_RULES.md), e as rotas em [API](docs/API.md).

## Estrutura

```
.
├── backend/          # API NestJS, dependências e imagem Docker
├── frontend/         # frontend Vue
├── docs/             # decisões e visão de arquitetura
├── package.json      # workspaces e comandos do monorepo
├── yarn.lock         # lockfile único do monorepo
├── docker-compose.yml      # desenvolvimento: API + worker + frontend + Postgres
└── docker-compose.prod.yml # produção: stack app_estudantes_hackathon
```

Comece por [Estado atual](docs/CURRENT_STATE.md), [Arquitetura](docs/ARCHITECTURE.md), [Domínio](DOMAIN.md), [Regras de negócio](BUSINESS_RULES.md) e [Guia de contribuição](CONTRIBUTING.md).

## Rodando com Docker (recomendado)

Requer Docker e Docker Compose.

```bash
docker compose up --build
```

- API: http://localhost:3000/api/v1/health
- Frontend: http://localhost:5173

O Compose também sobe um `worker` separado para processar a outbox transacional.

Ambos os serviços rodam em modo desenvolvimento: alterações em `backend/src/` recompilam e reiniciam a API (script `start:dev`) e alterações em `frontend/src` são refletidas no navegador pelo Vite (HMR).

Para derrubar:

```bash
docker compose down
```

## Rodando localmente (sem Docker)

A API lê as variáveis de ambiente direto de `process.env` (não usa dotenv), então elas precisam estar exportadas no shell antes de rodar qualquer comando do backend — copiar `.env.example` para `.env` sozinho não é suficiente.

**1. Instale as dependências** (sempre a partir da raiz, sempre com Yarn 1 — `npm i -g yarn` ou `corepack enable`):

```bash
yarn install
```

**2. Suba um Postgres.** O mais simples é usar só o serviço de banco do Compose (não precisa subir API nem frontend em container):

```bash
cp .env.example .env
docker compose up -d database
```

As rotas de IA (tutor, Raio-X e pistas socráticas) precisam de `AI_API_KEY` no `.env` (`AI_BASE_URL` e `AI_MODEL` têm padrão em `backend/src/platform/config/ai-config.ts`). hCaptcha e Google são opcionais: sem `HCAPTCHA_SECRET_KEY`/`GOOGLE_CLIENT_ID` os endpoints respondem 503 e os widgets somem do frontend. Configure `HCAPTCHA_SECRET_KEY` e `VITE_HCAPTCHA_SITE_KEY` juntas: com a chave secreta, o backend exige o token do captcha no login e no cadastro, e sem a site key o frontend não tem como enviá-lo. Nunca versione o `.env`.

**3. Exporte as variáveis e rode as migrations** (uma vez, ou sempre que houver migration nova):

```bash
set -a && source .env && set +a
yarn workspace @app-estudantes/backend db:migrate
```

**4. Suba a API e o frontend em terminais separados.** Cada processo novo precisa das variáveis exportadas de novo (são shells diferentes):

API (terminal 1):

```bash
set -a && source .env && set +a
yarn dev:backend   # http://localhost:3000/api/v1/health
```

Frontend (terminal 2):

```bash
yarn dev:frontend  # http://localhost:5173
```

Worker (terminal 3, depois de compilar o backend e com as variáveis exportadas):

```bash
yarn dev:worker
```

O atalho `yarn dev` (sem variável nenhuma) só inicia o frontend — a API precisa do passo 4 em outro terminal, com as variáveis exportadas.

Para derrubar só o banco: `docker compose down`.

## Testes

```bash
yarn test         # testes unitários de todos os workspaces
yarn test:e2e     # testes e2e de todos os workspaces
yarn run check    # formato, lint, testes e build
```

## Build de produção

```bash
yarn build        # compila backend e frontend
```

As imagens Docker também têm um estágio `prod`: `docker build -f backend/Dockerfile --target prod .` (API) e `docker build -f frontend/Dockerfile --target prod .` (frontend, servido via nginx com proxy de `/api` para o serviço `api`).

## Deploy

O stack de produção usa `docker-compose.prod.yml` com nome próprio, `app_estudantes_hackathon`, para não se misturar com outros stacks do mesmo Docker:

| Serviço    | Porta no host            | Observação                                            |
| ---------- | ------------------------ | ----------------------------------------------------- |
| `web`      | `WEB_PORT` (padrão 8088) | nginx em `0.0.0.0`: serve o PWA e faz proxy de `/api` |
| `api`      | não publicada            | só na rede interna do stack                           |
| `worker`   | não publicada            | processa a outbox                                     |
| `database` | `DB_PORT` (padrão 5434)  | só com o perfil `local-db`                            |

Atualizar uma instalação existente:

```bash
git pull --ff-only
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm api node backend/dist/platform/database/migrate.js
docker compose -f docker-compose.prod.yml up -d
```

Primeira instalação, `.env`, banco novo ou existente, HTTPS e backup: [guia de deploy](docs/DEPLOY.md).

## Convenções do monorepo

- Use Yarn 1 (`packageManager` no `package.json`) a partir da raiz; o único lockfile é o `yarn.lock` da raiz. Não use npm/pnpm para instalar: eles gerariam outro lockfile (ignorado pelo Git).
- Rode a verificação com `yarn run check`: `yarn check` sem `run` é um comando nativo do Yarn 1, não o script do projeto.
- Código da API fica somente em `backend/` e código da interface somente em `frontend/`.
- Comandos compartilhados pertencem ao `package.json` da raiz; comandos específicos pertencem ao workspace.
- Arquivos gerados (`dist`, `coverage`, `node_modules`) não entram no Git.
