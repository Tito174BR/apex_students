from __future__ import annotations

import hashlib
import json
import mimetypes
import re
import sqlite3
import uuid
from pathlib import Path

from rag_lab.db import utc_now

DOCUMENT_EXTENSIONS = {".pdf", ".md", ".markdown", ".docx", ".txt", ".json"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".gif"}
CONSOLIDATED_RE = re.compile(
    r"(?:todos?[\s._-]+os?[\s._-]+mapas?|consolidad[oa]|colet[aâ]nea|completo)",
    re.IGNORECASE,
)


def sha256_file(path: Path, block_size: int = 1024 * 1024) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while block := stream.read(block_size):
            digest.update(block)
    return digest.hexdigest()


def stable_document_id(source: Path, relative_path: str) -> str:
    key = f"apex-rag-lab:{source.name.casefold()}:{relative_path.casefold()}"
    return str(uuid.uuid5(uuid.NAMESPACE_URL, key))


def stable_asset_id(source: Path, relative_path: str) -> str:
    key = f"apex-rag-lab-asset:{source.name.casefold()}:{relative_path.casefold()}"
    return str(uuid.uuid5(uuid.NAMESPACE_URL, key))


def hierarchy(relative: Path) -> dict[str, object]:
    parents = list(relative.parent.parts)
    labels = ["area", "course", "discipline", "subject"]
    result: dict[str, object] = {
        label: parents[index] if index < len(parents) else None
        for index, label in enumerate(labels)
    }
    result["folders"] = parents
    result["document"] = relative.name
    return result


def _remove_existing_content(db: sqlite3.Connection, document_id: str) -> None:
    chunk_ids = db.execute(
        "SELECT id FROM chunks WHERE document_id=?",
        (document_id,),
    ).fetchall()
    for row in chunk_ids:
        db.execute("DELETE FROM chunks_fts WHERE chunk_id=?", (row["id"],))
    db.execute("DELETE FROM chunks WHERE document_id=?", (document_id,))
    db.execute("DELETE FROM document_units WHERE document_id=?", (document_id,))
    db.execute(
        "DELETE FROM duplicate_candidates WHERE document_id=? OR candidate_document_id=?",
        (document_id, document_id),
    )


