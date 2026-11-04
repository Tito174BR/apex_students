# Mapa do schema

## `identity`

- `users` 1:1 `student_profiles`;
- `users` 1:N `auth_sessions`.

## `catalog`

- `subjects` 1:N `topics`;
- `topics` 1:N `concepts`;
- `concepts` N:N `concepts` por `concept_prerequisites`.

## `content`

- `sources` 1:N `documents`;
- `documents` 1:N `chunks`;
- `claims` N:N `sources` por `claim_sources`.

## `exam`

- `exams` 1:N `blueprints`;
- `blueprints` N:N `subjects`;
- `blueprints` N:N `topics`;
- cada blueprint aponta para uma fonte oficial.

## `learning`

- estudantes N:N objetivos por `student_objectives`;
- estudante 1:N `study_sessions`;
- sessão 1:N `session_checkpoints` e `activities`;
- atividade 1:N `attempts`.

## `cognition`

- estudante N:N conceitos por `student_concept_state`;
- estudante 1:N misconceptions, memories e decisions;
- sessão pode agrupar memories e decisions.

## `ai`

- estudante 1:N conversations;
- conversation 1:N messages;
- uso é registrado em `usage_events` sem depender da permanência da conversa.

## `platform`

- `schema_migrations`: histórico imutável de migrations;
- `audit_log`: trilha de alterações críticas;
- `outbox_jobs`: entrega confiável de tarefas para workers.
