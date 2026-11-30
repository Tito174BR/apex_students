"""Authenticated, tenant-safe import of verified APEX RAG LAB batches."""

from __future__ import annotations

import base64
import json
import math
import sqlite3
import time
import uuid
from contextlib import closing
from typing import Literal

import numpy as np
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

import app as legacy
from rag_core import CHUNK_OVERLAP, CHUNK_SIZE, EMBEDDING_DTYPE

PACKAGE_SCHEMA = "apex-knowledge-package/v1"
router = APIRouter(prefix="/imports/knowledge", tags=["knowledge-import"])


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class EmbeddingSpec(StrictModel):
    model: str = Field(min_length=1, max_length=300)
    dimension: int = Field(ge=1, le=8192)
    dtype: Literal["float32"]
    normalized: Literal[True]
    chunk_size: int
    chunk_overlap: int
    fusion: Literal["rrf"]
    rrf_k: int
    runtime: str | None = Field(default=None, max_length=100)
    runtime_version: str | None = Field(default=None, max_length=100)


class ImportChunk(StrictModel):
    id: str
    ordinal: int = Field(ge=1)
    page_number: int | None = Field(default=None, ge=1)
    chapter: str | None = Field(default=None, max_length=500)
    section: str | None = Field(default=None, max_length=500)
    content: str = Field(min_length=1, max_length=20_000)
    embedding_base64: str = Field(min_length=4, max_length=100_000)

    @field_validator("id")
    @classmethod
    def valid_id(cls, value: str) -> str:
        return str(uuid.UUID(value))


class ImportUnit(StrictModel):
    ordinal: int = Field(ge=1)
    page_number: int | None = Field(default=None, ge=1)
    chapter: str | None = Field(default=None, max_length=500)
    section: str | None = Field(default=None, max_length=500)
    char_count: int = Field(ge=0)


class ImportDocument(StrictModel):
    external_document_id: str
    relative_path: str = Field(min_length=1, max_length=1500)
    source_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    text_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    version: int = Field(ge=1)
    media_type: str = Field(min_length=1, max_length=200)
    hierarchy: dict[str, object]
    extractor: str | None = Field(default=None, max_length=100)
    page_count: int = Field(ge=0)
    is_consolidated: bool = False
    units: list[ImportUnit] = Field(default_factory=list, max_length=10_000)
    chunks: list[ImportChunk] = Field(min_length=1, max_length=5_000)

    @field_validator("external_document_id")
    @classmethod
    def valid_id(cls, value: str) -> str:
        return str(uuid.UUID(value))

    @field_validator("relative_path")
    @classmethod
    def safe_path(cls, value: str) -> str:
        path = value.replace("\\", "/")
        if path.startswith("/") or ".." in path.split("/"):
            raise ValueError("relative_path inseguro")
        return path


class ImportBatch(StrictModel):
    schema_name: Literal[PACKAGE_SCHEMA] = Field(
        alias="schema", serialization_alias="schema"
    )
    package_id: str
    batch_id: str
    batch_number: int = Field(ge=1)
    embedding: EmbeddingSpec
    documents: list[ImportDocument] = Field(min_length=1, max_length=100)
    namespace: str = Field(default="estudos", pattern=r"^[a-z0-9_-]{1,64}$")
    visibility: Literal["PRIVATE", "ORGANIZATION"] = "ORGANIZATION"

    @field_validator("package_id", "batch_id")
    @classmethod
    def valid_uuid(cls, value: str) -> str:
        return str(uuid.UUID(value))


def _expected_dimension() -> int:
    vector = next(iter(legacy.app.state.encoder.embed(["APEX RAG import contract"])))
    return len(vector)


