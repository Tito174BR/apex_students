from __future__ import annotations

import sqlite3
from pathlib import Path

from rag_lab.db import get_meta, workspace_size


def build_report(db: sqlite3.Connection, workspace: Path) -> dict[str, object]:
    statuses = {
        row["status"]: row["count"]
        for row in db.execute(
            "SELECT status,COUNT(*) AS count FROM documents GROUP BY status ORDER BY status"
        ).fetchall()
    }
    totals = db.execute(
        """
        SELECT
          COUNT(*) AS documents,
          COALESCE(SUM(page_count),0) AS pages,
          COALESCE(SUM(needs_ocr),0) AS ocr_documents,
          COALESCE(SUM(extracted_chars),0) AS extracted_chars,
          COALESCE(SUM(CASE WHEN status='FAILED' THEN 1 ELSE 0 END),0) AS errors,
          COALESCE(SUM(CASE WHEN status='REVIEW_REQUIRED' THEN 1 ELSE 0 END),0) AS review_required
          ,COALESCE(SUM(is_consolidated),0) AS consolidated
        FROM documents
        """
    ).fetchone()
    chunks = db.execute(
        "SELECT COUNT(*) AS chunks,COALESCE(SUM(LENGTH(vector)),0) AS vector_bytes FROM chunks"
    ).fetchone()
    duplicates = db.execute(
        "SELECT COUNT(*) AS count FROM duplicate_candidates"
    ).fetchone()["count"]
    assets = db.execute("SELECT COUNT(*) AS count FROM assets").fetchone()["count"]
    failures = [
        dict(row)
        for row in db.execute(
            """
            SELECT id,relative_path,status,error,review_reason
            FROM documents
            WHERE status IN ('FAILED','REVIEW_REQUIRED')
            ORDER BY relative_path
            """
        ).fetchall()
    ]
    return {
        "documents": int(totals["documents"]),
        "statuses": statuses,
        "pages": int(totals["pages"]),
        "chunks": int(chunks["chunks"]),
        "embeddings": int(chunks["chunks"]),
        "vector_bytes": int(chunks["vector_bytes"]),
        "ocr_documents": int(totals["ocr_documents"]),
        "review_required": int(totals["review_required"]),
        "consolidated_materials": int(totals["consolidated"]),
        "errors": int(totals["errors"]),
        "extracted_characters": int(totals["extracted_chars"]),
        "duplicate_candidates": int(duplicates),
        "associated_images": int(assets),
        "workspace_bytes": workspace_size(workspace),
        "embedding": get_meta(db, "embedding_contract"),
        "failures": failures,
    }
