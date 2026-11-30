from __future__ import annotations

import heapq
import json
import sqlite3
import uuid
from pathlib import Path

from rag_core import (
    LEXICAL_CANDIDATES,
    SEMANTIC_CANDIDATES,
    blob_to_vector,
    norm,
    normalize_text,
    query_tokens,
    reciprocal_rank_fusion,
)
from rag_lab.db import get_meta, utc_now
from rag_lab.indexer import Embedder, load_embedder


def query_index(
    db: sqlite3.Connection,
    workspace: Path,
    question: str,
    top_k: int = 5,
    mode: str = "hybrid",
    embedder: Embedder | None = None,
) -> list[dict[str, object]]:
    question = question.strip()
    if not question:
        raise ValueError("Pergunta vazia")
    if not 1 <= top_k <= 50:
        raise ValueError("top-k deve ficar entre 1 e 50")
    if mode not in {"hybrid", "semantic", "text"}:
        raise ValueError("Modo deve ser hybrid, semantic ou text")
    indexed = db.execute(
        """
        SELECT 1 FROM chunks c JOIN documents d ON d.id=c.document_id
        WHERE d.status='INDEXED' AND c.vector IS NOT NULL LIMIT 1
        """
    ).fetchone()
    if not indexed:
        raise ValueError(
            "Índice local vazio. Use um diretório real em scan, depois rode extract e index."
        )
    contract = get_meta(db, "embedding_contract")
    if not isinstance(contract, dict):
        raise TypeError("Índice ainda não possui contrato de embeddings")
    model_name = str(contract["model"])
    dimension = int(contract["dimension"])

    semantic: list[tuple[str, float]] = []
    if mode in {"hybrid", "semantic"}:
        encoder = embedder or load_embedder(model_name, workspace / "models", 1)
        query_vector = norm(next(iter(encoder.embed([question]))))
        if len(query_vector) != dimension:
            raise ValueError("Dimensão da consulta incompatível com o índice")
        heap: list[tuple[float, str]] = []
        cursor = db.execute(
            """
            SELECT c.id,c.vector FROM chunks c
            JOIN documents d ON d.id=c.document_id
            WHERE d.status='INDEXED' AND c.vector IS NOT NULL
              AND c.embedding_model=? AND c.embedding_dimension=?
            """,
            (model_name, dimension),
        )
        while rows := cursor.fetchmany(256):
            for row in rows:
                vector = blob_to_vector(row["vector"])
                if len(vector) != dimension:
                    continue
                similarity = float(vector @ query_vector)
                item = (similarity, row["id"])
                if len(heap) < SEMANTIC_CANDIDATES:
                    heapq.heappush(heap, item)
                elif item > heap[0]:
                    heapq.heapreplace(heap, item)
        semantic = [
            (identifier, similarity)
            for similarity, identifier in sorted(heap, reverse=True)
        ]

    lexical_ids: list[str] = []
    if mode in {"hybrid", "text"}:
        tokens = query_tokens(question)
        if tokens:
            expression = " OR ".join(
                '"' + token.replace('"', "") + '"' for token in tokens
            )
            try:
                lexical_ids = [
                    row["id"]
                    for row in db.execute(
                        """
                        SELECT c.id
                        FROM chunks_fts f
                        JOIN chunks c ON c.id=f.chunk_id
                        JOIN documents d ON d.id=c.document_id
                        WHERE chunks_fts MATCH ? AND d.status='INDEXED'
                        ORDER BY bm25(chunks_fts)
                        LIMIT ?
                        """,
                        (expression, LEXICAL_CANDIDATES),
                    ).fetchall()
                ]
            except sqlite3.OperationalError:
                lexical_ids = []

    semantic_ids = [identifier for identifier, _similarity in semantic]
    candidate_limit = min(
        top_k * 4,
        SEMANTIC_CANDIDATES + LEXICAL_CANDIDATES,
    )
    if mode == "semantic":
        fused = [
            (identifier, 1 / (60 + rank))
            for rank, identifier in enumerate(semantic_ids, 1)
        ][:candidate_limit]
    elif mode == "text":
        fused = [
            (identifier, 1 / (60 + rank))
            for rank, identifier in enumerate(lexical_ids, 1)
        ][:candidate_limit]
    else:
        fused = reciprocal_rank_fusion(
            semantic_ids,
            lexical_ids,
            candidate_limit,
        )
    similarity_by_id = dict(semantic)

    results: list[dict[str, object]] = []
    seen_content: set[str] = set()
    for identifier, retrieval_score in fused:
        row = db.execute(
            """
            SELECT c.*,d.source_sha256,d.hierarchy_json,d.version
            FROM chunks c JOIN documents d ON d.id=c.document_id
            WHERE c.id=? AND d.status='INDEXED'
            """,
            (identifier,),
        ).fetchone()
        if not row:
            continue
        content_key = normalize_text(row["content"]).casefold()
        if content_key in seen_content:
            continue
        seen_content.add(content_key)
        results.append(
            {
                "question": question,
                "text": row["content"],
                "source": Path(row["relative_path"]).name,
                "relative_path": row["relative_path"],
                "page": row["page_number"],
                "chapter": row["chapter"],
                "section": row["section"],
                "retrieval_score": round(float(retrieval_score), 8),
                "similarity": (
                    round(similarity_by_id[row["id"]], 6)
                    if row["id"] in similarity_by_id
                    else None
                ),
                "document_id": row["document_id"],
                "chunk_id": row["id"],
                "document_version": row["version"],
            }
        )
        if len(results) >= top_k:
            break
    return results


