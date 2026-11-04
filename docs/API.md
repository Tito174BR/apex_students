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

## Session

`POST /sessions/transition`

```json
{ "from": "PAUSED", "to": "ACTIVE" }
```

Estados: `ACTIVE`, `PAUSED`, `COMPLETED`, `ABANDONED` e `ARCHIVED`.