def scan(source: Path, db: sqlite3.Connection) -> dict[str, int]:
    source = source.expanduser().resolve()
    if not source.is_dir():
        raise ValueError(f"Diretório de origem inexistente: {source}")

    now = utc_now()
    counters = {
        "files": 0,
        "documents": 0,
        "images": 0,
        "new": 0,
        "changed": 0,
        "unchanged": 0,
        "duplicates": 0,
        "missing": 0,
    }
    seen_documents: set[str] = set()
    seen_assets: set[str] = set()

    for path in sorted(source.rglob("*"), key=lambda item: item.as_posix().casefold()):
        if not path.is_file() or path.is_symlink():
            continue
        extension = path.suffix.casefold()
        if extension not in DOCUMENT_EXTENSIONS | IMAGE_EXTENSIONS:
            continue
        relative = path.relative_to(source)
        relative_text = relative.as_posix()
        stat = path.stat()
        digest = sha256_file(path)
        counters["files"] += 1

        if extension in IMAGE_EXTENSIONS:
            asset_id = stable_asset_id(source, relative_text)
            seen_assets.add(relative_text)
            existing = db.execute(
                "SELECT sha256 FROM assets WHERE id=?",
                (asset_id,),
            ).fetchone()
            db.execute(
                """
                INSERT INTO assets(
                  id,source_root,relative_path,extension,sha256,byte_size,
                  associated_document_id,created_at,updated_at
                ) VALUES(?,?,?,?,?,?,NULL,?,?)
                ON CONFLICT(id) DO UPDATE SET
                  sha256=excluded.sha256,
                  byte_size=excluded.byte_size,
                  updated_at=excluded.updated_at
                """,
                (
                    asset_id,
                    str(source),
                    relative_text,
                    extension,
                    digest,
                    stat.st_size,
                    now,
                    now,
                ),
            )
            counters["images"] += 1
            counters[
                "unchanged" if existing and existing["sha256"] == digest else "new"
            ] += 1
            continue

        document_id = stable_document_id(source, relative_text)
        seen_documents.add(relative_text)
        counters["documents"] += 1
        existing = db.execute(
            "SELECT source_sha256,version,status FROM documents WHERE id=?",
            (document_id,),
        ).fetchone()
        duplicate = db.execute(
            """
            SELECT id FROM documents
            WHERE source_sha256=? AND id<>? AND status<>'MISSING'
            ORDER BY created_at,id LIMIT 1
            """,
            (digest, document_id),
        ).fetchone()

        if existing and existing["source_sha256"] == digest:
            counters["unchanged"] += 1
            restored_status = existing["status"]
            if restored_status == "MISSING":
                has_chunks = db.execute(
                    "SELECT 1 FROM chunks WHERE document_id=? LIMIT 1",
                    (document_id,),
                ).fetchone()
                has_units = db.execute(
                    "SELECT 1 FROM document_units WHERE document_id=? LIMIT 1",
                    (document_id,),
                ).fetchone()
                restored_status = (
                    "INDEXED"
                    if has_chunks
                    else "INDEX_PENDING"
                    if has_units
                    else "EXTRACT_PENDING"
                )
            db.execute(
                "UPDATE documents SET mtime_ns=?,byte_size=?,status=?,updated_at=? WHERE id=?",
                (stat.st_mtime_ns, stat.st_size, restored_status, now, document_id),
            )
            continue

        if existing:
            _remove_existing_content(db, document_id)
            version = int(existing["version"]) + 1
            counters["changed"] += 1
        else:
            version = 1
            counters["new"] += 1

        status = "DUPLICATE" if duplicate else "EXTRACT_PENDING"
        if duplicate:
            counters["duplicates"] += 1
        media_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        db.execute(
            """
            INSERT INTO documents(
              id,source_root,relative_path,extension,media_type,hierarchy_json,
              source_sha256,byte_size,mtime_ns,version,status,duplicate_of,
              is_consolidated,created_at,updated_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
              media_type=excluded.media_type,
              hierarchy_json=excluded.hierarchy_json,
              source_sha256=excluded.source_sha256,
              byte_size=excluded.byte_size,
              mtime_ns=excluded.mtime_ns,
              version=excluded.version,
              status=excluded.status,
              duplicate_of=excluded.duplicate_of,
              text_sha256=NULL,
              text_simhash=NULL,
              extractor=NULL,
              embedding_model=NULL,
              embedding_dimension=NULL,
              page_count=0,
              extracted_chars=0,
              needs_ocr=0,
              review_reason=NULL,
              error=NULL,
              is_consolidated=excluded.is_consolidated,
              updated_at=excluded.updated_at
            """,
            (
                document_id,
                str(source),
                relative_text,
                extension,
                media_type,
                json.dumps(hierarchy(relative), ensure_ascii=False, sort_keys=True),
                digest,
                stat.st_size,
                stat.st_mtime_ns,
                version,
                status,
                duplicate["id"] if duplicate else None,
                int(bool(CONSOLIDATED_RE.search(path.stem))),
                now,
                now,
            ),
        )

    missing_documents = db.execute(
        "SELECT id,relative_path FROM documents WHERE source_root=? AND status<>'MISSING'",
        (str(source),),
    ).fetchall()
    for row in missing_documents:
        if row["relative_path"] not in seen_documents:
            db.execute(
                "UPDATE documents SET status='MISSING',updated_at=? WHERE id=?",
                (now, row["id"]),
            )
            counters["missing"] += 1
    db.execute(
        "DELETE FROM assets WHERE source_root=? AND relative_path NOT IN "
        "(SELECT value FROM json_each(?))",
        (str(source), json.dumps(sorted(seen_assets))),
    )
    _associate_assets(db, str(source))
    db.commit()
    return counters


def _associate_assets(db: sqlite3.Connection, source_root: str) -> None:
    documents = db.execute(
        "SELECT id,relative_path FROM documents WHERE source_root=? AND status<>'MISSING'",
        (source_root,),
    ).fetchall()
    by_directory: dict[str, list[sqlite3.Row]] = {}
    by_stem: dict[tuple[str, str], str] = {}
    for document in documents:
        path = Path(document["relative_path"])
        directory = path.parent.as_posix()
        by_directory.setdefault(directory, []).append(document)
        by_stem[(directory, path.stem.casefold())] = document["id"]

    assets = db.execute(
        "SELECT id,relative_path FROM assets WHERE source_root=?",
        (source_root,),
    ).fetchall()
    for asset in assets:
        path = Path(asset["relative_path"])
        directory = path.parent.as_posix()
        associated = by_stem.get((directory, path.stem.casefold()))
        if not associated and len(by_directory.get(directory, [])) == 1:
            associated = by_directory[directory][0]["id"]
        db.execute(
            "UPDATE assets SET associated_document_id=? WHERE id=?",
            (associated, asset["id"]),
        )
