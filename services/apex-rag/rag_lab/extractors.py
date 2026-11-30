from __future__ import annotations

import hashlib
import importlib.util
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from docx import Document
from pypdf import PdfReader, mult

from rag_core import normalize_text
from rag_lab.db import utc_now

MIN_PAGE_CHARS = 40
MAX_DEFAULT_FILE_BYTES = 256 * 1024 * 1024
VISUAL_MAP_RE = re.compile(r"(?:mapa[\s._-]*mental|mapas?)", re.IGNORECASE)


@dataclass
class ExtractedUnit:
    ordinal: int
    content: str
    page_number: int | None = None
    chapter: str | None = None
    section: str | None = None
    status: str = "EXTRACTED"


@dataclass
class ExtractionResult:
    units: list[ExtractedUnit]
    extractor: str
    page_count: int
    needs_ocr: bool = False
    review_reasons: list[str] = field(default_factory=list)
    rotated_pages: list[int] = field(default_factory=list)

    @property
    def text(self) -> str:
        return "\n\n".join(unit.content for unit in self.units if unit.content.strip())


def extract_document(
    path: Path,
    artifacts_dir: Path,
    allow_ocr: bool = True,
    allow_docling: bool = True,
) -> ExtractionResult:
    extension = path.suffix.casefold()
    if extension in {".md", ".markdown"}:
        return extract_markdown(path)
    if extension == ".txt":
        return extract_text(path)
    if extension == ".json":
        return extract_json(path)
    if extension == ".docx":
        return extract_docx(path)
    if extension == ".pdf":
        return extract_pdf(path, artifacts_dir, allow_ocr, allow_docling)
    raise ValueError(f"Tipo não suportado: {extension}")


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8-sig", errors="replace")


def extract_text(path: Path) -> ExtractionResult:
    text = _read_text(path)
    units = [ExtractedUnit(1, text)] if normalize_text(text) else []
    return ExtractionResult(units, "text", 0)


def extract_json(path: Path) -> ExtractionResult:
    raw = _read_text(path)
    try:
        parsed = json.loads(raw)
        text = json.dumps(parsed, ensure_ascii=False, indent=2, sort_keys=True)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"JSON inválido: linha {exc.lineno}, coluna {exc.colno}"
        ) from exc
    return ExtractionResult([ExtractedUnit(1, text)], "json", 0)


def extract_markdown(path: Path) -> ExtractionResult:
    text = _read_text(path)
    units: list[ExtractedUnit] = []
    current_heading: str | None = None
    buffer: list[str] = []

    def flush() -> None:
        nonlocal buffer
        content = "\n".join(buffer).strip()
        if content:
            units.append(
                ExtractedUnit(
                    ordinal=len(units) + 1,
                    content=content,
                    chapter=current_heading,
                    section=current_heading,
                )
            )
        buffer = []

    for line in text.splitlines():
        heading = re.match(r"^#{1,6}\s+(.+?)\s*$", line)
        if heading:
            flush()
            current_heading = heading.group(1).strip()
            buffer.append(line)
        else:
            buffer.append(line)
    flush()
    return ExtractionResult(units, "markdown", 0)


def extract_docx(path: Path) -> ExtractionResult:
    try:
        document = Document(path)
    except Exception as exc:
        raise ValueError("DOCX inválido") from exc

    units: list[ExtractedUnit] = []
    section: str | None = None
    buffer: list[str] = []

    def flush() -> None:
        nonlocal buffer
        content = "\n".join(buffer).strip()
        if content:
            units.append(
                ExtractedUnit(
                    len(units) + 1,
                    content,
                    chapter=section,
                    section=section,
                )
            )
        buffer = []

    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if not text:
            continue
        style = (paragraph.style.name if paragraph.style else "").casefold()
        if style.startswith(("heading", "título")):
            flush()
            section = text
        buffer.append(text)

    for table in document.tables:
        flush()
        rows = [
            " | ".join(normalize_text(cell.text) for cell in row.cells)
            for row in table.rows
        ]
        content = "\n".join(row for row in rows if row.strip(" |"))
        if content:
            units.append(
                ExtractedUnit(
                    len(units) + 1,
                    content,
                    chapter=section,
                    section=section or "Tabela",
                )
            )
    flush()
    return ExtractionResult(units, "python-docx", 0)


