import io
import json
import tempfile
import unittest
import uuid
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

import numpy as np
from docx import Document
from pypdf import PdfWriter

import app as production
from rag_core import norm, segments
from rag_lab.cli import _mutation_lock
from rag_lab.cli import main as cli_main
from rag_lab.db import connect, recover_interrupted
from rag_lab.exporter import _import_label, export_package, verify_package
from rag_lab.extractors import extract_pending
from rag_lab.indexer import index_pending
from rag_lab.reporting import build_report
from rag_lab.scanner import scan
from rag_lab.search import evaluate, query_index


class DeterministicEmbedder:
    def __init__(self):
        self.embedded_texts = 0

    def embed(self, texts, **_kwargs):
        for text in texts:
            self.embedded_texts += 1
            lowered = text.casefold()
            yield np.array(
                [
                    lowered.count("responsabilidade"),
                    lowered.count("estado"),
                    lowered.count("matemática"),
                    1.0,
                ],
                dtype=np.float32,
            )


class ExportMetadataContractTest(unittest.TestCase):
    def test_long_heading_is_bounded_without_changing_chunk_content(self):
        heading = "Título extraído incorretamente " * 40

        exported = _import_label(heading)

        self.assertIsNotNone(exported)
        self.assertEqual(len(exported), 500)
        self.assertTrue(exported.endswith("…"))


def write_text_pdf(path: Path, text: str, rotated: bool = False) -> None:
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    position = "0 1 -1 0 300 300 Tm" if rotated else "72 720 Td"
    stream = f"BT /F1 12 Tf {position} ({escaped}) Tj ET".encode(
        "latin-1", errors="replace"
    )
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Length "
        + str(len(stream)).encode()
        + b" >>\nstream\n"
        + stream
        + b"\nendstream",
    ]
    data = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data.extend(f"{index} 0 obj\n".encode())
        data.extend(obj)
        data.extend(b"\nendobj\n")
    xref = len(data)
    data.extend(f"xref\n0 {len(objects) + 1}\n".encode())
    data.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        data.extend(f"{offset:010d} 00000 n \n".encode())
    data.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    path.write_bytes(data)


class RagLabTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        root = Path(self.temp.name)
        self.source = root / "biblioteca"
        self.workspace = root / "workspace"
        subject = self.source / "Direito" / "Curso" / "Administrativo" / "Estado"
        subject.mkdir(parents=True)
        self.markdown = subject / "responsabilidade.md"
        self.markdown.write_text(
            "# Responsabilidade civil do Estado\n\n"
            "A responsabilidade objetiva do Estado exige dano e nexo causal.\n\n"
            "## Excludentes\n\nCaso fortuito pode romper o nexo causal.",
            encoding="utf-8",
        )
        (subject / "copia.md").write_bytes(self.markdown.read_bytes())
        self.pdf = subject / "apostila.pdf"
        write_text_pdf(
            self.pdf,
            "Responsabilidade civil do Estado e teoria do risco administrativo com conteúdo suficiente para busca por página.",
        )
        self.scanned = subject / "Mapa Mental Digitalizado.pdf"
        writer = PdfWriter()
        writer.add_blank_page(width=612, height=792)
        with self.scanned.open("wb") as stream:
            writer.write(stream)
        docx = Document()
        docx.add_heading("Capítulo DOCX", level=1)
        docx.add_paragraph(
            "Responsabilidade por omissão estatal em documento estruturado."
        )
        docx.save(subject / "capitulo.docx")
        (subject / "dados.json").write_text(
            json.dumps({"tema": "responsabilidade do Estado"}), encoding="utf-8"
        )
        (subject / "figura.png").write_bytes(b"fake-image-for-association")
        self.db = connect(self.workspace)
        self.encoder = DeterministicEmbedder()

    def tearDown(self):
        self.db.close()
        self.temp.cleanup()

    def test_complete_incremental_pipeline_and_compatibility(self):
        inventory = scan(self.source, self.db)
        self.assertEqual(inventory["documents"], 6)
        self.assertEqual(inventory["images"], 1)
        self.assertEqual(inventory["duplicates"], 1)

        extraction = extract_pending(
            self.db,
            self.workspace,
            allow_ocr=False,
            allow_docling=False,
        )
        self.assertGreaterEqual(extraction["completed"], 4)
        scanned = self.db.execute(
            "SELECT status,needs_ocr,review_reason FROM documents WHERE relative_path LIKE '%Mapa Mental%'"
        ).fetchone()
        self.assertEqual(scanned["status"], "REVIEW_REQUIRED")
        self.assertEqual(scanned["needs_ocr"], 1)
        self.assertIn("Mapa mental visual", scanned["review_reason"])

        indexed = index_pending(
            self.db,
            self.workspace,
            embedder=self.encoder,
        )
        self.assertGreater(indexed["chunks"], 0)
        self.assertEqual(production.segments("a " * 600), segments("a " * 600))
        np.testing.assert_allclose(production.norm([3, 4]), norm([3, 4]))

        hybrid = query_index(
            self.db,
            self.workspace,
            "responsabilidade civil do Estado",
            top_k=5,
            embedder=self.encoder,
        )
        self.assertTrue(hybrid)
        self.assertTrue(
            all(item["document_id"] and item["chunk_id"] for item in hybrid)
        )
        self.assertTrue(
            any(
                item["page"] == 1 for item in hybrid if item["source"] == "apostila.pdf"
            )
        )
        lexical = query_index(
            self.db,
            self.workspace,
            "omissão estatal",
            top_k=3,
            mode="text",
            embedder=self.encoder,
        )
        self.assertEqual(lexical[0]["source"], "capitulo.docx")

        # Unchanged scan/index does not initialize the model or recalculate
        # document embeddings.
        before_unchanged_index = self.encoder.embedded_texts
        scan(self.source, self.db)
        second = index_pending(self.db, self.workspace, embedder=self.encoder)
        self.assertEqual(second["embeddings"], 0)
        self.assertEqual(self.encoder.embedded_texts, before_unchanged_index)

        self.markdown.write_text(
            self.markdown.read_text(encoding="utf-8") + "\n\nControle administrativo.",
            encoding="utf-8",
        )
        changed = scan(self.source, self.db)
        self.assertEqual(changed["changed"], 1)
        self.assertEqual(
            self.db.execute(
                "SELECT version FROM documents WHERE relative_path LIKE '%responsabilidade.md'"
            ).fetchone()["version"],
            2,
        )
        extract_pending(self.db, self.workspace, allow_ocr=False, allow_docling=False)
        reindexed = index_pending(self.db, self.workspace, embedder=self.encoder)
        self.assertGreater(reindexed["embeddings"], 0)

    def test_large_document_resume_evaluation_export_and_integrity(self):
        large = (
            self.source
            / "Direito"
            / "Curso"
            / "Administrativo"
            / "Estado"
            / "grande.txt"
        )
        large.write_text(
            ("responsabilidade estado matemática " * 6000), encoding="utf-8"
        )
        scan(self.source, self.db)
        extract_pending(self.db, self.workspace, allow_ocr=False, allow_docling=False)

        document_id = self.db.execute(
            "SELECT id FROM documents WHERE relative_path LIKE '%grande.txt'"
        ).fetchone()["id"]
        self.db.execute(
            "UPDATE documents SET status='EXTRACTING' WHERE id=?", (document_id,)
        )
        self.db.commit()
        recovered = recover_interrupted(self.db)
        self.assertEqual(recovered["extract"], 1)
        extract_pending(self.db, self.workspace, allow_ocr=False, allow_docling=False)
        index_pending(self.db, self.workspace, embedder=self.encoder, batch_size=4)

        questions = Path(self.temp.name) / "questions.jsonl"
        questions.write_text(
            json.dumps(
                {
                    "question": "O que é responsabilidade civil do Estado?",
                    "expected_text": "responsabilidade",
                },
                ensure_ascii=False,
            )
            + "\n",
            encoding="utf-8",
        )
        metrics = evaluate(
            self.db,
            self.workspace,
            questions,
            top_k=5,
            embedder=self.encoder,
        )
        self.assertEqual(metrics["hit_at_5"], 1.0)

        report = build_report(self.db, self.workspace)
        self.assertGreater(report["chunks"], 100)
        self.assertGreaterEqual(report["ocr_documents"], 1)
        self.assertGreaterEqual(report["associated_images"], 1)

        package = Path(self.temp.name) / "export"
        manifest = export_package(self.db, package, batch_documents=2)
        self.assertGreater(manifest["statistics"]["documents"], 0)
        self.assertTrue(verify_package(package)["valid"])
        batch = next((package / "import-batches").glob("*.json"))
        batch.write_text(batch.read_text(encoding="utf-8") + " ", encoding="utf-8")
        self.assertFalse(verify_package(package)["valid"])

    def test_rotated_map_text_is_preserved_and_requires_review(self):
        map_dir = self.source / "Direito" / "Mapas Mentais" / "Administrativo"
        map_dir.mkdir(parents=True)
        rotated = map_dir / "responsabilidade-rotacionada.pdf"
        write_text_pdf(
            rotated,
            "Responsabilidade objetiva do Estado em um mapa com texto rotacionado.",
            rotated=True,
        )

        scan(self.source, self.db)
        extract_pending(
            self.db,
            self.workspace,
            allow_ocr=False,
            allow_docling=False,
        )

        document = self.db.execute(
            "SELECT id,status,review_reason FROM documents WHERE relative_path LIKE ?",
            ("%responsabilidade-rotacionada.pdf",),
        ).fetchone()
        self.assertEqual(document["status"], "REVIEW_REQUIRED")
        self.assertIn("texto rotacionado", document["review_reason"])
        unit = self.db.execute(
            "SELECT page_number,content FROM document_units WHERE document_id=?",
            (document["id"],),
        ).fetchone()
        self.assertEqual(unit["page_number"], 1)
        self.assertIn("Responsabilidade objetiva", unit["content"])

    def test_query_deduplicates_normalized_content(self):
        subject = self.source / "Direito" / "Curso" / "Duplicados"
        subject.mkdir(parents=True)
        (subject / "primeiro.txt").write_text(
            "tema repetido responsabilidade", encoding="utf-8"
        )
        (subject / "segundo.txt").write_text(
            "tema   repetido responsabilidade", encoding="utf-8"
        )
        scan(self.source, self.db)
        extract_pending(self.db, self.workspace, allow_ocr=False, allow_docling=False)
        index_pending(self.db, self.workspace, embedder=self.encoder)

        results = query_index(
            self.db,
            self.workspace,
            "tema repetido responsabilidade",
            top_k=5,
            embedder=self.encoder,
        )

        repeated = [
            result
            for result in results
            if result["text"] == "tema repetido responsabilidade"
        ]
        self.assertEqual(len(repeated), 1)

    def test_keyboard_interrupt_is_recoverable_without_traceback(self):
        scan(self.source, self.db)

        def interrupt(db, *_args, **_kwargs):
            document_id = db.execute(
                "SELECT id FROM documents WHERE status='EXTRACT_PENDING' LIMIT 1"
            ).fetchone()["id"]
            db.execute(
                "UPDATE documents SET status='EXTRACTING' WHERE id=?", (document_id,)
            )
            db.commit()
            raise KeyboardInterrupt

        with patch("rag_lab.cli.extract_pending", side_effect=interrupt):
            exit_code = cli_main(
                ["extract", "--workspace", str(self.workspace), "--no-ocr"]
            )

        self.assertEqual(exit_code, 130)
        self.assertEqual(
            self.db.execute(
                "SELECT COUNT(*) FROM documents WHERE status='EXTRACTING'"
            ).fetchone()[0],
            0,
        )
        latest_job = self.db.execute(
            "SELECT status,error FROM jobs ORDER BY started_at DESC LIMIT 1"
        ).fetchone()
        self.assertEqual(latest_job["status"], "FAILED")
        self.assertEqual(latest_job["error"], "Interrompido pelo usuário")

    def test_read_only_report_does_not_recover_active_writer(self):
        inventory = scan(self.source, self.db)
        document_id = self.db.execute(
            "SELECT id FROM documents WHERE status='EXTRACT_PENDING' LIMIT 1"
        ).fetchone()["id"]
        job_id = str(uuid.uuid4())
        self.db.execute(
            "UPDATE documents SET status='EXTRACTING' WHERE id=?", (document_id,)
        )
        self.db.execute(
            "INSERT INTO jobs(id,command,status,counters_json,started_at) "
            "VALUES(?,?,'RUNNING','{}',?)",
            (job_id, "extract", 1),
        )
        self.db.commit()

        output = io.StringIO()
        with redirect_stdout(output):
            exit_code = cli_main(["report", "--workspace", str(self.workspace)])

        self.assertEqual(inventory["documents"], 6)
        self.assertEqual(exit_code, 0)
        self.assertEqual(
            self.db.execute(
                "SELECT status FROM documents WHERE id=?", (document_id,)
            ).fetchone()["status"],
            "EXTRACTING",
        )
        self.assertEqual(
            self.db.execute("SELECT status FROM jobs WHERE id=?", (job_id,)).fetchone()[
                "status"
            ],
            "RUNNING",
        )

    def test_second_mutating_command_is_rejected_by_workspace_lock(self):
        errors = io.StringIO()
        with _mutation_lock(self.workspace), redirect_stderr(errors):
            exit_code = cli_main(
                [
                    "scan",
                    "--source",
                    str(self.source),
                    "--workspace",
                    str(self.workspace),
                ]
            )

        self.assertEqual(exit_code, 2)
        self.assertIn("Outra operação de escrita", errors.getvalue())

    def test_empty_workspace_fails_before_loading_embedding_model(self):
        empty_workspace = Path(self.temp.name) / "empty-workspace"
        with connect(empty_workspace) as empty_db:
            with self.assertRaisesRegex(ValueError, "Workspace vazio"):
                extract_pending(empty_db, empty_workspace)
            before = self.encoder.embedded_texts
            with self.assertRaisesRegex(ValueError, "Workspace vazio"):
                index_pending(empty_db, empty_workspace, embedder=self.encoder)
            self.assertEqual(self.encoder.embedded_texts, before)
            with self.assertRaisesRegex(ValueError, "Índice local vazio"):
                query_index(
                    empty_db,
                    empty_workspace,
                    "pergunta",
                    embedder=self.encoder,
                )
            self.assertEqual(self.encoder.embedded_texts, before)

        invalid_workspace = Path(self.temp.name) / "must-not-be-created"
        exit_code = cli_main(
            [
                "scan",
                "--source",
                str(Path(self.temp.name) / "does-not-exist"),
                "--workspace",
                str(invalid_workspace),
            ]
        )
        self.assertEqual(exit_code, 2)
        self.assertFalse(invalid_workspace.exists())


if __name__ == "__main__":
    unittest.main()
