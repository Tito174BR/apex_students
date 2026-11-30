#!/usr/bin/env bash
# Clona o banco de produção (Postgres 17 da VM, porta 5434) para o banco local do compose
# (serviço `database`, profile local-db). Só lê a produção; o banco local é apagado e recriado.
#
#   SOURCE_DATABASE_URL='postgresql://app_estudantes:<senha>@<ip-da-vm>:5434/app_estudantes' yarn db:clone
#
# pg_dump e pg_restore rodam dentro do container local (Postgres 17, mesma versão da produção).
set -euo pipefail
cd "$(dirname "$0")/.."

: "${SOURCE_DATABASE_URL:?defina SOURCE_DATABASE_URL com a URL do banco de produção}"

compose=(docker compose --profile local-db)
"${compose[@]}" up -d --wait database

# Dump primeiro: se a produção não responder, o banco local fica como estava.
"${compose[@]}" exec -T -e SOURCE_DATABASE_URL database sh -euc '
  dump=/tmp/clone.dump
  echo "Baixando a produção..."
  pg_dump --format=custom --no-owner "$SOURCE_DATABASE_URL" --file="$dump"

  echo "Recriando $POSTGRES_DB local..."
  psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d postgres \
    -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)" \
    -c "CREATE DATABASE \"$POSTGRES_DB\""
  # Roles da 002: os GRANTs e as policies do dump apontam para eles.
  psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d postgres -c "
    DO \$\$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '\''app_runtime'\'') THEN
        CREATE ROLE app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '\''app_worker'\'') THEN
        CREATE ROLE app_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '\''app_readonly'\'') THEN
        CREATE ROLE app_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF;
    END \$\$"

  echo "Restaurando..."
  pg_restore --no-owner --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$dump"
  rm -f "$dump"
  psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At \
    -c "SELECT count(*) || '\'' migrations, última: '\'' || max(name) FROM platform.schema_migrations"
'
echo "Pronto. Se o código local tiver migrations novas: yarn db:migrate"
