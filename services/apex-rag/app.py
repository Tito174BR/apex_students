from __future__ import annotations

import hashlib
import heapq
import io
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import uuid
import zipfile

from contextlib import asynccontextmanager, closing
from pathlib import Path

import jwt

from docx import Document
from pypdf import PdfReader

from fastapi import (
    FastAPI, Header, HTTPException,
    File, Form, UploadFile, Depends
)
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from rag_core import (
    DEFAULT_EMBEDDING_MODEL,
    LEXICAL_CANDIDATES,
    SEMANTIC_CANDIDATES,
    blob_to_vector,
    norm,
    normalize_text,
    query_tokens,
    reciprocal_rank_fusion,
    segments,
    vector_to_blob,
)

DB_PATH = os.getenv('DB_PATH', '/data/rag.sqlite')
MODEL = os.getenv(
    'EMBEDDING_MODEL',
    DEFAULT_EMBEDDING_MODEL
)

MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_CHUNKS_PER_FILE = 500
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
LOCK = threading.RLock()
RATE_LOCK = threading.Lock()
RATE_EVENTS: dict[str, list[float]] = {}


def connect():
    db = sqlite3.connect(DB_PATH, timeout=30)
    db.row_factory = sqlite3.Row

    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA journal_mode=WAL')

    db.executescript('''
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      namespace TEXT NOT NULL,
      source TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      embedding_model TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id TEXT NOT NULL
        REFERENCES documents(id) ON DELETE CASCADE,
      namespace TEXT NOT NULL,
      content TEXT NOT NULL,
      vector BLOB NOT NULL
    );

    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts
      USING fts5(content, chunk_id UNINDEXED);

    CREATE INDEX IF NOT EXISTS idx_chunks_ns
      ON chunks(namespace);
    ''')

    # Additive SQLite migration. NULL means quarantined legacy data: every
    # authenticated query below requires an exact organization_id match.
    document_columns = {
        row['name'] for row in db.execute('PRAGMA table_info(documents)')
    }
    for name, declaration in (
        ('organization_id', 'TEXT'),
        ('owner_user_id', 'TEXT'),
        ('visibility', "TEXT CHECK (visibility IN ('PRIVATE','ORGANIZATION'))"),
        ('created_at', 'INTEGER'),
        ('updated_at', 'INTEGER'),
        ('external_document_id', 'TEXT'),
        ('relative_path', 'TEXT'),
        ('text_sha256', 'TEXT'),
        ('document_version', 'INTEGER'),
        ('hierarchy_json', 'TEXT'),
        ('page_count', 'INTEGER'),
        ('embedding_dimension', 'INTEGER'),
        ('import_batch_id', 'TEXT'),
    ):
        if name not in document_columns:
            db.execute(f'ALTER TABLE documents ADD COLUMN {name} {declaration}')
    chunk_columns = {
        row['name'] for row in db.execute('PRAGMA table_info(chunks)')
    }
    if 'organization_id' not in chunk_columns:
        db.execute('ALTER TABLE chunks ADD COLUMN organization_id TEXT')
    for name, declaration in (
        ('external_chunk_id', 'TEXT'),
        ('page_number', 'INTEGER'),
        ('chapter', 'TEXT'),
        ('section', 'TEXT'),
        ('relative_path', 'TEXT'),
        ('import_batch_id', 'TEXT'),
    ):
        if name not in chunk_columns:
            db.execute(f'ALTER TABLE chunks ADD COLUMN {name} {declaration}')
    db.execute('CREATE INDEX IF NOT EXISTS idx_documents_org ON documents(organization_id, id)')
    db.execute('CREATE INDEX IF NOT EXISTS idx_chunks_org ON chunks(organization_id, document_id)')
    db.execute('''CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_external_version
      ON documents(organization_id,external_document_id,sha256)
      WHERE external_document_id IS NOT NULL''')
    db.execute('''CREATE UNIQUE INDEX IF NOT EXISTS idx_chunks_external
      ON chunks(organization_id,document_id,external_chunk_id)
      WHERE external_chunk_id IS NOT NULL''')
    db.executescript('''
    CREATE TABLE IF NOT EXISTS knowledge_import_batches (
      organization_id TEXT NOT NULL,
      batch_id TEXT NOT NULL,
      package_id TEXT NOT NULL,
      actor_user_id TEXT NOT NULL,
      namespace TEXT NOT NULL,
      embedding_model TEXT NOT NULL,
      embedding_dimension INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PROCESSING','SUCCEEDED','FAILED','ROLLED_BACK')),
      documents_created INTEGER NOT NULL DEFAULT 0,
      documents_reused INTEGER NOT NULL DEFAULT 0,
      chunks_created INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      created_at INTEGER NOT NULL,
      finished_at INTEGER,
      PRIMARY KEY(organization_id,batch_id)
    );

    CREATE TABLE IF NOT EXISTS knowledge_import_batch_documents (
      organization_id TEXT NOT NULL,
      batch_id TEXT NOT NULL,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      created_by_batch INTEGER NOT NULL CHECK (created_by_batch IN (0,1)),
      PRIMARY KEY(organization_id,batch_id,document_id),
      FOREIGN KEY(organization_id,batch_id)
        REFERENCES knowledge_import_batches(organization_id,batch_id)
        ON DELETE CASCADE
    );
    ''')
    db.commit()

    return db


