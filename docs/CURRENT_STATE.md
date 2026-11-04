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
- PostgreSQL 17 no Compose e runner de migrations com checksum;
- 29 tabelas de aplicação distribuídas em schemas de domínio;
- PKs, 43 FKs, constraints de cardinalidade, 84 índices e triggers de integridade/auditoria;
- Row-Level Security para dados de estudante, conteúdo e uso de IA;
- adapter OpenAI-compatible para o provider `apex-qwen`;
- endpoints de health, modelos e chat educacional com timeout e budget;
- ports definidos para ML, workers, object storage e Brain MCP.

## Parcial

- o blueprint ENEM 2026 usa categorias iniciais, mas a fonte oficial ainda está marcada como pendente;
- o motor de estudo contém uma política pequena e determinística; o schema está pronto, mas repositories ainda não foram conectados aos endpoints;
- sessões validam transições, mas ainda não são salvas nem possuem checkpoint;
- os tipos do frontend são manuais e deverão evoluir para schema gerado quando o contrato crescer.

## Não implementado

- autenticação, autorização e RBAC;
- Student Profile e onboarding;
- Redis, filas e worker;
- ingestão e governança de conteúdo;
- RAG e governança operacional de prompts;
- memória, grafo, scheduler cognitivo e ML;
- observabilidade de produto e realtime.

Esses itens são direção futura, não capacidades disponíveis.
