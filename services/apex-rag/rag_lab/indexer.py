from __future__ import annotations

import importlib.metadata
import sqlite3
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from rag_core import (
    DEFAULT_EMBEDDING_MODEL,
    embedding_contract,
    segments,
    vector_to_blob,
)
from rag_lab.db import get_meta, set_meta, utc_now


class Embedder(Protocol):
    def embed(self, texts, **kwargs): ...


def load_embedder(model_name: str, cache_dir: Path, threads: int = 1):
    from fastembed import TextEmbedding

    cache_dir.mkdir(parents=True, exist_ok=True)
    return TextEmbedding(
        model_name=model_name,
        cache_dir=str(cache_dir),
        threads=max(1, min(threads, 4)),
    )


def detect_dimension(embedder: Embedder) -> int:
    vector = next(iter(embedder.embed(["APEX RAG LAB"])))
    dimension = len(vector)
    if dimension <= 0:
        raise ValueError("Modelo de embeddings retornou vetor vazio")
    return dimension


def embedding_runtime_version() -> str:
    try:
        return importlib.metadata.version("fastembed")
    except importlib.metadata.PackageNotFoundError:
        return "unknown"


def stable_chunk_id(
    document_id: str,
    document_version: int,
    unit_ordinal: int,
    piece_ordinal: int,
) -> str:
    key = f"{document_id}:{document_version}:{unit_ordinal}:{piece_ordinal}"
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"apex-rag-chunk:{key}"))