def _validate_embedding(spec: EmbeddingSpec) -> None:
    expected_dimension = _expected_dimension()
    if spec.model != legacy.MODEL:
        raise HTTPException(409, "Modelo de embedding incompatível")
    if spec.dimension != expected_dimension:
        raise HTTPException(409, "Dimensão de embedding incompatível")
    if spec.dtype != EMBEDDING_DTYPE or not spec.normalized:
        raise HTTPException(409, "Formato de embedding incompatível")
    if spec.chunk_size != CHUNK_SIZE or spec.chunk_overlap != CHUNK_OVERLAP:
        raise HTTPException(409, "Parâmetros de chunk incompatíveis")


def _decode_embedding(value: str, dimension: int) -> bytes:
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, TypeError) as exc:
        raise HTTPException(422, "Embedding Base64 inválido") from exc
    if len(raw) != dimension * 4:
        raise HTTPException(422, "Embedding com dimensão inválida")
    vector = np.frombuffer(raw, dtype=np.float32)
    if not np.isfinite(vector).all():
        raise HTTPException(422, "Embedding contém valores não finitos")
    length = float(np.linalg.norm(vector))
    if not math.isclose(length, 1.0, rel_tol=0.02, abs_tol=0.02):
        raise HTTPException(422, "Embedding não está normalizado")
    return raw


def _internal_document_id(
    organization_id: str,
    external_document_id: str,
    source_sha256: str,
) -> str:
    return str(
        uuid.uuid5(
            uuid.NAMESPACE_URL,
            f"apex-import:{organization_id}:{external_document_id}:{source_sha256}",
        )
    )


