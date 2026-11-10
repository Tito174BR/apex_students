# Estado atual

Revisado em: 2026-11-10

Este documento descreve somente o que existe no código.

## Implementado

- monorepo Yarn 1 com workspaces `backend` e `frontend`;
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
- autenticação de backend com cadastro, login, Google, sessão HttpOnly e logout persistidos;
- perfil inicial do estudante persistido em `identity.student_profiles.preferences` por `PUT /api/v1/auth/profile`;
- sessões de estudo persistidas com início, consulta da sessão ativa, transições e checkpoints;
- tentativas de atividades persistidas com atualização determinística de `student_concept_state`;
- decisões pedagógicas explicáveis persistidas em `cognition.decisions`;
- atividades de sessão criadas manualmente ou geradas pela política pedagógica, com sequência e auditoria da decisão;
- cobertura unitária e e2e para os novos contratos de autenticação e estudo.
- frontend como PWA instalável em Windows, macOS, Linux, Android e iOS (Chrome/Edge pelo diálogo nativo, inclusive no Android com screenshots e ícone monocromático; Safari no macOS por "Adicionar ao Dock"; iOS/iPadOS pela Tela de Início, com splash própria): manifest, ícones, app shell offline em precache, aviso de nova versão sob confirmação, indicador de conexão perdida e barra de título com Window Controls Overlay no desktop. No celular: altura com `dvh`, safe areas do notch, campos com 16px em telas de toque (sem zoom no iOS) e teclado redimensionando o layout. A API nunca é cacheada pelo service worker (ADR-003).

## Parcial

- o blueprint ENEM 2026 usa categorias iniciais, mas a fonte oficial ainda está marcada como pendente;
- o motor de estudo contém uma política pequena e determinística; atividades, tentativas e estado do conceito já estão conectados, mas a jornada ainda depende de objetivos e conceitos catalogados;
- os tipos do frontend são manuais e deverão evoluir para schema gerado quando o contrato crescer;
- autenticação: o frontend ainda usa localStorage e não chama os endpoints reais de sessão; o backend já persiste usuários, perfis e sessões, mas RBAC completo ainda não foi implementado.
- as curvas do Radar do Futuro usam uma política pedagógica inicial e ainda não foram calibradas com dados longitudinais reais.
- o Apex Lens é experimental: ainda não possui publicação/distribuição da extensão, autenticação própria, persistência, governança de conteúdo ou contrato versionado com fontes externas.

## Não implementado

- validação dos repositories contra PostgreSQL real e revisão do contexto transacional de RLS;
- integração completa do wizard de onboarding do frontend com `PUT /api/v1/auth/profile`;
- Redis, filas e worker;
- ingestão e governança de conteúdo;
- RAG e governança operacional de prompts;
- memória, grafo, scheduler cognitivo e ML;
- observabilidade de produto e realtime.
- uso offline de dados do estudante e fila de sincronização: offline, o PWA abre as telas, mas ações que dependem da API ficam indisponíveis.
- operação completa do Apex Lens, incluindo distribuição, permissões, segurança e ciclo de versões.

## Decisões de escopo recentes

- O Radar do Futuro é uma evolução planejada do Core de Study: mantém cálculo determinístico, expõe estimativas como estimativas e possui cobertura e2e.
- O Apex Lens é uma iniciativa nova, não prevista explicitamente no roadmap original. Pode ser continuado, mas deve ser tratado como experimento até haver decisão de produto e critérios de segurança para a extensão.
- A forma de implementação do parceiro é reutilizável: fatia vertical pequena, regra testável primeiro, contrato HTTP explícito, tela isolada, teste da jornada e documentação no mesmo ciclo.

Esses itens são direção futura, não capacidades disponíveis.
