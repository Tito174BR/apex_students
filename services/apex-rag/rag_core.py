"""Shared embedding and retrieval contract for APEX RAG and APEX RAG LAB.

Keep this module free of FastAPI, PostgreSQL and application lifecycle side
effects.  Both the production API and the local laboratory import these exact
functions so chunk boundaries and vector bytes cannot drift independently.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Sequence

import numpy as np

DEFAULT_EMBEDDING_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
CHUNK_SIZE = 440
CHUNK_OVERLAP = 80
EMBEDDING_DTYPE = "float32"
RRF_K = 60
SEMANTIC_CANDIDATES = 80
LEXICAL_CANDIDATES = 80


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def norm(vector: Iterable[float]) -> np.ndarray:
    value = np.asarray(vector, dtype=np.float32)
    return value / max(float(np.linalg.norm(value)), 1e-10)


def vector_to_blob(vector: Iterable[float]) -> bytes:
    """Serialize exactly like the production SQLite index."""
    return norm(vector).tobytes()


def blob_to_vector(value: bytes) -> np.ndarray:
    return np.frombuffer(value, dtype=np.float32)


def segments(
    text: str,
    size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    text = normalize_text(text)
    if not text:
        return []
    if size <= 0 or overlap < 0 or overlap >= size:
        raise ValueError("Parâmetros de chunk inválidos")

    result: list[str] = []
    step = size - overlap
    for index in range(0, len(text), step):
        result.append(text[index : index + size])
        if index + size >= len(text):
            break
    return result


def query_tokens(question: str, limit: int = 16) -> list[str]:
    return re.findall(r"\w+", question.casefold())[:limit]


def reciprocal_rank_fusion(
    semantic_ids: Sequence[int | str],
    lexical_ids: Sequence[int | str],
    top_k: int,
) -> list[tuple[int | str, float]]:
    scores: dict[int | str, float] = {}
    for rank, identifier in enumerate(semantic_ids, 1):
        scores[identifier] = scores.get(identifier, 0.0) + 1 / (RRF_K + rank)
    for rank, identifier in enumerate(lexical_ids, 1):
        scores[identifier] = scores.get(identifier, 0.0) + 1 / (RRF_K + rank)
    return sorted(scores.items(), key=lambda item: (-item[1], str(item[0])))[:top_k]


def embedding_contract(model_name: str, dimension: int) -> dict[str, object]:
    return {
        "model": model_name,
        "dimension": dimension,
        "dtype": EMBEDDING_DTYPE,
        "normalized": True,
        "chunk_size": CHUNK_SIZE,
        "chunk_overlap": CHUNK_OVERLAP,
        "fusion": "rrf",
        "rrf_k": RRF_K,
    }