@router.post("/batches")
def import_batch(
    body: ImportBatch,
    identity: legacy.AgentIdentity = Depends(legacy.authenticated_identity),  # noqa: B008
):
    if identity.role not in {"OWNER", "ADMIN"}:
        raise HTTPException(403, "Importação exige OWNER ou ADMIN")
    _validate_embedding(body.embedding)
    total_chunks = sum(len(document.chunks) for document in body.documents)
    if total_chunks > 5000:
        raise HTTPException(413, "Lote excede 5000 chunks")
    if any(
        len(json.dumps(document.hierarchy, ensure_ascii=False)) > 20_000
        for document in body.documents
    ):
        raise HTTPException(422, "Hierarquia do documento excede o limite")
    with legacy.LOCK, closing(legacy.connect()) as db:
        existing_batch = db.execute(
            """
            SELECT * FROM knowledge_import_batches
            WHERE organization_id=? AND batch_id=?
            """,
            (identity.organization_id, body.batch_id),
        ).fetchone()
        if existing_batch and (
            existing_batch["package_id"] != body.package_id
            or existing_batch["embedding_model"] != body.embedding.model
            or existing_batch["embedding_dimension"] != body.embedding.dimension
        ):
            raise HTTPException(409, "batch_id já pertence a outro pacote ou contrato")
        if existing_batch and existing_batch["status"] == "SUCCEEDED":
            return {
                "status": "unchanged",
                "batch_id": body.batch_id,
                "documents_created": existing_batch["documents_created"],
                "documents_reused": existing_batch["documents_reused"],
                "chunks_created": existing_batch["chunks_created"],
            }
        if existing_batch and existing_batch["status"] == "ROLLED_BACK":
            raise HTTPException(409, "Lote já revertido; use um novo batch_id")
        created = reused = chunks_created = 0
        now = int(time.time())
        db.execute(
            """
            INSERT INTO knowledge_import_batches(
              organization_id,batch_id,package_id,actor_user_id,namespace,
              embedding_model,embedding_dimension,status,created_at
            ) VALUES(?,?,?,?,?,?,?,'PROCESSING',?)
            ON CONFLICT(organization_id,batch_id) DO UPDATE SET
              status='PROCESSING',error=NULL,actor_user_id=excluded.actor_user_id
            """,
            (
                identity.organization_id,
                body.batch_id,
                body.package_id,
                identity.user_id,
                body.namespace,
                body.embedding.model,
                body.embedding.dimension,
                now,
            ),
        )
        db.commit()
        try:
            with db:
                for document in body.documents:
                    duplicate = db.execute(
                        """
                        SELECT id FROM documents
                        WHERE organization_id=? AND sha256=? AND embedding_model=?
                        ORDER BY created_at LIMIT 1
                        """,
                        (
                            identity.organization_id,
                            document.source_sha256,
                            body.embedding.model,
                        ),
                    ).fetchone()
                    if duplicate:
                        document_id = duplicate["id"]
                        created_by_batch = 0
                        reused += 1
                    else:
                        document_id = _internal_document_id(
                            identity.organization_id,
                            document.external_document_id,
                            document.source_sha256,
                        )
                        conflict = db.execute(
                            "SELECT organization_id,sha256 FROM documents WHERE id=?",
                            (document_id,),
                        ).fetchone()
                        if conflict:
                            raise HTTPException(
                                409, "Conflito de identificador de documento"
                            )
                        db.execute(
                            """
                            INSERT INTO documents(
                              id,namespace,source,sha256,embedding_model,organization_id,
                              owner_user_id,visibility,created_at,updated_at,
                              external_document_id,relative_path,text_sha256,
                              document_version,hierarchy_json,page_count,
                              embedding_dimension,import_batch_id
                            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                            """,
                            (
                                document_id,
                                body.namespace,
                                document.relative_path.rsplit("/", 1)[-1],
                                document.source_sha256,
                                body.embedding.model,
                                identity.organization_id,
                                identity.user_id,
                                body.visibility,
                                now,
                                now,
                                document.external_document_id,
                                document.relative_path,
                                document.text_sha256,
                                document.version,
                                json.dumps(
                                    document.hierarchy,
                                    ensure_ascii=False,
                                    sort_keys=True,
                                ),
                                document.page_count,
                                body.embedding.dimension,
                                body.batch_id,
                            ),
                        )
                        for chunk in document.chunks:
                            vector = _decode_embedding(
                                chunk.embedding_base64,
                                body.embedding.dimension,
                            )
                            cursor = db.execute(
                                """
                                INSERT INTO chunks(
                                  document_id,namespace,content,vector,organization_id,
                                  external_chunk_id,page_number,chapter,section,
                                  relative_path,import_batch_id
                                ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
                                """,
                                (
                                    document_id,
                                    body.namespace,
                                    chunk.content,
                                    vector,
                                    identity.organization_id,
                                    chunk.id,
                                    chunk.page_number,
                                    chunk.chapter,
                                    chunk.section,
                                    document.relative_path,
                                    body.batch_id,
                                ),
                            )
                            db.execute(
                                "INSERT INTO chunks_fts(content,chunk_id) VALUES(?,?)",
                                (chunk.content, str(cursor.lastrowid)),
                            )
                            chunks_created += 1
                        created += 1
                        created_by_batch = 1
                    db.execute(
                        """
                        INSERT OR IGNORE INTO knowledge_import_batch_documents(
                          organization_id,batch_id,document_id,created_by_batch
                        ) VALUES(?,?,?,?)
                        """,
                        (
                            identity.organization_id,
                            body.batch_id,
                            document_id,
                            created_by_batch,
                        ),
                    )
                db.execute(
                    """
                    UPDATE knowledge_import_batches SET
                      status='SUCCEEDED',documents_created=?,documents_reused=?,
                      chunks_created=?,finished_at=?
                    WHERE organization_id=? AND batch_id=?
                    """,
                    (
                        created,
                        reused,
                        chunks_created,
                        int(time.time()),
                        identity.organization_id,
                        body.batch_id,
                    ),
                )
        except HTTPException as exc:
            db.execute(
                """
                UPDATE knowledge_import_batches SET status='FAILED',error=?,finished_at=?
                WHERE organization_id=? AND batch_id=?
                """,
                (
                    str(exc.detail)[:1000],
                    int(time.time()),
                    identity.organization_id,
                    body.batch_id,
                ),
            )
            db.commit()
            raise
        except (sqlite3.DatabaseError, ValueError) as exc:
            db.execute(
                """
                UPDATE knowledge_import_batches SET status='FAILED',error=?,finished_at=?
                WHERE organization_id=? AND batch_id=?
                """,
                (
                    str(exc)[:1000],
                    int(time.time()),
                    identity.organization_id,
                    body.batch_id,
                ),
            )
            db.commit()
            raise HTTPException(
                422, "Lote inválido; nenhuma alteração aplicada"
            ) from exc
    return {
        "status": "imported",
        "batch_id": body.batch_id,
        "organization_id": identity.organization_id,
        "documents_created": created,
        "documents_reused": reused,
        "chunks_created": chunks_created,
    }