def ns_ok(ns: str):
    if not re.fullmatch(r'[a-z0-9_-]{1,64}', ns):
        raise HTTPException(422, 'namespace inválido')

    return ns


def read_key(name):
    # Produção usa arquivo (<NOME>_FILE); o Compose de dev passa o valor direto em <NOME>.
    path = os.getenv(name)
    if path:
        return Path(path).read_text(encoding='utf-8').strip()
    return os.getenv(name.removesuffix('_FILE'), '').strip()


@asynccontextmanager
async def lifespan(app):
    from fastembed import TextEmbedding

    app.state.rag_token = read_key('RAG_TOKEN_FILE')
    app.state.identity_secret = read_key('AGENT_IDENTITY_SECRET_FILE')

    if not app.state.rag_token or not app.state.identity_secret:
        raise RuntimeError('Tokens ausentes')

    app.state.encoder = TextEmbedding(
        model_name=MODEL,
        cache_dir=os.getenv('EMBED_CACHE_DIR', '/models'),
        threads=1
    )

    with closing(connect()) as db:
        pass

    yield


app = FastAPI(
    title='APEX RAG',
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan
)


def auth(authorization: str | None = Header(None)):
    # bytes: compare_digest com str só aceita ASCII e viraria 500 num cabeçalho com acento
    if not authorization or not secrets.compare_digest(
        authorization.encode(),
        f'Bearer {app.state.rag_token}'.encode()
    ):
        raise HTTPException(401, 'Não autorizado')


class AgentIdentity(BaseModel):
    user_id: str
    organization_id: str
    role: str
    session_id: str


