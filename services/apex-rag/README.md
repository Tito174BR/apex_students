# APEX RAG

Serviço FastAPI de índice e recuperação. Guarda documentos, chunks e embeddings
num SQLite próprio (`DB_PATH`). Sessões, memórias e conversas ficam no PostgreSQL
do backend; este serviço não acessa o PostgreSQL.

O contrato de embeddings e recuperação fica em `rag_core.py` e é compartilhado
com o laboratório local `rag_lab`. Isso mantém modelo, dimensão, normalização
`float32`, chunking e Reciprocal Rank Fusion compatíveis entre laboratório e
serviço. O laboratório não inicializa FastAPI, Qwen, PostgreSQL, NestJS ou AWS.

O serviço só indexa e recupera (`/retrieve`); não chama LLM. O backend monta o
prompt e escolhe o modelo pelo roteador de IA.

O manual completo do laboratório está em [RAG_LAB.md](RAG_LAB.md).

## Segurança multi-tenant

Todas as rotas de dados exigem simultaneamente:

- `Authorization: Bearer <token interno>`;
- `X-Apex-Agent-Identity: <JWT curto assinado pelo Nest>`.

A claim exige `sub`, `org`, `sid`, `role`, `iat`, `exp` e `jti`, com issuer e
audience configurados. O header antigo `X-APEX-USER-ID` não é aceito.

Documentos SQLite sem `organization_id` permanecem invisíveis. Documentos
privados só entram na lista de candidatos do proprietário; documentos da
organização ficam limitados ao tenant assinado. O filtro antecede o ranking.

O serviço é só motor de índice e recuperação (ADR 011). Quem decide o que entra
no índice e o que cada usuário recupera é o backend: ele só manda indexar
documento `PRIVATE` ou compartilhado já aprovado por revisão humana, e todo
`/retrieve` traz `document_ids` obrigatório com os documentos autorizados. Lotes
do LAB importados por `OWNER`/`ADMIN` entram na recuperação da própria
organização. `DELETE /documents/{id}` é idempotente. O serviço não acessa o
PostgreSQL.

## Testes locais

```bash
set -euo pipefail
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m unittest -v \
  test_multitenancy.py test_rag_lab.py test_knowledge_import.py
python3.12 -m py_compile \
  app.py rag_core.py \
  knowledge_import.py rag_lab/*.py
docker compose config >/dev/null
```

O Compose mantém a API em `127.0.0.1:8091`, usa um worker e não contém valores
secretos. `data/`, `models/`, `secrets/` e `.venv/` são ignorados pelo Git.

## Container

| Item | Valor |
|------|-------|
| Porta | `8091` (`/health` sem autenticação) |
| `DB_PATH` | SQLite, ex.: `/data/rag.sqlite` (volume) |
| `EMBED_CACHE_DIR` | cache do modelo, ex.: `/models` (volume; algumas centenas de MB, baixado na primeira subida) |
| `RAG_TOKEN_FILE` | arquivo com o mesmo valor de `RAG_INTERNAL_TOKEN` do backend |
| `AGENT_IDENTITY_SECRET_FILE` | arquivo com o mesmo valor de `AGENT_IDENTITY_SECRET` |
| `AGENT_IDENTITY_ISSUER` / `_AUDIENCE` | `apex-backend` / `apex-rag` |

A imagem escuta em `127.0.0.1` (rede host no Linux). Em rede bridge, como no
Windows Server, troque o comando para `--host 0.0.0.0`, como faz
`deploy/compose.windows.yml`, e não publique a porta: só a API a alcança.
Na primeira subida o container precisa de saída para a internet para baixar o
modelo; depois ele fica no volume.

Servidores são amd64; num Mac Apple Silicon compile com a plataforma:

```bash
docker build --platform linux/amd64 -t "$RAG_IMAGE" services/apex-rag
docker push "$RAG_IMAGE"   # ou docker save | docker load na VM
```

Deploy, segredos e migração do `rag.sqlite`: `deploy/README.md`.

## Importação de pacotes do LAB

`POST /imports/knowledge/batches` aceita um lote JSON exportado pelo LAB. A
rota exige o bearer interno e a identidade curta assinada já usados pelas
demais rotas. Apenas `OWNER` ou `ADMIN` importam ou revertem lotes.

A organização vem exclusivamente da claim `org`; o schema rejeita campos não
declarados, inclusive uma organização enviada pelo pacote. Modelo, dimensão,
normalização e parâmetros de chunk são verificados antes da escrita. Cada lote
é transacional e idempotente. `POST /imports/knowledge/batches/{batch_id}/rollback`
remove somente documentos criados pelo lote que não estejam preservados por
outro lote ativo.
