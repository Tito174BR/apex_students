import base64
import tempfile
import unittest
import uuid
from contextlib import closing

import numpy as np
from pydantic import ValidationError

import app as rag
import knowledge_import as importer
from rag_core import CHUNK_OVERLAP, CHUNK_SIZE, vector_to_blob


class Encoder:
    def embed(self, texts, **_kwargs):
        for _text in texts:
            yield np.array([1.0, 0.0, 0.0, 0.0], dtype=np.float32)


class KnowledgeImportTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        rag.DB_PATH = f"{self.temp.name}/production.sqlite"
        rag.app.state.encoder = Encoder()
        self.org_a = str(uuid.uuid4())
        self.org_b = str(uuid.uuid4())
        self.user_a = str(uuid.uuid4())
        self.user_b = str(uuid.uuid4())
        self.session = str(uuid.uuid4())
        with closing(rag.connect()):
            pass

    def tearDown(self):
        self.temp.cleanup()

    def identity(self, org, user, role="ADMIN"):
        return rag.AgentIdentity(
            user_id=user,
            organization_id=org,
            role=role,
            session_id=self.session,
        )

    def payload(self, batch_id=None, external_id=None):
        vector = base64.b64encode(vector_to_blob([1, 0, 0, 0])).decode()
        return {
            "schema": importer.PACKAGE_SCHEMA,
            "package_id": str(uuid.uuid4()),
            "batch_id": batch_id or str(uuid.uuid4()),
            "batch_number": 1,
            "embedding": {
                "model": rag.MODEL,
                "dimension": 4,
                "dtype": "float32",
                "normalized": True,
                "chunk_size": CHUNK_SIZE,
                "chunk_overlap": CHUNK_OVERLAP,
                "fusion": "rrf",
                "rrf_k": 60,
                "runtime": "fastembed",
                "runtime_version": "test",
            },
            "documents": [
                {
                    "external_document_id": external_id or str(uuid.uuid4()),
                    "relative_path": "Direito/Curso/Estado/documento.md",
                    "source_sha256": "a" * 64,
                    "text_sha256": "b" * 64,
                    "version": 1,
                    "media_type": "text/markdown",
                    "hierarchy": {"area": "Direito"},
                    "extractor": "markdown",
                    "page_count": 1,
                    "is_consolidated": False,
                    "units": [
                        {
                            "ordinal": 1,
                            "page_number": 1,
                            "chapter": "Título",
                            "section": None,
                            "char_count": 20,
                        }
                    ],
                    "chunks": [
                        {
                            "id": str(uuid.uuid4()),
                            "ordinal": 1,
                            "page_number": 1,
                            "chapter": "Título",
                            "section": None,
                            "content": "responsabilidade civil do Estado",
                            "embedding_base64": vector,
                        }
                    ],
                }
            ],
        }

    def test_import_is_tenant_scoped_idempotent_and_rollbackable(self):
        payload = self.payload()
        body = importer.ImportBatch.model_validate(payload)
        result_a = importer.import_batch(body, self.identity(self.org_a, self.user_a))
        self.assertEqual(result_a["documents_created"], 1)
        unchanged = importer.import_batch(body, self.identity(self.org_a, self.user_a))
        self.assertEqual(unchanged["status"], "unchanged")
        conflicting = importer.ImportBatch.model_validate(
            {**payload, "package_id": str(uuid.uuid4())}
        )
        with self.assertRaises(rag.HTTPException) as conflict:
            importer.import_batch(conflicting, self.identity(self.org_a, self.user_a))
        self.assertEqual(conflict.exception.status_code, 409)

        body_b = importer.ImportBatch.model_validate(
            {**payload, "batch_id": str(uuid.uuid4())}
        )
        result_b = importer.import_batch(body_b, self.identity(self.org_b, self.user_b))
        self.assertEqual(result_b["documents_created"], 1)
        with closing(rag.connect()) as db:
            counts = db.execute(
                "SELECT organization_id,COUNT(*) AS n FROM documents GROUP BY organization_id"
            ).fetchall()
            self.assertEqual(
                {row["organization_id"]: row["n"] for row in counts},
                {self.org_a: 1, self.org_b: 1},
            )

        rollback = importer.rollback_batch(
            body.batch_id, self.identity(self.org_a, self.user_a)
        )
        self.assertEqual(rollback["documents_removed"], 1)
        with closing(rag.connect()) as db:
            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM documents WHERE organization_id=?",
                    (self.org_b,),
                ).fetchone()[0],
                1,
            )

    def test_reuses_existing_content_and_rejects_untrusted_scope_or_model(self):
        viewer_body = importer.ImportBatch.model_validate(self.payload())
        with self.assertRaises(rag.HTTPException) as forbidden:
            importer.import_batch(
                viewer_body,
                self.identity(self.org_a, self.user_a, role="VIEWER"),
            )
        self.assertEqual(forbidden.exception.status_code, 403)

        first = importer.ImportBatch.model_validate(self.payload())
        importer.import_batch(first, self.identity(self.org_a, self.user_a))
        second_payload = self.payload(external_id=str(uuid.uuid4()))
        second = importer.ImportBatch.model_validate(second_payload)
        reused = importer.import_batch(second, self.identity(self.org_a, self.user_a))
        self.assertEqual(reused["documents_reused"], 1)
        preserved = importer.rollback_batch(
            first.batch_id, self.identity(self.org_a, self.user_a)
        )
        self.assertEqual(preserved["documents_preserved"], 1)
        importer.rollback_batch(second.batch_id, self.identity(self.org_a, self.user_a))
        with closing(rag.connect()) as db:
            self.assertEqual(
                db.execute("SELECT COUNT(*) FROM documents").fetchone()[0], 0
            )

        with self.assertRaises(ValidationError):
            importer.ImportBatch.model_validate(
                {**self.payload(), "organization_id": self.org_b}
            )
        wrong = self.payload()
        wrong["embedding"] = {**wrong["embedding"], "model": "outro-modelo"}
        with self.assertRaises(rag.HTTPException) as conflict:
            importer.import_batch(
                importer.ImportBatch.model_validate(wrong),
                self.identity(self.org_a, self.user_a),
            )
        self.assertEqual(conflict.exception.status_code, 409)


if __name__ == "__main__":
    unittest.main()