@router.post("/batches/{batch_id}/rollback")
def rollback_batch(
    batch_id: str,
    identity: legacy.AgentIdentity = Depends(legacy.authenticated_identity),  # noqa: B008
):
    if identity.role not in {"OWNER", "ADMIN"}:
        raise HTTPException(403, "Rollback exige OWNER ou ADMIN")
    try:
        batch_id = str(uuid.UUID(batch_id))
    except ValueError as exc:
        raise HTTPException(422, "batch_id inválido") from exc
    with legacy.LOCK, closing(legacy.connect()) as db, db:
        batch = db.execute(
            """
            SELECT status FROM knowledge_import_batches
            WHERE organization_id=? AND batch_id=?
            """,
            (identity.organization_id, batch_id),
        ).fetchone()
        if not batch:
            raise HTTPException(404, "Lote não encontrado")
        if batch["status"] == "ROLLED_BACK":
            return {"status": "unchanged", "batch_id": batch_id, "documents_removed": 0}
        links = db.execute(
            """
            SELECT l.document_id,l.created_by_batch,d.import_batch_id
            FROM knowledge_import_batch_documents l
            JOIN documents d ON d.id=l.document_id
            WHERE l.organization_id=? AND l.batch_id=?
            """,
            (identity.organization_id, batch_id),
        ).fetchall()
        removed = 0
        preserved = 0
        for link in links:
            if not link["created_by_batch"]:
                creator = (
                    db.execute(
                        """
                    SELECT status FROM knowledge_import_batches
                    WHERE organization_id=? AND batch_id=?
                    """,
                        (identity.organization_id, link["import_batch_id"]),
                    ).fetchone()
                    if link["import_batch_id"]
                    else None
                )
                if not creator or creator["status"] != "ROLLED_BACK":
                    preserved += 1
                    continue
            active_reference = db.execute(
                """
                SELECT 1
                FROM knowledge_import_batch_documents l
                JOIN knowledge_import_batches b
                  ON b.organization_id=l.organization_id AND b.batch_id=l.batch_id
                WHERE l.organization_id=? AND l.document_id=? AND l.batch_id<>?
                  AND b.status='SUCCEEDED'
                LIMIT 1
                """,
                (identity.organization_id, link["document_id"], batch_id),
            ).fetchone()
            if active_reference:
                preserved += 1
                continue
            chunk_ids = db.execute(
                "SELECT id FROM chunks WHERE document_id=? AND organization_id=?",
                (link["document_id"], identity.organization_id),
            ).fetchall()
            for chunk in chunk_ids:
                db.execute(
                    "DELETE FROM chunks_fts WHERE chunk_id=?", (str(chunk["id"]),)
                )
            removed += db.execute(
                "DELETE FROM documents WHERE id=? AND organization_id=?",
                (link["document_id"], identity.organization_id),
            ).rowcount
        db.execute(
            """
            UPDATE knowledge_import_batches SET status='ROLLED_BACK',finished_at=?
            WHERE organization_id=? AND batch_id=?
            """,
            (int(time.time()), identity.organization_id, batch_id),
        )
    return {
        "status": "rolled_back",
        "batch_id": batch_id,
        "documents_removed": removed,
        "documents_preserved": preserved,
    }