def evaluate(
    db: sqlite3.Connection,
    workspace: Path,
    questions_path: Path,
    top_k: int,
    embedder: Embedder | None = None,
) -> dict[str, object]:
    questions = _load_questions(questions_path)
    if not questions:
        raise ValueError("Arquivo de avaliação não contém perguntas")
    hits = 0
    reciprocal_ranks = 0.0
    details: list[dict[str, object]] = []
    for item in questions:
        results = query_index(
            db,
            workspace,
            str(item["question"]),
            top_k=top_k,
            mode=str(item.get("mode", "hybrid")),
            embedder=embedder,
        )
        rank = _matching_rank(results, item)
        hits += int(rank is not None)
        reciprocal_ranks += 1 / rank if rank else 0
        details.append(
            {
                "question": item["question"],
                "hit": rank is not None,
                "rank": rank,
                "returned": [result["relative_path"] for result in results],
            }
        )
    metrics = {
        "questions": len(questions),
        f"hit_at_{top_k}": round(hits / len(questions), 6),
        "mrr": round(reciprocal_ranks / len(questions), 6),
        "top_k": top_k,
        "details": details,
    }
    db.execute(
        "INSERT INTO evaluation_runs(id,questions_path,top_k,metrics_json,created_at) VALUES(?,?,?,?,?)",
        (
            str(uuid.uuid4()),
            str(questions_path.resolve()),
            top_k,
            json.dumps(metrics, ensure_ascii=False, sort_keys=True),
            utc_now(),
        ),
    )
    db.commit()
    return metrics


def _load_questions(path: Path) -> list[dict[str, object]]:
    text = path.read_text(encoding="utf-8")
    if path.suffix.casefold() == ".jsonl":
        return [json.loads(line) for line in text.splitlines() if line.strip()]
    value = json.loads(text)
    if isinstance(value, list):
        return value
    if isinstance(value, dict) and isinstance(value.get("questions"), list):
        return value["questions"]
    raise ValueError("Formato de avaliação inválido")


def _matching_rank(
    results: list[dict[str, object]], expected: dict[str, object]
) -> int | None:
    expected_path = str(expected.get("expected_path", "")).casefold()
    expected_document_id = str(expected.get("expected_document_id", ""))
    expected_text = str(expected.get("expected_text", "")).casefold()
    for rank, result in enumerate(results, 1):
        if expected_path and expected_path == str(result["relative_path"]).casefold():
            return rank
        if expected_document_id and expected_document_id == result["document_id"]:
            return rank
        if expected_text and expected_text in str(result["text"]).casefold():
            return rank
    return None
