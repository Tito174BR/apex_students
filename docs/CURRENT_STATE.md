# Estado atual

Revisado em: 2026-11-06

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
- ports definidos para ML, workers, object storage e Brain MCP;
- wizard de onboarding no frontend (mock, sem persistência de perfil) com catálogo de cursos/concursos/exames servido por endpoints mock do backend e cacheado no localStorage do cliente;
- verificação de hCaptcha (`POST /auth/captcha/verify`) e de login com Google via ID token (`POST /auth/google`) no backend — ambos opcionais por variável de ambiente: sem `HCAPTCHA_SECRET_KEY`/`GOOGLE_CLIENT_ID` os endpoints respondem 503 e os widgets correspondentes somem no frontend.
- Radar do Futuro com comparação determinística de retenção em três cenários, disponível em `/radar-do-futuro` e sem persistência de dados.
- Apex Lens em primeira versão: extensão de navegador com side panel, manifest e contrato educacional em `backend/src/core/study/lens-request.ts`; a integração atual envia conteúdo para o Radar, sem persistência própria.

## Parcial

- o blueprint ENEM 2026 usa categorias iniciais, mas a fonte oficial ainda está marcada como pendente;
- o motor de estudo contém uma política pequena e determinística; o schema está pronto, mas repositories ainda não foram conectados aos endpoints;
- sessões validam transições, mas ainda não são salvas nem possuem checkpoint;
- os tipos do frontend são manuais e deverão evoluir para schema gerado quando o contrato crescer;
- autenticação: login/cadastro e login com Google são mock no frontend (localStorage, sem senha real verificada contra backend) e o hCaptcha/Google OAuth do backend apenas verificam o token — não existe ainda sessão, RBAC nem persistência de usuário no Postgres.
- as curvas do Radar do Futuro usam uma política pedagógica inicial e ainda não foram calibradas com dados longitudinais reais.
- o Apex Lens é experimental: ainda não possui publicação/distribuição da extensão, autenticação própria, persistência, governança de conteúdo ou contrato versionado com fontes externas.

## Não implementado

- Student Profile persistido (o onboarding hoje descarta as respostas ao finalizar, exceto nome/e-mail da conta mock);
- Redis, filas e worker;
- ingestão e governança de conteúdo;
- RAG e governança operacional de prompts;
- memória, grafo, scheduler cognitivo e ML;
- observabilidade de produto e realtime.
- operação completa do Apex Lens, incluindo distribuição, permissões, segurança e ciclo de versões.

## Decisões de escopo recentes

- O Radar do Futuro é uma evolução planejada do Core de Study: mantém cálculo determinístico, expõe estimativas como estimativas e possui cobertura e2e.
- O Apex Lens é uma iniciativa nova, não prevista explicitamente no roadmap original. Pode ser continuado, mas deve ser tratado como experimento até haver decisão de produto e critérios de segurança para a extensão.
- A forma de implementação do parceiro é reutilizável: fatia vertical pequena, regra testável primeiro, contrato HTTP explícito, tela isolada, teste da jornada e documentação no mesmo ciclo.

Esses itens são direção futura, não capacidades disponíveis.
