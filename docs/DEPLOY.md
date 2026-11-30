# Deploy com Docker (VM Windows Server)

Sobe a API, o worker e o frontend com as imagens `prod`, usando `docker-compose.prod.yml`. O stack tem nome próprio (`app_estudantes_hackathon`), então os containers, a rede e o volume não se misturam com outros stacks do mesmo Docker.

| Serviço    | Porta no host            | Observação                               |
| ---------- | ------------------------ | ---------------------------------------- |
| `web`      | `WEB_PORT` (padrão 8088) | nginx: serve o PWA e faz proxy de `/api` |
| `api`      | não publicada            | só acessível pela rede interna do stack  |
| `worker`   | não publicada            | processa a outbox                        |
| `database` | `DB_PORT` (padrão 5434)  | Postgres deste stack, sempre na 5434     |

Comandos em PowerShell, a partir da pasta do repositório.

## 0. Pré-requisitos

```powershell
docker info --format "{{.OSType}}"   # precisa responder: linux
docker compose version               # 2.20 ou mais nova
```

As imagens são Linux (Node, nginx, Postgres). Se responder `windows`, o Docker está em modo de containers Windows e nada sobe.

Confira se as portas estão livres (sem saída = livres):

```powershell
Get-NetTCPConnection -State Listen -LocalPort 8088,5434 -ErrorAction SilentlyContinue
```

Se alguma estiver ocupada, escolha outra em `WEB_PORT`/`DB_PORT`.

## 1. Código

Primeira vez:

```powershell
git clone -c core.autocrlf=false https://github.com/Tito174BR/apex_students.git
cd apex_students
```

Atualizar uma cópia existente:

```powershell
git pull --ff-only
```

O `.gitattributes` força LF. Isso importa: o migrate guarda o checksum de cada `.sql`, e um arquivo com CRLF conta como "migration alterada depois de aplicada".

## 2. `.env`

```powershell
Copy-Item .env.example .env
notepad .env
```

Ajuste:

- `POSTGRES_PASSWORD`: senha forte (obrigatória).
- `AUTH_JWT_SECRET`: segredo aleatório de 32+ caracteres. Sem ele ninguém consegue logar.
- `AI_API_KEY` (ou `GROQ_API_KEY`/`DEEPSEEK_API_KEY`): necessária para tutor, Raio-X e pistas.
- `HCAPTCHA_SECRET_KEY` + `VITE_HCAPTCHA_SITE_KEY`: as duas ou nenhuma. Com só a secreta, ninguém consegue logar nem se cadastrar.
- `GOOGLE_CLIENT_ID` + `VITE_GOOGLE_CLIENT_ID`: as duas ou nenhuma.
- Acrescente as portas, se quiser outras: `WEB_PORT=8088` e `DB_PORT=5434`.

As chaves `VITE_*` entram no bundle durante o build. Mudou alguma? Rode o build do `web` de novo.

A `api` e o `worker` recebem o `.env` inteiro (`env_file`). As URLs de banco (`DATABASE_URL`, `DATABASE_MIGRATION_URL`, `WORKER_DATABASE_URL`), `HOST` e `PORT` são fixadas pelo compose e ignoram o `.env`.

## 3. Banco

O compose sobe sempre o Postgres deste stack, na porta 5434. O banco fica no volume `app_estudantes_hackathon_postgres_data` e escuta na 5434 dentro e fora do container: os outros containers usam `database:5434`; o host, `localhost:5434` (DBeaver, pgAdmin, `psql`). A URL de conexão é montada com `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB`; caracteres especiais na senha (`@ : / # %`) precisam de URL-encoding, por exemplo `@` vira `%40`.

**Antes de rodar o migrate num banco existente:**

