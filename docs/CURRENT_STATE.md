# Estado atual

Revisado em: 2026-09-27

Este documento descreve somente o que existe no código.

## Implementado

- monorepo npm com workspaces `backend` e `frontend`;
- API NestJS com prefixo `/api/v1`;
- frontend Vue 3 com proxy de desenvolvimento para `/api`;
- monólito modular com Core separado de HTTP;
- validação inicial de disciplina por Exam Blueprint;
- decisão inicial de próxima atividade com sinais de mastery, retention, pré-requisito e misconception;
- validação do ciclo de estado de Study Session;
- cliente HTTP e tipos iniciais preparados no frontend;
- testes unitários de regras e testes e2e da API;
- Dockerfiles e Compose de desenvolvimento.

## Parcial

- o blueprint ENEM 2026 usa categorias iniciais, mas a fonte oficial ainda está marcada como pendente;
- o motor de estudo contém uma política pequena e determinística, ainda sem persistência ou histórico;
- sessões validam transições, mas ainda não são salvas nem possuem checkpoint;
- os tipos do frontend são manuais e deverão evoluir para schema gerado quando o contrato crescer.

## Não implementado

- autenticação, autorização e RBAC;
- Student Profile e onboarding;
- PostgreSQL, migrations e repositories;
- Redis, filas e worker;
- ingestão e governança de conteúdo;
- RAG, providers de IA e budgets;
- memória, grafo, scheduler cognitivo e ML;
- observabilidade de produto e realtime.

Esses itens são direção futura, não capacidades disponíveis.
