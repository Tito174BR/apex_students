# Arquitetura

Status: ACTIVE

## Decisão

O backend é um monólito modular NestJS. A separação é feita por módulos internos coesos, sem criar microsserviços ou packages para cada conceito.

```text
Vue
 │ HTTP /api/v1
 ▼
NestJS controllers
 │
 ▼
Application/modules
 │
 ▼
Core determinístico
 ├─ Exam
 ├─ Study
 └─ Session
```

Hoje não existem banco, fila, worker, IA ou autenticação implementados neste repositório. Quando entrarem, devem ficar atrás de contratos e adapters, sem contaminar o Core com detalhes de framework ou infraestrutura.

## Estrutura do backend

```text
backend/src/
├── core/             # regras puras, sem NestJS ou I/O
├── modules/          # controllers e orquestração por capacidade
├── platform/http/    # configuração transversal da API
├── app.module.ts
└── main.ts
```

## Dependências permitidas

```text
platform/modules ──▶ core
core ──────────────▶ nada de NestJS, banco, HTTP ou frontend
frontend ──────────▶ contrato HTTP /api/v1
```

Controllers devem validar a entrada, chamar uma regra/use-case e mapear a resposta. Regras de exame, progressão, retenção e estado de sessão pertencem ao Core.

## Contrato com o frontend

O frontend possui um cliente HTTP inicial em `frontend/src/lib/api.ts` e tipos em `frontend/src/types/api.ts`. Isso permite desenvolver telas sem acoplar componentes diretamente a `fetch` ou ao endereço interno do backend.

Enquanto houver apenas dois consumidores no mesmo repositório, os contratos permanecem pequenos e explícitos. Um workspace compartilhado só será criado quando geração de schema ou reutilização justificar o custo.

## Evolução

As próximas fronteiras candidatas são Identity/Access, Student, Content e persistência. PostgreSQL, Redis, worker, RAG e IA são visão futura, não estado atual.

Decisões permanentes ficam em `docs/adr/`.
