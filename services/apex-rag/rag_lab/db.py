from __future__ import annotations

import json
import sqlite3
import time
from contextlib import closing
from pathlib import Path

SCHEMA_VERSION = 1
DB_FILENAME = "rag-lab.sqlite"


def utc_now() -> int:
    return int(time.time())


def database_path(workspace: Path) -> Path:
    return workspace.expanduser().resolve() / DB_FILENAME


def connect(workspace: Path) -> sqlite3.Connection:
    root = workspace.expanduser().resolve()
    root.mkdir(parents=True, exist_ok=True)
    (root / "artifacts").mkdir(exist_ok=True)
    (root / "tmp").mkdir(exist_ok=True)
    db = sqlite3.connect(database_path(root), timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    initialize(db)
    return db


def initialize(db: sqlite3.Connection) -> None:
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS lab_meta (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY,
          source_root TEXT NOT NULL,
          relative_path TEXT NOT NULL,
          extension TEXT NOT NULL,
          media_type TEXT NOT NULL,
          hierarchy_json TEXT NOT NULL,
          source_sha256 TEXT NOT NULL,
          byte_size INTEGER NOT NULL,
          mtime_ns INTEGER NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL CHECK (status IN (
            'DISCOVERED','EXTRACT_PENDING','EXTRACTING','EXTRACTED',
            'INDEX_PENDING','INDEXING','INDEXED','REVIEW_REQUIRED',
            'FAILED','MISSING','DUPLICATE'
          )),
          duplicate_of TEXT REFERENCES documents(id),
          text_sha256 TEXT,
          text_simhash TEXT,
          extractor TEXT,
          embedding_model TEXT,
          embedding_dimension INTEGER,
          page_count INTEGER NOT NULL DEFAULT 0,
          extracted_chars INTEGER NOT NULL DEFAULT 0,
          needs_ocr INTEGER NOT NULL DEFAULT 0 CHECK (needs_ocr IN (0,1)),
          review_reason TEXT,
          error TEXT,
          is_consolidated INTEGER NOT NULL DEFAULT 0 CHECK (is_consolidated IN (0,1)),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(source_root, relative_path)
        );

        CREATE INDEX IF NOT EXISTS idx_lab_documents_status
          ON documents(status, relative_path);
        CREATE INDEX IF NOT EXISTS idx_lab_documents_sha
          ON documents(source_sha256);
        CREATE INDEX IF NOT EXISTS idx_lab_documents_text_sha
          ON documents(text_sha256);

        CREATE TABLE IF NOT EXISTS document_units (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          ordinal INTEGER NOT NULL,
          page_number INTEGER,
          chapter TEXT,
          section TEXT,
          content TEXT NOT NULL,
          char_count INTEGER NOT NULL,
          extraction_status TEXT NOT NULL,
          UNIQUE(document_id, ordinal)
        );

        CREATE TABLE IF NOT EXISTS chunks (
          id TEXT PRIMARY KEY,
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          ordinal INTEGER NOT NULL,
          page_number INTEGER,
          chapter TEXT,
          section TEXT,
          relative_path TEXT NOT NULL,
          content TEXT NOT NULL,
          vector BLOB,
          embedding_model TEXT,
          embedding_dimension INTEGER,
          created_at INTEGER NOT NULL,
          UNIQUE(document_id, ordinal)
        );

        CREATE INDEX IF NOT EXISTS idx_lab_chunks_document
          ON chunks(document_id, ordinal);
        CREATE INDEX IF NOT EXISTS idx_lab_chunks_model
          ON chunks(embedding_model, embedding_dimension);

        CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts
          USING fts5(content, chunk_id UNINDEXED, tokenize='unicode61 remove_diacritics 2');

        CREATE TABLE IF NOT EXISTS assets (
          id TEXT PRIMARY KEY,
          source_root TEXT NOT NULL,
          relative_path TEXT NOT NULL,
          extension TEXT NOT NULL,
          sha256 TEXT NOT NULL,
          byte_size INTEGER NOT NULL,
          associated_document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(source_root, relative_path)
        );

        CREATE TABLE IF NOT EXISTS duplicate_candidates (
          document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          candidate_document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          reason TEXT NOT NULL,
          similarity REAL NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY(document_id, candidate_document_id, reason)
        );

        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          command TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED')),
          counters_json TEXT NOT NULL,
          error TEXT,
          started_at INTEGER NOT NULL,
          finished_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS evaluation_runs (
          id TEXT PRIMARY KEY,
          questions_path TEXT NOT NULL,
          top_k INTEGER NOT NULL,
          metrics_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        """
    )
    db.execute(
        "INSERT INTO lab_meta(key,value) VALUES('schema_version',?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (str(SCHEMA_VERSION),),
    )
    db.commit()


def set_meta(db: sqlite3.Connection, key: str, value: object) -> None:
    encoded = json.dumps(value, ensure_ascii=False, sort_keys=True)
    db.execute(
        "INSERT INTO lab_meta(key,value) VALUES(?,?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, encoded),
    )


def get_meta(db: sqlite3.Connection, key: str, default: object = None) -> object:
    row = db.execute("SELECT value FROM lab_meta WHERE key=?", (key,)).fetchone()
    if not row:
        return default
    try:
        return json.loads(row["value"])
    except json.JSONDecodeError:
        return row["value"]


def recover_interrupted(db: sqlite3.Connection) -> dict[str, int]:
    extracted = db.execute(
        "UPDATE documents SET status='EXTRACT_PENDING', updated_at=? "
        "WHERE status='EXTRACTING'",
        (utc_now(),),
    ).rowcount
    indexed = db.execute(
        "UPDATE documents SET status='INDEX_PENDING', updated_at=? "
        "WHERE status='INDEXING'",
        (utc_now(),),
    ).rowcount
    db.execute(
        "UPDATE jobs SET status='FAILED', error='Execução interrompida', finished_at=? "
        "WHERE status='RUNNING'",
        (utc_now(),),
    )
    db.commit()
    return {"extract": extracted, "index": indexed}


def workspace_size(workspace: Path) -> int:
    total = 0
    for path in workspace.expanduser().resolve().rglob("*"):
        if path.is_file():
            total += path.stat().st_size
    return total


def close_quietly(db: sqlite3.Connection | None) -> None:
    if db is not None:
        with closing(db):
            pass
