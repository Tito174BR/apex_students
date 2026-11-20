# API v1

Base local: `http://localhost:3000/api/v1`.

## Auth e estudante

- `POST /auth/register` — cria o estudante e uma sessão persistida;
- `POST /auth/login` — autentica por e-mail e senha;
- `POST /auth/google` — valida o ID token e cria/recupera a sessão;
- `GET /auth/session` — retorna a sessão atual;
- `DELETE /auth/session` — revoga a sessão atual;
- `PUT /auth/profile` — atualiza o nome e as preferências do estudante autenticado.

`register`, `login` e `google` devolvem um cookie HttpOnly `apex_session`.
O perfil aceita `name` e um objeto `preferences` com as respostas persistíveis do
onboarding.

## Planos

- `GET /plans` — lista o catálogo persistido de planos e seus limites;
- `GET /users/me/plan` — retorna o plano da conta autenticada.
- `GET /users/me/ai-usage` — retorna o consumo de perguntas e tokens da conta.

## Social

- `GET /social/profiles/:username` — retorna um perfil público;
- `GET /social/profiles/:username/posts` — retorna as publicações públicas do perfil;
- `GET /social/me` — retorna o perfil social da conta autenticada;
- `PUT /social/me` — cria ou atualiza username, bio e visibilidade.
- `GET /social/feed` — lista as publicações recentes de perfis públicos;
- `POST /social/posts` — cria uma publicação autenticada de até 1.000 caracteres.
- `GET /social/groups` — lista grupos públicos e seus membros;
- `POST /social/groups` — cria um grupo público ou privado;
- `POST /social/groups/:slug/join` — entra em um grupo público;
- `GET /social/groups/:slug/posts` — lista as publicações do grupo;
- `DELETE /social/posts/:id` — remove uma publicação do próprio autor;
- `POST /social/posts/:id/reports` — registra uma denúncia autenticada de até 280 caracteres.
- `GET /social/moderation/reports` — lista denúncias abertas para REVIEWER/ADMIN;
- `PATCH /social/moderation/reports/:id` — revisa uma denúncia e opcionalmente oculta/restaura o post.
- `GET /health` — verifica o PostgreSQL e informa jobs pendentes da outbox.
- `GET /metrics` — expõe contagens e idade do backlog por estado da outbox.
- `GET /onboarding/catalog/options` — lista itens e estados do catálogo para REVIEWER/ADMIN.
- `PATCH /onboarding/catalog/options/:kind/:code` — altera `approvalStatus` (`DRAFT`, `APPROVED` ou `ARCHIVED`) e incrementa a versão.

## Sistema

- `GET /health`
- `GET /system/context`

## Exam

`POST /exams/validate-subject`

```json
{ "subject": "Matemática" }
```

## Study

`POST /study/next-activity`

```json
{
  "mastery": 0.7,
  "retention": 0.5,
  "prerequisiteMastery": 0.8,
  "misconceptionCount": 0,
  "reviewDue": true
}
```

Probabilidades usam o intervalo inclusivo de `0` a `1`. `misconceptionCount` deve ser inteiro não negativo.

`POST /study/retention-forecast`

```json
{
  "mastery": 0.6,
  "retention": 0.7,
  "daysUntilGoal": 30
}
```

Retorna curvas estimadas para não revisar, fazer uma revisão curta e praticar. O horizonte deve ser um inteiro entre 1 e 90 dias. A projeção é uma política pedagógica determinística, não uma previsão científica calibrada.

`POST /study/misconceptions` confirma uma hipótese para o estudante autenticado:

```json
{
  "conceptId": "uuid",
  "description": "Confunde numerador e denominador.",
  "confidence": 0.8
}
```

Confirmações repetidas da mesma descrição e conceito incrementam a evidência.
`PATCH /study/misconceptions/:id` aceita `WEAKENING` ou `RESOLVED`.

## Session

- `POST /sessions` — inicia uma sessão para um objetivo ativo do estudante;
- `GET /sessions/current` — retorna a sessão ativa;
- `GET /sessions/objectives` — lista os objetivos ativos do estudante;
- `GET /sessions/progress` — lista o estado cognitivo persistido por conceito;
- `GET /sessions/:id/activities` — lista as atividades da sessão;
- `POST /sessions/:id/activities` — cria uma atividade manual na sessão;
- `POST /sessions/:id/next-activity` — calcula, persiste e retorna a próxima atividade a partir dos sinais pedagógicos; com `{}` usa o estado persistido do estudante.
- `POST /sessions/:id/next-activity/async` — agenda a mesma decisão baseada no estado persistido para o worker e retorna `202` com o identificador do job; a atividade pode ser consultada em `GET /sessions/:id/activities`.
- `POST /sessions/:id/checkpoint` — salva um estado JSON versionado;
- `POST /sessions/:id/attempts/:activityId` — grava uma tentativa e atualiza o estado do conceito;
- `POST /sessions/:id/transition` — persiste uma transição válida;

`POST /sessions/transition`

```json
{ "from": "PAUSED", "to": "ACTIVE" }
```

Estados: `ACTIVE`, `PAUSED`, `COMPLETED`, `ABANDONED` e `ARCHIVED`.

## Decisões pedagógicas

`POST /study/decisions` calcula e persiste uma decisão explicável para uma
sessão autenticada. O payload combina `sessionId` com os mesmos sinais de
`/study/next-activity`; a resposta inclui a decisão e seu identificador.

## IA e tutor

- `GET /ai/health`
- `GET /ai/models`
- `POST /tutor/chat`
- `POST /learning/reasoning/analyze`
- `POST /learning/reasoning/socratic`

O tutor exige sessão autenticada, aplica as cotas do plano da conta e registra o
uso de tokens em `ai.usage_events`.

```json
{
  "message": "Explique fotossíntese para alguém do ensino médio.",
  "temperature": 0.3,
  "maxOutputTokens": 500
}
```

O limite atual é de 1.000 tokens de saída e 12.000 caracteres de entrada por chamada. A resposta inclui uso de tokens retornado pelo provider.

As duas rotas de raciocínio recebem `question`, `studentReasoning`, `givenAnswer?`
e `correctAnswer?`. A primeira devolve uma hipótese validada; a segunda devolve
uma pergunta inicial, exatamente três pistas e a resposta direta. A interface
revela esse conteúdo progressivamente.
