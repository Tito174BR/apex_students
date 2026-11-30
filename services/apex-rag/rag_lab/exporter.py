from __future__ import annotations

import base64
import hashlib
import json
import shutil
import sqlite3
import uuid
from datetime import UTC, datetime
from pathlib import Path

from rag_lab import __version__
from rag_lab.db import SCHEMA_VERSION, get_meta

PACKAGE_SCHEMA = "apex-knowledge-package/v1"
IMPORT_LABEL_MAX_LENGTH = 500
IMPORT_BATCH_MAX_CHUNKS = 5_000
EXPORT_CONTRACT_VERSION = 2


def _import_label(value: str | None) -> str | None:
    """Keep navigational metadata inside the production import contract.

    Extracted content remains untouched in the chunk body.  Some noisy PDFs
    promote an entire paragraph to a heading; exporting that paragraph as a
    chapter/section label would make an otherwise valid batch impossible to
    import.
    """
    if value is None:
        return None
    normalized = " ".join(value.split())
    if len(normalized) <= IMPORT_LABEL_MAX_LENGTH:
        return normalized
    return normalized[: IMPORT_LABEL_MAX_LENGTH - 1].rstrip() + "…"


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while block := stream.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def _write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
    )


def export_package(
    db: sqlite3.Connection,
    output: Path,
    batch_documents: int = 25,
) -> dict[str, object]:
    output = output.expanduser().resolve()
    if output.exists() and not output.is_dir():
        raise ValueError(f"Saída não é um diretório: {output}")
    if output.exists() and any(output.iterdir()):
        raise ValueError(f"Diretório de saída não está vazio: {output}")
    output.mkdir(parents=True, exist_ok=True)
    if not 1 <= batch_documents <= 100:
        raise ValueError("batch-documents deve ficar entre 1 e 100")

    contract = get_meta(db, "embedding_contract")
    if not isinstance(contract, dict):
        raise TypeError("Índice sem contrato de embeddings")
    documents = db.execute(
        "SELECT * FROM documents WHERE status='INDEXED' ORDER BY relative_path,id"
    ).fetchall()
    if not documents:
        raise ValueError("Nenhum documento INDEXED para exportar")
    seed = json.dumps(
        {
            "export_contract_version": EXPORT_CONTRACT_VERSION,
            "batch_documents": batch_documents,
            "batch_max_chunks": IMPORT_BATCH_MAX_CHUNKS,
            "documents": [
                (row["id"], row["source_sha256"], row["version"]) for row in documents
            ],
            "embedding": contract,
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    package_id = str(
        uuid.uuid5(
            uuid.NAMESPACE_URL,
            "apex-package:" + hashlib.sha256(seed.encode()).hexdigest(),
        )
    )
    files: list[dict[str, object]] = []
    chunk_total = 0
    page_total = 0

    document_chunk_counts = {
        row["document_id"]: int(row["count"])
        for row in db.execute(
            "SELECT document_id,COUNT(*) AS count FROM chunks GROUP BY document_id"
        ).fetchall()
    }
    batches: list[list[sqlite3.Row]] = []
    current_batch: list[sqlite3.Row] = []
    current_chunks = 0
    for document in documents:
        document_chunks = document_chunk_counts.get(document["id"], 0)
        if document_chunks > IMPORT_BATCH_MAX_CHUNKS:
            raise ValueError(
                f"Documento excede {IMPORT_BATCH_MAX_CHUNKS} chunks: "
                f"{document['relative_path']}"
            )
        if current_batch and (
            len(current_batch) >= batch_documents
            or current_chunks + document_chunks > IMPORT_BATCH_MAX_CHUNKS
        ):
            batches.append(current_batch)
            current_batch = []
            current_chunks = 0
        current_batch.append(document)
        current_chunks += document_chunks
    if current_batch:
        batches.append(current_batch)

    for batch_number, selected in enumerate(batches, 1):
        batch_id = str(uuid.uuid5(uuid.UUID(package_id), f"batch:{batch_number}"))
        payload_documents: list[dict[str, object]] = []
        for document in selected:
            units = db.execute(
                "SELECT * FROM document_units WHERE document_id=? ORDER BY ordinal",
                (document["id"],),
            ).fetchall()
            chunks = db.execute(
                "SELECT * FROM chunks WHERE document_id=? ORDER BY ordinal",
                (document["id"],),
            ).fetchall()
            page_total += int(document["page_count"] or 0)
            chunk_total += len(chunks)
            payload_documents.append(
                {
                    "external_document_id": document["id"],
                    "relative_path": document["relative_path"],
                    "source_sha256": document["source_sha256"],
                    "text_sha256": document["text_sha256"],
                    "version": document["version"],
                    "media_type": document["media_type"],
                    "hierarchy": json.loads(document["hierarchy_json"]),
                    "extractor": document["extractor"],
                    "page_count": document["page_count"],
                    "is_consolidated": bool(document["is_consolidated"]),
                    "units": [
                        {
                            "ordinal": unit["ordinal"],
                            "page_number": unit["page_number"],
                            "chapter": _import_label(unit["chapter"]),
                            "section": _import_label(unit["section"]),
                            "char_count": unit["char_count"],
                        }
                        for unit in units
                    ],
                    "chunks": [
                        {
                            "id": chunk["id"],
                            "ordinal": chunk["ordinal"],
                            "page_number": chunk["page_number"],
                            "chapter": _import_label(chunk["chapter"]),
                            "section": _import_label(chunk["section"]),
                            "content": chunk["content"],
                            "embedding_base64": base64.b64encode(
                                chunk["vector"]
                            ).decode("ascii"),
                        }
                        for chunk in chunks
                    ],
                }
            )
        payload = {
            "schema": PACKAGE_SCHEMA,
            "package_id": package_id,
            "batch_id": batch_id,
            "batch_number": batch_number,
            "embedding": contract,
            "documents": payload_documents,
        }
        relative = Path("import-batches") / f"batch-{batch_number:05d}.json"
        path = output / relative
        _write_json(path, payload)
        files.append(
            {
                "path": relative.as_posix(),
                "sha256": _sha256(path),
                "bytes": path.stat().st_size,
                "kind": "IMPORT_BATCH",
            }
        )

    asset_records: list[dict[str, object]] = []
    assets = db.execute(
        """
        SELECT a.* FROM assets a
        JOIN documents d ON d.id=a.associated_document_id
        WHERE d.status='INDEXED' ORDER BY a.relative_path
        """
    ).fetchall()
    for asset in assets:
        source = Path(asset["source_root"]) / asset["relative_path"]
        if not source.is_file() or _sha256(source) != asset["sha256"]:
            continue
        relative = Path("assets") / f"{asset['id']}{asset['extension']}"
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, target)
        files.append(
            {
                "path": relative.as_posix(),
                "sha256": _sha256(target),
                "bytes": target.stat().st_size,
                "kind": "ASSOCIATED_IMAGE",
            }
        )
        asset_records.append(
            {
                "id": asset["id"],
                "relative_path": asset["relative_path"],
                "sha256": asset["sha256"],
                "associated_document_id": asset["associated_document_id"],
                "package_path": relative.as_posix(),
            }
        )
    if asset_records:
        asset_index = output / "assets.json"
        _write_json(asset_index, asset_records)
        files.append(
            {
                "path": "assets.json",
                "sha256": _sha256(asset_index),
                "bytes": asset_index.stat().st_size,
                "kind": "ASSET_INDEX",
            }
        )

    manifest = {
        "schema": PACKAGE_SCHEMA,
        "schema_version": SCHEMA_VERSION,
        "lab_version": __version__,
        "package_id": package_id,
        "created_at": datetime.now(UTC).isoformat(),
        "embedding": contract,
        "statistics": {
            "documents": len(documents),
            "chunks": chunk_total,
            "pages": page_total,
            "assets": len(asset_records),
            "batches": sum(file["kind"] == "IMPORT_BATCH" for file in files),
        },
        "files": sorted(files, key=lambda item: str(item["path"])),
    }
    _write_json(output / "manifest.json", manifest)
    result = verify_package(output)
    if not result["valid"]:
        raise RuntimeError("Pacote exportado falhou na verificação interna")
    _write_json(output / "integrity-report.json", result)
    return manifest


def verify_package(package: Path) -> dict[str, object]:
    package = package.expanduser().resolve()
    errors: list[str] = []
    manifest_path = package / "manifest.json"
    if not manifest_path.is_file():
        return {"valid": False, "errors": ["manifest.json ausente"]}
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return {"valid": False, "errors": [f"Manifesto inválido: {exc}"]}
    if manifest.get("schema") != PACKAGE_SCHEMA:
        errors.append("Schema do pacote incompatível")
    embedding = manifest.get("embedding")
    if not isinstance(embedding, dict) or not isinstance(
        embedding.get("dimension"), int
    ):
        errors.append("Contrato de embeddings ausente ou inválido")
        dimension = 0
    else:
        dimension = int(embedding["dimension"])
    checked = 0
    document_ids: set[str] = set()
    chunk_ids: set[str] = set()
    for entry in manifest.get("files", []):
        relative = Path(str(entry.get("path", "")))
        if relative.is_absolute() or ".." in relative.parts:
            errors.append(f"Caminho inseguro no manifesto: {relative}")
            continue
        path = package / relative
        if not path.is_file():
            errors.append(f"Arquivo ausente: {relative}")
            continue
        checked += 1
        if _sha256(path) != entry.get("sha256"):
            errors.append(f"Hash divergente: {relative}")
            continue
        if entry.get("kind") != "IMPORT_BATCH":
            continue
        try:
            batch = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            errors.append(f"Lote JSON inválido: {relative}")
            continue
        if batch.get("package_id") != manifest.get("package_id"):
            errors.append(f"package_id divergente: {relative}")
        if batch.get("embedding") != embedding:
            errors.append(f"Contrato de embedding divergente: {relative}")
        for document in batch.get("documents", []):
            document_id = str(document.get("external_document_id", ""))
            if document_id in document_ids:
                errors.append(f"Documento repetido: {document_id}")
            document_ids.add(document_id)
            for chunk in document.get("chunks", []):
                chunk_id = str(chunk.get("id", ""))
                if chunk_id in chunk_ids:
                    errors.append(f"Chunk repetido: {chunk_id}")
                chunk_ids.add(chunk_id)
                try:
                    vector = base64.b64decode(
                        chunk.get("embedding_base64", ""), validate=True
                    )
                except (ValueError, TypeError):
                    errors.append(f"Embedding Base64 inválido: {chunk_id}")
                    continue
                if len(vector) != dimension * 4:
                    errors.append(f"Dimensão inválida no chunk: {chunk_id}")
                if not str(chunk.get("content", "")).strip():
                    errors.append(f"Chunk vazio: {chunk_id}")
    expected = manifest.get("statistics", {})
    if expected.get("documents") != len(document_ids):
        errors.append("Contagem de documentos diverge do manifesto")
    if expected.get("chunks") != len(chunk_ids):
        errors.append("Contagem de chunks diverge do manifesto")
    return {
        "valid": not errors,
        "package_id": manifest.get("package_id"),
        "files_checked": checked,
        "documents_checked": len(document_ids),
        "chunks_checked": len(chunk_ids),
        "errors": errors,
    }