def _pypdf_units(
    path: Path,
) -> tuple[list[ExtractedUnit], int, list[int], list[int]]:
    try:
        reader = PdfReader(path)
    except Exception as exc:
        raise ValueError("PDF inválido ou criptografado") from exc
    if reader.is_encrypted:
        try:
            if reader.decrypt("") == 0:
                raise ValueError("PDF criptografado requer senha")
        except Exception as exc:
            raise ValueError("PDF criptografado requer senha") from exc

    units: list[ExtractedUnit] = []
    insufficient: list[int] = []
    rotated_pages: list[int] = []
    for page_number, page in enumerate(reader.pages, 1):
        page_has_rotated_text = False

        def detect_rotation(
            text: str,
            current_matrix: list[float],
            text_matrix: list[float],
            _font: object,
            _font_size: float,
        ) -> None:
            nonlocal page_has_rotated_text
            if not normalize_text(text):
                return
            matrix = mult(text_matrix, current_matrix)
            angle = round(math.degrees(math.atan2(matrix[1], matrix[0]))) % 360
            if angle in {90, 180, 270}:
                page_has_rotated_text = True

        # O modo layout do pypdf ignora texto rotacionado. O modo plain aceita
        # explicitamente as quatro orientações e preserva o conteúdo dos mapas.
        text = (
            page.extract_text(
                orientations=(0, 90, 180, 270),
                visitor_text=detect_rotation,
            )
            or ""
        )
        if page_has_rotated_text:
            rotated_pages.append(page_number)
        cleaned = text.strip()
        if len(normalize_text(cleaned)) < MIN_PAGE_CHARS:
            insufficient.append(page_number)
        if cleaned:
            units.append(
                ExtractedUnit(
                    ordinal=page_number,
                    content=cleaned,
                    page_number=page_number,
                    chapter=f"Página {page_number}",
                )
            )
    return units, len(reader.pages), insufficient, rotated_pages


def _run_selective_ocr(source: Path, output: Path) -> tuple[bool, str | None]:
    executable = shutil.which("ocrmypdf")
    if not executable:
        return False, "OCRmyPDF não instalado"
    output.parent.mkdir(parents=True, exist_ok=True)
    command = [
        executable,
        "--skip-text",
        "--output-type",
        "pdf",
        "--jobs",
        "1",
        "--quiet",
        str(source),
        str(output),
    ]
    environment = {
        **os.environ,
        "OMP_NUM_THREADS": "1",
        "OPENBLAS_NUM_THREADS": "1",
    }
    try:
        completed = subprocess.run(
            command,
            check=False,
            capture_output=True,
            text=True,
            timeout=900,
            env=environment,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return False, f"Falha executando OCR: {type(exc).__name__}"
    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout).strip().splitlines()
        return False, "OCR falhou" + (f": {detail[-1][:240]}" if detail else "")
    return True, None


def _docling_available() -> bool:
    return importlib.util.find_spec("docling") is not None


def _extract_with_docling(path: Path) -> ExtractionResult | None:
    if not _docling_available():
        return None
    try:
        from docling.document_converter import DocumentConverter

        result = DocumentConverter().convert(path)
        text = result.document.export_to_markdown()
    except Exception:  # noqa: BLE001 - Docling is an optional isolated adapter.
        return None
    if not normalize_text(text):
        return None
    return ExtractionResult(
        [ExtractedUnit(1, text, chapter="Documento estruturado")],
        "docling",
        1,
    )


