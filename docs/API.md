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

## Session

- `POST /sessions` — inicia uma sessão para um objetivo ativo do estudante;
- `GET /sessions/current` — retorna a sessão ativa;
- `GET /sessions/objectives` — lista os objetivos ativos do estudante;
- `GET /sessions/:id/activities` — lista as atividades da sessão;
- `POST /sessions/:id/activities` — cria uma atividade manual na sessão;
- `POST /sessions/:id/next-activity` — calcula, persiste e retorna a próxima atividade a partir dos sinais pedagógicos;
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

```json
{
  "message": "Explique fotossíntese para alguém do ensino médio.",
  "temperature": 0.3,
  "maxOutputTokens": 500
}
```

O limite atual é de 1.000 tokens de saída e 12.000 caracteres de entrada por chamada. A resposta inclui uso de tokens retornado pelo provider.