1. Faça backup (`pg_dump -Fc`) e confira que ele restaura.
2. As migrations criam ou alteram os schemas `ai`, `billing`, `catalog`, `cognition`, `content`, `exam`, `identity`, `learning`, `platform` e `social`. Se o banco é de **outro sistema** e já tem algum desses nomes, use um banco dedicado no mesmo servidor (`CREATE DATABASE app_estudantes;`) em vez de misturar.
3. Se o banco já é deste app, o migrate aplica só as migrations novas. Se alguma já aplicada tiver conteúdo diferente, ele para com `Migration X changed after it was applied` sem alterar nada.

## 4. Build, migrations e subida

```powershell
docker compose -f docker-compose.prod.yml build
docker compose -f docker-compose.prod.yml run --rm api node backend/dist/platform/database/migrate.js
docker compose -f docker-compose.prod.yml up -d
```

O `run` do migrate sobe o `database` e espera ele ficar saudável antes de rodar.

## 5. Verificação

```powershell
docker compose -f docker-compose.prod.yml ps
curl.exe -s http://localhost:8088/api/v1/health
docker compose -f docker-compose.prod.yml logs --tail 50 api worker
```

O health deve mostrar o banco disponível. Em seguida, abra `http://localhost:8088` no navegador da própria VM e faça um cadastro de teste.

## 6. Acesso de fora da VM: precisa de HTTPS

Em produção o cookie de sessão sai com `Secure`. O navegador só aceita esse cookie em HTTPS ou em `localhost`. Por isso, em `http://IP:8088`, o login "funciona" mas a sessão não fica.

Coloque o stack atrás do proxy HTTPS que já atende a VM (IIS, nginx etc.) num subdomínio próprio, encaminhando para `http://localhost:8088`, e repasse `Host`, `X-Forwarded-For` e `X-Forwarded-Proto`. Depois:

- No painel do hCaptcha, cadastre o hostname novo.
- No Google Cloud, em "Authorized JavaScript origins", cadastre a origem `https://...` nova.

Não abra a porta 5434 no firewall do Windows se o acesso ao banco for só local.

## Operação

Atualizar para uma versão nova, num comando só (backup, pull, build, migrations e subida; para no primeiro erro, também no Windows PowerShell 5.1):

```powershell
$env:COMPOSE_FILE='docker-compose.prod.yml'; git pull --ff-only; if (!$LASTEXITCODE) { docker compose up -d --wait database }; if (!$LASTEXITCODE) { docker compose exec -T database sh -c 'pg_dump -U $POSTGRES_USER -Fc $POSTGRES_DB -f /tmp/backup.dump' }; if (!$LASTEXITCODE) { docker compose cp database:/tmp/backup.dump ".\backup-$(Get-Date -Format yyyyMMdd-HHmm).dump" }; if (!$LASTEXITCODE) { docker compose build }; if (!$LASTEXITCODE) { docker compose run --rm api node backend/dist/platform/database/migrate.js }; if (!$LASTEXITCODE) { docker compose up -d --wait }; docker compose ps
```

Parar sem perder dados (não use `-v`, ele apaga o volume do banco):

```powershell
docker compose -f docker-compose.prod.yml down
```

Backup do banco:

```powershell
docker compose -f docker-compose.prod.yml exec -T database pg_dump -U app_estudantes -Fc app_estudantes -f /tmp/backup.dump
docker compose -f docker-compose.prod.yml cp database:/tmp/backup.dump .\backup.dump
```

O backup é gerado dentro do container e copiado para fora porque o redirecionamento `>` do PowerShell regrava a saída em outra codificação e corrompe o dump.

Clonar a produção para o banco local de desenvolvimento (no Mac/Linux, com Docker; só lê a produção e recria o banco local do compose, profile `local-db`):

```bash
SOURCE_DATABASE_URL='postgresql://app_estudantes:<senha>@<ip-da-vm>:5434/app_estudantes' yarn db:clone
```

A porta 5434 da VM precisa estar acessível da máquina que roda o clone. Se o dump falhar, o banco local fica como estava. Depois, `yarn db:migrate` aplica as migrations que o código local tiver a mais.
