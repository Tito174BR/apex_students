# Backend

API NestJS do [app-estudantes](../README.md). Todas as rotas recebem o prefixo `/api/v1`; o endpoint de saúde é `GET /api/v1/health`.

## Desenvolvimento

Execute a partir da raiz do monorepo:

```bash
yarn install
yarn dev:backend
```

A porta padrão é `3000` e pode ser alterada com a variável `PORT`.

## Comandos

```bash
yarn build:backend
yarn dev:worker # processa a outbox e liquida uso do tutor
yarn workspace @app-estudantes/backend test:unit
yarn workspace @app-estudantes/backend test:e2e
yarn workspace @app-estudantes/backend lint
```

O código de produção fica em `src/`, os testes unitários acompanham os arquivos como `*.spec.ts` e os testes de integração ficam em `test/`.

## Endpoints iniciais

- `GET /api/v1/health`: disponibilidade do serviço;
- `GET /api/v1/metrics`: contagens e idade dos jobs da outbox;
- `GET /api/v1/onboarding/catalog/options`: catálogo para revisão por REVIEWER/ADMIN;
- `PATCH /api/v1/onboarding/catalog/options/:kind/:code`: aprova, arquiva ou devolve um item para rascunho;
- `GET /api/v1/system/context`: versão e capacidades disponíveis;
- `POST /api/v1/exams/validate-subject`: valida disciplina contra o blueprint vigente;
- `POST /api/v1/study/next-activity`: produz uma decisão pedagógica determinística;
- `POST /api/v1/sessions/transition`: valida transição do ciclo de uma sessão.
- `GET /api/v1/ai/health`: disponibilidade do provider de IA;
- `GET /api/v1/ai/models`: modelos visíveis pela credencial configurada;
- `POST /api/v1/tutor/chat`: resposta educacional com budget controlado.

O PostgreSQL possui migrations em `src/platform/database/migrations`. Execute `yarn workspace @app-estudantes/backend db:migrate` a partir da raiz.
