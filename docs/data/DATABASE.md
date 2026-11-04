# PostgreSQL

Status: IMPLEMENTED / FOUNDATION

## Execução

O ambiente local usa PostgreSQL 17. A migration é transacional, ordenada por nome e protegida por checksum em `platform.schema_migrations`.

```bash
docker compose up -d database
npm run db:migrate --workspace @app-estudantes/backend
```

## Segurança

Existem roles de grupo sem login:

- `app_runtime`: API;
- `app_worker`: processamento assíncrono;
- `app_readonly`: operação e diagnóstico.

Em produção, crie logins separados e conceda somente a role adequada. O usuário que executa migrations não deve ser usado pela API.

Toda transação com dados protegidos deve configurar o contexto a partir da identidade já autenticada pelo servidor:

```sql
BEGIN;
SET LOCAL ROLE app_runtime;
SELECT set_config('app.current_user_id', $1, true);
SELECT set_config('app.current_role', $2, true);
-- queries do repository
COMMIT;
```

Nunca aceite `app.current_role` diretamente do cliente. O valor deve vir da autorização resolvida pelo backend.

RLS é forçado nas tabelas pessoais. Catálogo e blueprints são leitura compartilhada; escrita administrativa deve usar credenciais próprias.

## Integridade além de FKs

Triggers impedem:

- tópico filho em outra disciplina;
- ciclo de pré-requisitos;
- tópico habilitado sem sua disciplina no blueprint;
- tentativa atribuída a outro estudante;
- aprovação de fonte sem análise e chunk válido.

Mudanças sensíveis em usuários, fontes, blueprints, sessões e mastery geram auditoria.