def index_pending(
    db: sqlite3.Connection,
    workspace: Path,
    model_name: str = DEFAULT_EMBEDDING_MODEL,
    workers: int = 1,
    batch_size: int = 8,
    include_review: bool = False,
    embedder: Embedder | None = None,
    progress: Callable[[dict[str, int | str], str], None] | None = None,
) -> dict[str, int | str]:
    if not 1 <= workers <= 4:
        raise ValueError("--workers deve ficar entre 1 e 4")
    if not 1 <= batch_size <= 64:
        raise ValueError("--batch-size deve ficar entre 1 e 64")
    statuses = ["INDEX_PENDING"]
    if include_review:
        statuses.append("REVIEW_REQUIRED")
    placeholders = ",".join("?" for _ in statuses)
    rows = db.execute(
        f"SELECT * FROM documents WHERE status IN ({placeholders}) ORDER BY relative_path",
        statuses,
    ).fetchall()
    document_count = db.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
    indexed_count = db.execute(
        "SELECT COUNT(*) FROM documents WHERE status='INDEXED'"
    ).fetchone()[0]
    previous = get_meta(db, "embedding_contract")
    if not rows and document_count == 0:
        raise ValueError(
            "Workspace vazio. Rode scan e extract com um diretório real antes de indexar."
        )
    if not rows and indexed_count == 0:
        review_count = db.execute(
            "SELECT COUNT(*) FROM documents WHERE status='REVIEW_REQUIRED'"
        ).fetchone()[0]
        if review_count:
            raise ValueError(
                "Nenhum documento pronto para indexar; há itens REVIEW_REQUIRED. "
                "Use report e revise-os antes de --include-review."
            )
        raise ValueError("Nenhum documento extraído está pronto para indexação.")
    if not rows and isinstance(previous, dict) and previous.get("model") == model_name:
        return {
            "total": 0,
            "completed": 0,
            "errors": 0,
            "chunks": 0,
            "embeddings": 0,
            "model": model_name,
            "dimension": int(previous["dimension"]),
        }

    encoder = embedder or load_embedder(
        model_name,
        workspace / "models",
        threads=workers,
    )
    dimension = detect_dimension(encoder)
    contract = embedding_contract(model_name, dimension)
    contract["runtime"] = "fastembed"
    contract["runtime_version"] = embedding_runtime_version()

    compatibility_keys = {
        "model",
        "dimension",
        "dtype",
        "normalized",
        "chunk_size",
        "chunk_overlap",
        "fusion",
        "rrf_k",
    }
    incompatible = isinstance(previous, dict) and any(
        previous.get(key) != contract.get(key) for key in compatibility_keys
    )
    if incompatible:
        # A model/dimension change invalidates every vector. Extracted units are
        # retained, while vectors are rebuilt explicitly and recoverably.
        db.execute(
            "UPDATE documents SET status='INDEX_PENDING',updated_at=? "
            "WHERE status='INDEXED'",
            (utc_now(),),
        )
        db.commit()
        rows = db.execute(
            f"SELECT * FROM documents WHERE status IN ({placeholders}) ORDER BY relative_path",
            statuses,
        ).fetchall()
    set_meta(db, "embedding_contract", contract)
    db.commit()

    counters: dict[str, int | str] = {
        "total": len(rows),
        "completed": 0,
        "errors": 0,
        "chunks": 0,
        "embeddings": 0,
        "model": model_name,
        "dimension": dimension,
    }

    for document in rows:
        document_id = document["id"]
        db.execute(
            "UPDATE documents SET status='INDEXING',error=NULL,updated_at=? WHERE id=?",
            (utc_now(), document_id),
        )
        db.commit()
        try:
            units = db.execute(
                "SELECT * FROM document_units WHERE document_id=? ORDER BY ordinal",
                (document_id,),
            ).fetchall()
            if not units:
                raise ValueError("Documento não possui unidades extraídas")
            chunk_rows: list[dict[str, object]] = []
            ordinal = 0
            for unit in units:
                for piece_ordinal, content in enumerate(segments(unit["content"]), 1):
                    ordinal += 1
                    chunk_rows.append(
                        {
                            "id": stable_chunk_id(
                                document_id,
                                int(document["version"]),
                                int(unit["ordinal"]),
                                piece_ordinal,
                            ),
                            "ordinal": ordinal,
                            "page_number": unit["page_number"],
                            "chapter": unit["chapter"],
                            "section": unit["section"],
                            "content": content,
                        }
                    )
            if not chunk_rows:
                raise ValueError("Documento não gerou chunks")

            vectors: list[bytes] = []
            for start in range(0, len(chunk_rows), batch_size):
                texts = [
                    str(row["content"])
                    for row in chunk_rows[start : start + batch_size]
                ]
                batch = [
                    vector_to_blob(vector)
                    for vector in encoder.embed(texts, batch_size=batch_size)
                ]
                if len(batch) != len(texts):
                    raise ValueError(
                        "Modelo retornou quantidade inesperada de embeddings"
                    )
                for value in batch:
                    if len(value) != dimension * 4:
                        raise ValueError("Dimensão incompatível no embedding gerado")
                vectors.extend(batch)

            with db:
                old = db.execute(
                    "SELECT id FROM chunks WHERE document_id=?",
                    (document_id,),
                ).fetchall()
                for row in old:
                    db.execute("DELETE FROM chunks_fts WHERE chunk_id=?", (row["id"],))
                db.execute("DELETE FROM chunks WHERE document_id=?", (document_id,))
                for chunk, vector in zip(chunk_rows, vectors):
                    db.execute(
                        """
                        INSERT INTO chunks(
                          id,document_id,ordinal,page_number,chapter,section,
                          relative_path,content,vector,embedding_model,
                          embedding_dimension,created_at
                        ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
                        """,
                        (
                            chunk["id"],
                            document_id,
                            chunk["ordinal"],
                            chunk["page_number"],
                            chunk["chapter"],
                            chunk["section"],
                            document["relative_path"],
                            chunk["content"],
                            vector,
                            model_name,
                            dimension,
                            utc_now(),
                        ),
                    )
                    db.execute(
                        "INSERT INTO chunks_fts(content,chunk_id) VALUES(?,?)",
                        (chunk["content"], chunk["id"]),
                    )
                db.execute(
                    """
                    UPDATE documents SET
                      status='INDEXED',embedding_model=?,embedding_dimension=?,
                      error=NULL,updated_at=?
                    WHERE id=?
                    """,
                    (model_name, dimension, utc_now(), document_id),
                )
            counters["completed"] = int(counters["completed"]) + 1
            counters["chunks"] = int(counters["chunks"]) + len(chunk_rows)
            counters["embeddings"] = int(counters["embeddings"]) + len(vectors)
        except Exception as exc:  # noqa: BLE001 - failure is persisted per document.
            db.execute(
                "UPDATE documents SET status='FAILED',error=?,updated_at=? WHERE id=?",
                (str(exc)[:1000], utc_now(), document_id),
            )
            db.commit()
            counters["errors"] = int(counters["errors"]) + 1
        if progress:
            progress(counters, document["relative_path"])
    return counters