def extract_pdf(
    path: Path,
    artifacts_dir: Path,
    allow_ocr: bool,
    allow_docling: bool,
) -> ExtractionResult:
    units, page_count, insufficient, rotated_pages = _pypdf_units(path)
    ratio = len(insufficient) / max(page_count, 1)
    needs_ocr = bool(insufficient)
    review_reasons: list[str] = []
    extractor = "pypdf"
    is_visual_map = bool(VISUAL_MAP_RE.search(path.as_posix()))

    # Docling is useful for complex born-digital pages, but is optional because
    # its model/runtime footprint is intentionally not imposed on the basic lab.
    complex_layout = (
        units
        and ratio < 0.5
        and (
            bool(re.search(r"(?:tabela|quadro|fluxograma)", path.stem, re.IGNORECASE))
            or sum(" | " in unit.content for unit in units) > 2
            or sum(
                bool(re.search(r"\S\s{4,}\S\s{4,}\S", line))
                for unit in units
                for line in unit.content.splitlines()
            )
            >= 3
        )
    )
    if complex_layout:
        if allow_docling and _docling_available():
            structured = _extract_with_docling(path)
            if structured:
                return structured
            review_reasons.append("Docling falhou ao interpretar o layout complexo")
        elif allow_docling:
            review_reasons.append(
                "Layout complexo detectado; Docling opcional não instalado"
            )

    if insufficient and allow_ocr:
        stat = path.stat()
        ocr_key = f"{path}:{stat.st_size}:{stat.st_mtime_ns}"
        ocr_path = (
            artifacts_dir
            / "ocr"
            / f"{hashlib.sha256(ocr_key.encode()).hexdigest()}.pdf"
        )
        ok, issue = (
            (True, None) if ocr_path.is_file() else _run_selective_ocr(path, ocr_path)
        )
        if ok:
            ocr_units, ocr_pages, remaining, ocr_rotated_pages = _pypdf_units(ocr_path)
            if len("".join(unit.content for unit in ocr_units)) > len(
                "".join(unit.content for unit in units)
            ):
                units, page_count, insufficient = ocr_units, ocr_pages, remaining
                rotated_pages = ocr_rotated_pages
                extractor = "ocrmypdf+pypdf"
            if remaining:
                review_reasons.append(
                    "Páginas com conteúdo insuficiente após OCR: "
                    + ", ".join(map(str, remaining[:30]))
                )
        else:
            review_reasons.append(issue or "OCR indisponível")
    elif insufficient:
        review_reasons.append("OCR necessário, mas desativado")

    if is_visual_map:
        if rotated_pages:
            review_reasons.append(
                "Mapa mental com texto rotacionado nas páginas "
                + ", ".join(map(str, rotated_pages[:30]))
                + ": o texto foi preservado, mas as relações espaciais exigem revisão"
            )
        else:
            review_reasons.append(
                "Mapa mental visual: relações entre elementos não foram recuperadas com confiança"
            )
    if not units:
        review_reasons.append("PDF sem texto extraível")
    return ExtractionResult(
        units=units,
        extractor=extractor,
        page_count=page_count,
        needs_ocr=needs_ocr,
        review_reasons=list(dict.fromkeys(review_reasons)),
        rotated_pages=rotated_pages,
    )


def text_fingerprint(text: str) -> tuple[str, str]:
    normalized = normalize_text(text).casefold()
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    weights = [0] * 64
    tokens = re.findall(r"\w+", normalized)
    for token in tokens:
        value = int.from_bytes(
            hashlib.blake2b(token.encode(), digest_size=8).digest(), "big"
        )
        for bit in range(64):
            weights[bit] += 1 if value & (1 << bit) else -1
    simhash = sum(1 << bit for bit, weight in enumerate(weights) if weight >= 0)
    return digest, f"{simhash:016x}"


def simhash_similarity(left: str, right: str) -> float:
    distance = (int(left, 16) ^ int(right, 16)).bit_count()
    return 1.0 - distance / 64.0


