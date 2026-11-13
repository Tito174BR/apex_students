# Roadmap

## Fundação atual

- monólito modular;
- `/api/v1`;
- regras iniciais de Exam, Study e Session;
- contratos iniciais para o frontend;
- documentação e gate `npm run check`.
- PostgreSQL, schema relacional, auditoria e RLS;
- adapter inicial do tutor para Apex Qwen;
- ports para worker, RustFS, Brain MCP e ML Python.

## Entregas recentes

Em 2026-11-06, a sequência de commits do Radar do Futuro entregou uma fatia
vertical completa: regra determinística de retenção no Core, endpoint, tela,
comparação de cenários e teste e2e. Essa entrega segue o plano de expandir as
decisões pedagógicas com testes e começar a substituir o scaffold visual por
fluxos reais.

Na mesma sequência foi criada a primeira versão do Apex Lens, uma extensão de
navegador que exibe conteúdo relacionado ao Radar e possui um contrato
educacional próprio. O Apex Lens é uma iniciativa nova, ainda fora das etapas
priorizadas abaixo; antes de expandi-lo, a decisão deve ser registrada como
escopo do produto.

## Padrão de entrega reaproveitável

Para features que atravessam backend, frontend e integrações, o padrão que
funcionou foi:

1. começar pela regra pura e determinística no Core, com teste unitário;
2. expor um contrato pequeno por um controller fino;
3. ligar a tela por tipos, cliente HTTP e rota explícitos;
4. cobrir a jornada principal com teste e2e;
5. manter integrações externas isoladas em sua própria fronteira;
6. atualizar o estado atual e o roadmap no mesmo ciclo.

Esse padrão pode ser copiado. O código específico do Apex Lens não deve ser
copiado para outras features sem antes confirmar o caso de uso, a autorização
e o contrato de dados.

## Entregas de fundação concluídas

1. repositories validados contra PostgreSQL real, incluindo contexto transacional de RLS;
2. planos persistidos e cotas aplicadas ao tutor com liquidação assíncrona;
3. catálogo de onboarding persistido, aprovado/versionado e com revisão por REVIEWER/ADMIN;
4. worker com liquidação de IA e geração idempotente de próxima atividade de estudo;
5. jornada adaptativa persistida com checkpoints, tentativas e estado por conceito;
6. grupos sociais e moderação administrativa com denúncias, ocultação e restauração;
7. health operacional com estado do banco e backlog da outbox.

## Próxima etapa

1. validar os repositories contra fontes oficiais versionadas e ampliar o catálogo para todas as modalidades;
2. adicionar métricas de produto e heartbeat/latência do worker;
3. aplicar limites dos planos a objetivos e atividades;
4. avançar content governance, RAG e memória cognitiva;
5. substituir o scaffold visual restante por jornadas de produto completas.

## Depois da validação do Core

- content governance e RAG;
- worker e tarefas assíncronas;
- adapter S3 para RustFS;
- memória e contexto cognitivo;
- IA com contratos, budgets e fallback;
- ML apenas com dados, avaliação e fallback determinístico.
