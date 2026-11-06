# API v1

Base local: `http://localhost:3000/api/v1`.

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

`POST /sessions/transition`

```json
{ "from": "PAUSED", "to": "ACTIVE" }
```

Estados: `ACTIVE`, `PAUSED`, `COMPLETED`, `ABANDONED` e `ARCHIVED`.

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