def extract_pending(
    db: sqlite3.Connection,
    workspace: Path,
    retry_errors: bool = False,
    allow_ocr: bool = True,
    allow_docling: bool = True,
    max_file_bytes: int = MAX_DEFAULT_FILE_BYTES,
    progress: Callable[[dict[str, int], str], None] | None = None,
) -> dict[str, int]:
    statuses = ["EXTRACT_PENDING"]
    if retry_errors:
        statuses.extend(["FAILED", "REVIEW_REQUIRED"])
    placeholders = ",".join("?" for _ in statuses)
    rows = db.execute(
        f"SELECT * FROM documents WHERE status IN ({placeholders}) ORDER BY relative_path",
        statuses,
    ).fetchall()
    if not rows and db.execute("SELECT COUNT(*) FROM documents").fetchone()[0] == 0:
        raise ValueError(
            "Workspace vazio. Rode primeiro: python -m rag_lab scan "
            '--source "/pasta/real" --workspace "..."'
        )
    counters = {
        "total": len(rows),
        "completed": 0,
        "errors": 0,
        "review_required": 0,
        "ocr_documents": 0,
        "pages": 0,
    }

    for row in rows:
        document_id = row["id"]
        path = Path(row["source_root"]) / row["relative_path"]
        db.execute(
            "UPDATE documents SET status='EXTRACTING',error=NULL,updated_at=? WHERE id=?",
            (utc_now(), document_id),
        )
        db.commit()
        try:
            if not path.is_file():
                raise ValueError("Arquivo não encontrado")
            if path.stat().st_size > max_file_bytes:
                raise ValueError(
                    f"Arquivo excede o limite de {max_file_bytes // (1024 * 1024)} MB"
                )
            result = extract_document(
                path,
                workspace / "artifacts",
                allow_ocr=allow_ocr,
                allow_docling=allow_docling,
            )
            text_sha, simhash = text_fingerprint(result.text)
            with db:
                db.execute(
                    "DELETE FROM document_units WHERE document_id=?", (document_id,)
                )
                for unit in result.units:
                    db.execute(
                        """
                        INSERT INTO document_units(
                          document_id,ordinal,page_number,chapter,section,content,
                          char_count,extraction_status
                        ) VALUES(?,?,?,?,?,?,?,?)
                        """,
                        (
                            document_id,
                            unit.ordinal,
                            unit.page_number,
                            unit.chapter,
                            unit.section,
                            unit.content,
                            len(unit.content),
                            unit.status,
                        ),
                    )
                status = "REVIEW_REQUIRED" if result.review_reasons else "INDEX_PENDING"
                db.execute(
                    """
                    UPDATE documents SET
                      status=?,text_sha256=?,text_simhash=?,extractor=?,page_count=?,
                      extracted_chars=?,needs_ocr=?,review_reason=?,error=NULL,updated_at=?
                    WHERE id=?
                    """,
                    (
                        status,
                        text_sha,
                        simhash,
                        result.extractor,
                        result.page_count,
                        len(result.text),
                        int(result.needs_ocr),
                        "; ".join(result.review_reasons) or None,
                        utc_now(),
                        document_id,
                    ),
                )
                if len(normalize_text(result.text)) >= MIN_PAGE_CHARS:
                    _record_text_duplicates(
                        db, document_id, text_sha, simhash, len(result.text)
                    )
            counters["completed"] += 1
            counters["pages"] += result.page_count
            counters["ocr_documents"] += int(result.needs_ocr)
            counters["review_required"] += int(bool(result.review_reasons))
        except Exception as exc:  # noqa: BLE001 - one bad document must not abort the library.
            db.execute(
                "UPDATE documents SET status='FAILED',error=?,updated_at=? WHERE id=?",
                (str(exc)[:1000], utc_now(), document_id),
            )
            db.commit()
            counters["errors"] += 1
        if progress:
            progress(counters, row["relative_path"])
    return counters


def _record_text_duplicates(
    db: sqlite3.Connection,
    document_id: str,
    text_sha: str,
    simhash: str,
    text_length: int,
) -> None:
    db.execute(
        "DELETE FROM duplicate_candidates WHERE document_id=? OR candidate_document_id=?",
        (document_id, document_id),
    )
    candidates = db.execute(
        """
        SELECT id,text_sha256,text_simhash,extracted_chars FROM documents
        WHERE id<>? AND text_simhash IS NOT NULL AND status NOT IN ('MISSING','FAILED')
        """,
        (document_id,),
    ).fetchall()
    for candidate in candidates:
        reason = None
        similarity = 0.0
        if candidate["text_sha256"] == text_sha:
            reason, similarity = "EXACT_TEXT", 1.0
        else:
            lengths = (text_length, int(candidate["extracted_chars"] or 0))
            length_ratio = min(lengths) / max(max(lengths), 1)
            similarity = simhash_similarity(simhash, candidate["text_simhash"])
            if length_ratio >= 0.8 and similarity >= 0.94:
                reason = "NEAR_TEXT"
        if reason:
            first, second = sorted((document_id, candidate["id"]))
            db.execute(
                """
                INSERT OR REPLACE INTO duplicate_candidates(
                  document_id,candidate_document_id,reason,similarity,created_at
                ) VALUES(?,?,?,?,?)
                """,
                (first, second, reason, similarity, utc_now()),
            )