def authenticated_identity(
    _internal: None = Depends(auth),
    x_apex_agent_identity: str | None = Header(None),
) -> AgentIdentity:
    if not x_apex_agent_identity:
        raise HTTPException(401, 'Identidade do agente ausente')
    try:
        claims = jwt.decode(
            x_apex_agent_identity,
            app.state.identity_secret,
            algorithms=['HS256'],
            issuer=os.getenv('AGENT_IDENTITY_ISSUER', 'apex-backend'),
            audience=os.getenv('AGENT_IDENTITY_AUDIENCE', 'apex-rag'),
            options={'require': ['sub', 'org', 'sid', 'exp', 'iat', 'jti']},
            leeway=5,
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(401, 'Identidade do agente inválida ou expirada') from exc
    if claims.get('type') != 'agent-identity' or claims.get('role') not in {
        'OWNER', 'ADMIN', 'MEMBER', 'VIEWER'
    }:
        raise HTTPException(401, 'Claims de identidade inválidas')
    try:
        user_id = str(uuid.UUID(str(claims['sub'])))
        organization_id = str(uuid.UUID(str(claims['org'])))
        session_id = str(uuid.UUID(str(claims['sid'])))
    except (ValueError, TypeError, KeyError) as exc:
        raise HTTPException(401, 'Identificadores de identidade inválidos') from exc
    identity = AgentIdentity(
        user_id=user_id,
        organization_id=organization_id,
        role=str(claims['role']),
        session_id=session_id,
    )
    enforce_rate_limit(identity)
    return identity


def enforce_rate_limit(identity: AgentIdentity):
    now = time.monotonic()
    keys = (f'user:{identity.user_id}', f'org:{identity.organization_id}')
    limits = (120, 600)
    with RATE_LOCK:
        # sem isto cada usuário já visto ficaria no dicionário para sempre
        if len(RATE_EVENTS) > 1000:
            for stale in [k for k, v in RATE_EVENTS.items() if v[-1] <= now - 60]:
                del RATE_EVENTS[stale]
        for key, limit in zip(keys, limits):
            events = [event for event in RATE_EVENTS.get(key, []) if event > now - 60]
            if len(events) >= limit:
                raise HTTPException(429, 'Limite de requisições excedido')
            events.append(now)
            RATE_EVENTS[key] = events


class Query(BaseModel):
    namespace: str = Field(
        default='estudos',
        min_length=1,
        max_length=64
    )
    question: str = Field(
        min_length=1,
        max_length=4096
    )
    top_k: int = Field(
        default=4,
        ge=1,
        le=8
    )
    # Obrigatório: o backend decide quais documentos o usuário pode recuperar
    # (PRIVATE dele ou ORGANIZATION aprovado). Lotes do LAB entram sempre (ADR 011).
    document_ids: list[str] = Field(max_length=200)


@app.get('/health')
def health():
    return {
        'status': 'ok',
        'embedding_model': MODEL
    }


def open_docx(raw: bytes):
    # O limite de 5 MB vale para o arquivo compactado; um zip pequeno pode expandir para gigabytes.
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if sum(i.file_size for i in archive.infolist()) > MAX_DOCX_UNCOMPRESSED_BYTES:
            raise HTTPException(413, 'DOCX grande demais depois de descompactado')
    return Document(io.BytesIO(raw))


MAX_OUTLINE_LINES = 20000


def heading_level(style_name: str | None):
    match = re.fullmatch(r'(?:heading|t[íi]tulo)\s*(\d)', (style_name or '').strip(), re.I)
    if match:
        return int(match.group(1))
    return 1 if (style_name or '').strip().lower() in {'title', 'título'} else None


def pdf_outline(items, depth=1):
    for item in items:
        if isinstance(item, list):
            yield from pdf_outline(item, depth + 1)
        elif getattr(item, 'title', None):
            yield {'text': str(item.title), 'level': depth}


def outline(raw: bytes, filename: str):
    """Linhas do arquivo com o nível de título quando a estrutura diz (estilo do DOCX, índice do PDF)."""
    ext = Path(filename).suffix.lower()
    if ext == '.docx':
        try:
            doc = open_docx(raw)
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(422, 'DOCX inválido')
        lines = [
            {'text': p.text, 'level': heading_level(p.style.name if p.style else None)}
            for p in doc.paragraphs if p.text.strip()
        ]
    elif ext == '.pdf':
        try:
            reader = PdfReader(io.BytesIO(raw))
            lines = list(pdf_outline(reader.outline or []))
            text = '\n'.join(page.extract_text() or '' for page in reader.pages)
        except Exception:
            raise HTTPException(422, 'PDF inválido')
        if not text.strip():
            raise HTTPException(422, 'Este PDF não tem texto (parece escaneado). Envie um PDF com texto selecionável.')
        lines += [{'text': line, 'level': None} for line in text.splitlines() if line.strip()]
    else:
        raise HTTPException(415, 'Tipo de arquivo não suportado')
    return lines[:MAX_OUTLINE_LINES]


def extract(raw: bytes, filename: str):
    ext = Path(filename).suffix.lower()

    if ext in {
        '.txt', '.md', '.markdown',
        '.py', '.ts', '.tsx',
        '.js', '.jsx', '.json',
        '.yml', '.yaml', '.sql',
        '.html', '.css', '.go',
        '.java', '.sh'
    }:
        return raw.decode(
            'utf-8-sig',
            errors='replace'
        )

    if ext == '.pdf':
        try:
            return '\n'.join(
                page.extract_text() or ''
                for page in PdfReader(
                    io.BytesIO(raw)
                ).pages
            )
        except Exception:
            raise HTTPException(
                422,
                'PDF inválido ou sem texto extraível'
            )

    if ext == '.docx':
        try:
            # O limite de 5 MB vale para o arquivo compactado; um zip pequeno pode expandir para gigabytes.
            doc = open_docx(raw)

            lines = [
                p.text for p in doc.paragraphs
            ]

            for table in doc.tables:
                for row in table.rows:
                    lines.append(
                        ' | '.join(
                            cell.text for cell in row.cells
                        )
                    )

            return '\n'.join(lines)

        except HTTPException:
            raise
        except Exception:
            raise HTTPException(
                422,
                'DOCX inválido'
            )

    raise HTTPException(
        415,
        'Tipo de arquivo não suportado'
    )


@app.post('/extract')
def extract_outline(
    file: UploadFile = File(...),
    _internal: None = Depends(auth),
):
    """Sem estado e sem identidade de agente: só lê o arquivo para a importação do estudante."""
    raw = file.file.read(MAX_FILE_BYTES + 1)
    if len(raw) > MAX_FILE_BYTES:
        raise HTTPException(413, 'Máximo 5 MB por arquivo')
    return {'lines': outline(raw, Path(file.filename or 'arquivo').name)}


@app.post('/ingest')
def ingest(
    file: UploadFile = File(...),
    namespace: str = Form('estudos'),
    document_id: str = Form(...),
    visibility: str = Form('PRIVATE'),
    identity: AgentIdentity = Depends(authenticated_identity),
):
    ns = ns_ok(namespace)
    try:
        doc_id = str(uuid.UUID(document_id))
    except ValueError as exc:
        raise HTTPException(422, 'document_id inválido') from exc
    if visibility not in {'PRIVATE', 'ORGANIZATION'}:
        raise HTTPException(422, 'visibility inválida')
    if identity.role == 'VIEWER':
        raise HTTPException(403, 'VIEWER não pode indexar documentos')

    raw = file.file.read(
        MAX_FILE_BYTES + 1
    )

    if len(raw) > MAX_FILE_BYTES:
        raise HTTPException(
            413,
            'Máximo 5 MB por arquivo'
        )

    source = Path(
        file.filename or 'arquivo'
    ).name

    text = extract(raw, source)
    pieces = segments(text)

    if not pieces:
        raise HTTPException(
            422,
            'Arquivo sem texto indexável'
        )

    if len(pieces) > MAX_CHUNKS_PER_FILE:
        raise HTTPException(
            413,
            'Arquivo extenso: divida em partes menores'
        )

    digest = hashlib.sha256(
        text.encode()
    ).hexdigest()

    def load_current(db):
        current = db.execute(
            '''
            SELECT sha256, embedding_model, organization_id, owner_user_id, visibility
            FROM documents
            WHERE id=?
            ''',
            (doc_id,)
        ).fetchone()

        can_manage_shared = (
            current and current['visibility'] == 'ORGANIZATION'
            and identity.role in {'OWNER', 'ADMIN'}
        )
        if current and current['organization_id'] != identity.organization_id:
            raise HTTPException(404, 'Documento não encontrado')
        if current and current['owner_user_id'] != identity.user_id and not can_manage_shared:
            raise HTTPException(404, 'Documento não encontrado')
        return current

    with LOCK, closing(connect()) as db:
        current = load_current(db)
        if (
            current
            and current['sha256'] == digest
            and current['embedding_model'] == MODEL
        ):
            return {
                'status': 'unchanged',
                'source': source,
                'chunks': len(pieces)
            }

    # Fora do LOCK: calcular os vetores leva segundos e travaria toda busca do tutor.
    vectors = [
        vector_to_blob(v)
        for v in app.state.encoder.embed(
            pieces,
            batch_size=8
        )
    ]

    with LOCK, closing(connect()) as db:
        # Confere de novo: outro envio pode ter mexido no documento enquanto os vetores eram calculados.
        current = load_current(db)

        with db:
            ids = db.execute(
                '''
                SELECT id FROM chunks
                WHERE document_id=?
                ''',
                (doc_id,)
            ).fetchall()

            for row in ids:
                db.execute(
                    '''
                    DELETE FROM chunks_fts
                    WHERE chunk_id=?
                    ''',
                    (str(row['id']),)
                )

            db.execute(
                'DELETE FROM documents WHERE id=?',
                (doc_id,)
            )

            db.execute(
                '''
                INSERT INTO documents(
                  id, namespace, source, sha256, embedding_model,
                  organization_id, owner_user_id, visibility,
                  created_at, updated_at
                ) VALUES (?,?,?,?,?,?,?,?,unixepoch(),unixepoch())
                ''',
                (doc_id, ns, source, digest, MODEL, identity.organization_id,
                 current['owner_user_id'] if current else identity.user_id, visibility)
            )

            for txt, vec in zip(pieces, vectors):
                cur = db.execute(
                    '''
                    INSERT INTO chunks(
                      document_id, namespace,
                      content, vector, organization_id
                    ) VALUES (?,?,?,?,?)
                    ''',
                    (doc_id, ns, txt, vec, identity.organization_id)
                )

                db.execute(
                    '''
                    INSERT INTO chunks_fts(
                      content, chunk_id
                    ) VALUES (?,?)
                    ''',
                    (txt, str(cur.lastrowid))
                )

    return {
        'status': 'indexed',
        'source': source,
        'namespace': ns,
        'document_id': doc_id,
        'chunks': len(pieces)
    }


def search(q: Query, identity: AgentIdentity):
    ns = ns_ok(q.namespace)
    document_ids = []
    try:
        document_ids = [str(uuid.UUID(value)) for value in q.document_ids]
    except ValueError as exc:
        raise HTTPException(422, 'document_ids contém UUID inválido') from exc

    with LOCK, closing(connect()) as db:
        query_vec = norm(next(iter(app.state.encoder.embed([q.question]))))
        cursor = db.execute(
            '''
            SELECT c.id,c.vector
            FROM chunks c
            JOIN documents d ON d.id=c.document_id
            WHERE c.organization_id=?
              AND d.organization_id=?
              AND d.namespace=?
              AND (d.visibility='ORGANIZATION' OR d.owner_user_id=?)
              AND (d.import_batch_id IS NOT NULL OR d.id IN (SELECT value FROM json_each(?)))
            ''',
            (identity.organization_id, identity.organization_id, ns,
             identity.user_id, json.dumps(document_ids))
        )
        heap = []
        while batch := cursor.fetchmany(256):
            for row in batch:
                vector = blob_to_vector(row['vector'])
                if len(vector) != len(query_vec):
                    continue
                item = (float(vector @ query_vec), int(row['id']))
                if len(heap) < SEMANTIC_CANDIDATES:
                    heapq.heappush(heap, item)
                elif item > heap[0]:
                    heapq.heapreplace(heap, item)
        semantic_pairs = sorted(heap, reverse=True)
        semantic_ids = [identifier for _similarity, identifier in semantic_pairs]
        similarity_by_id = {
            identifier: similarity for similarity, identifier in semantic_pairs
        }

        tokens = query_tokens(q.question)

        lexical_ids = []

        if tokens:
            expr = ' OR '.join(
                '"' + s.replace('"', '') + '"'
                for s in tokens
            )

            try:
                matches = db.execute(
                    '''
                    SELECT c.id
                    FROM chunks_fts f
                    JOIN chunks c
                      ON c.id=CAST(f.chunk_id AS INTEGER)
                    JOIN documents d ON d.id=c.document_id
                    WHERE chunks_fts MATCH ?
                      AND c.organization_id=?
                      AND d.organization_id=?
                      AND d.namespace=?
                      AND (d.visibility='ORGANIZATION' OR d.owner_user_id=?)
                      AND (d.import_batch_id IS NOT NULL OR d.id IN (SELECT value FROM json_each(?)))
                    ORDER BY bm25(chunks_fts)
                    LIMIT ?
                    ''',
                    (expr, identity.organization_id, identity.organization_id,
                     ns, identity.user_id,
                     json.dumps(document_ids), LEXICAL_CANDIDATES)
                ).fetchall()

                lexical_ids = [int(row['id']) for row in matches]

            except sqlite3.OperationalError:
                pass

        candidate_limit = min(
            q.top_k * 4,
            SEMANTIC_CANDIDATES + LEXICAL_CANDIDATES,
        )
        fused = reciprocal_rank_fusion(
            semantic_ids,
            lexical_ids,
            candidate_limit,
        )
        results = []
        seen_content = set()
        for identifier, retrieval_score in fused:
            row = db.execute(
                '''
                SELECT c.id,c.document_id,c.content,d.source,
                  COALESCE(c.relative_path,d.relative_path,d.source) AS relative_path,
                  c.page_number,c.chapter,c.section,c.external_chunk_id
                FROM chunks c JOIN documents d ON d.id=c.document_id
                WHERE c.id=?
                  AND c.organization_id=? AND d.organization_id=?
                  AND d.namespace=?
                  AND (d.visibility='ORGANIZATION' OR d.owner_user_id=?)
                ''',
                (identifier, identity.organization_id, identity.organization_id,
                 ns, identity.user_id)
            ).fetchone()
            if not row:
                continue
            content_key = normalize_text(row['content']).casefold()
            if content_key in seen_content:
                continue
            seen_content.add(content_key)
            results.append({
                'source': row['source'],
                'relative_path': row['relative_path'],
                'page': row['page_number'],
                'chapter': row['chapter'],
                'section': row['section'],
                'document_id': row['document_id'],
                'text': row['content'],
                'chunk_id': row['external_chunk_id'] or identifier,
                'retrieval_score': round(float(retrieval_score), 8),
                'similarity': (
                    round(similarity_by_id[identifier], 4)
                    if identifier in similarity_by_id else None
                )
            })
            if len(results) >= q.top_k:
                break
        return results


@app.post('/retrieve')
def retrieve(q: Query, identity: AgentIdentity = Depends(authenticated_identity)):
    return {
        'sources': search(q, identity)
    }


@app.delete('/documents/{document_id}')
def delete_document(
    document_id: str,
    identity: AgentIdentity = Depends(authenticated_identity),
):
    if identity.role == 'VIEWER':
        raise HTTPException(403, 'VIEWER não pode excluir documentos')
    try:
        doc_id = str(uuid.UUID(document_id))
    except ValueError as exc:
        raise HTTPException(422, 'document_id inválido') from exc
    with LOCK, closing(connect()) as db, db:
        document = db.execute(
            '''SELECT owner_user_id, visibility FROM documents
               WHERE id=? AND organization_id=?''',
            (doc_id, identity.organization_id),
        ).fetchone()
        if not document:
            # Idempotente: documento compartilhado em revisão nunca foi indexado.
            return {'deleted': False, 'document_id': doc_id}
        can_manage_shared = (
            document['visibility'] == 'ORGANIZATION'
            and identity.role in {'OWNER', 'ADMIN'}
        )
        if document['owner_user_id'] != identity.user_id and not can_manage_shared:
            raise HTTPException(404, 'Documento não encontrado')
        chunk_ids = db.execute(
            'SELECT id FROM chunks WHERE document_id=? AND organization_id=?',
            (doc_id, identity.organization_id),
        ).fetchall()
        for row in chunk_ids:
            db.execute('DELETE FROM chunks_fts WHERE chunk_id=?', (str(row['id']),))
        db.execute(
            'DELETE FROM documents WHERE id=? AND organization_id=?',
            (doc_id, identity.organization_id),
        )
    return {'deleted': True, 'document_id': doc_id}


from knowledge_import import router as knowledge_import_router
app.include_router(knowledge_import_router)
