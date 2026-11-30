import io
import os
import tempfile
import threading
import zipfile
import time
import unittest
import uuid
from contextlib import closing

import jwt
import numpy as np
from pydantic import ValidationError

import app as rag


class Encoder:
    def embed(self, _texts, **_kwargs):
        return iter([np.array([1.0, 0.0], dtype=np.float32)])


class MultiTenantRagTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        rag.DB_PATH = os.path.join(self.temp.name, 'rag.sqlite')
        rag.app.state.encoder = Encoder()
        rag.app.state.identity_secret = '01234567890123456789012345678901'
        self.org_a = str(uuid.uuid4())
        self.org_b = str(uuid.uuid4())
        self.user_a = str(uuid.uuid4())
        self.user_b = str(uuid.uuid4())
        self.session = str(uuid.uuid4())
        with closing(rag.connect()):
            pass

    def tearDown(self):
        self.temp.cleanup()

    def identity(self, organization_id, user_id, role='MEMBER'):
        return rag.AgentIdentity(
            user_id=user_id,
            organization_id=organization_id,
            role=role,
            session_id=self.session,
        )

    def insert(self, document_id, organization_id, user_id, visibility, source):
        vector = rag.norm([1.0, 0.0]).tobytes()
        with closing(rag.connect()) as db, db:
            db.execute(
                '''INSERT INTO documents(
                  id,namespace,source,sha256,embedding_model,organization_id,
                  owner_user_id,visibility,created_at,updated_at
                ) VALUES(?, 'estudos', ?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())''',
                (document_id, source, 'a' * 64, rag.MODEL, organization_id, user_id, visibility),
            )
            cursor = db.execute(
                '''INSERT INTO chunks(document_id,namespace,content,vector,organization_id)
                   VALUES(?, 'estudos', ?, ?, ?)''',
                (document_id, f'conteúdo de {source}', vector, organization_id),
            )
            db.execute(
                'INSERT INTO chunks_fts(content,chunk_id) VALUES(?,?)',
                (f'conteúdo de {source}', str(cursor.lastrowid)),
            )

    def test_read_key_prefers_file_and_falls_back_to_plain_env(self):
        path = os.path.join(self.temp.name, 'token')
        with open(path, 'w', encoding='utf-8') as file:
            file.write('from-file\n')
        saved = {k: os.environ.pop(k, None) for k in ('RAG_TOKEN_FILE', 'RAG_TOKEN')}
        try:
            os.environ['RAG_TOKEN'] = 'from-env'
            self.assertEqual(rag.read_key('RAG_TOKEN_FILE'), 'from-env')
            os.environ['RAG_TOKEN_FILE'] = path
            self.assertEqual(rag.read_key('RAG_TOKEN_FILE'), 'from-file')
            del os.environ['RAG_TOKEN_FILE'], os.environ['RAG_TOKEN']
            self.assertEqual(rag.read_key('RAG_TOKEN_FILE'), '')
        finally:
            for k, v in saved.items():
                os.environ.pop(k, None)
                if v is not None:
                    os.environ[k] = v

    def test_filters_candidates_before_ranking(self):
        doc_a, doc_b = str(uuid.uuid4()), str(uuid.uuid4())
        self.insert(doc_a, self.org_a, self.user_a, 'ORGANIZATION', 'mesmo.txt')
        self.insert(doc_b, self.org_b, self.user_b, 'ORGANIZATION', 'mesmo.txt')
        result = rag.search(
            rag.Query(question='conteúdo', document_ids=[doc_a, doc_b]),
            self.identity(self.org_a, self.user_a),
        )
        self.assertEqual([item['document_id'] for item in result], [doc_a])

    def test_private_document_stays_private_inside_org(self):
        document_id = str(uuid.uuid4())
        self.insert(document_id, self.org_a, self.user_a, 'PRIVATE', 'privado.md')
        query = rag.Query(question='conteúdo', document_ids=[document_id])
        self.assertEqual(len(rag.search(query, self.identity(self.org_a, self.user_a))), 1)
        self.assertEqual(rag.search(query, self.identity(self.org_a, self.user_b)), [])

    def test_search_streams_more_than_five_thousand_chunks(self):
        document_id = str(uuid.uuid4())
        self.insert(document_id, self.org_a, self.user_a, 'PRIVATE', 'grande.md')
        vector = rag.norm([1.0, 0.0]).tobytes()
        with closing(rag.connect()) as db, db:
            db.executemany(
                '''INSERT INTO chunks(document_id,namespace,content,vector,organization_id)
                   VALUES(?, 'estudos', ?, ?, ?)''',
                [
                    (document_id, f'trecho {index}', vector, self.org_a)
                    for index in range(5000)
                ],
            )
        result = rag.search(
            rag.Query(question='conteúdo', top_k=1, document_ids=[document_id]),
            self.identity(self.org_a, self.user_a),
        )
        self.assertEqual(len(result), 1)

    def test_search_deduplicates_identical_content_from_different_documents(self):
        first, second = str(uuid.uuid4()), str(uuid.uuid4())
        self.insert(first, self.org_a, self.user_a, 'PRIVATE', 'repetido.md')
        self.insert(second, self.org_a, self.user_a, 'PRIVATE', 'repetido.md')

        result = rag.search(
            rag.Query(question='conteúdo repetido', top_k=2, document_ids=[first, second]),
            self.identity(self.org_a, self.user_a),
        )

        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]['text'], 'conteúdo de repetido.md')

    def test_legacy_document_without_org_is_quarantined(self):
        with closing(rag.connect()) as db, db:
            db.execute(
                'INSERT INTO documents(id,namespace,source,sha256,embedding_model) VALUES(?,?,?,?,?)',
                ('legacy', 'estudos', 'legacy.txt', 'b' * 64, rag.MODEL),
            )
        self.assertEqual(
            rag.search(
                rag.Query(question='legacy', document_ids=[]),
                self.identity(self.org_a, self.user_a),
            ),
            [],
        )

    def test_ingest_embeds_outside_the_global_lock(self):
        free_during_embed = []

        class LockProbe:
            def embed(_self, _texts, **_kwargs):
                def probe():
                    free = rag.LOCK.acquire(blocking=False)
                    if free:
                        rag.LOCK.release()
                    free_during_embed.append(free)
                thread = threading.Thread(target=probe)
                thread.start()
                thread.join()
                return iter([np.array([1.0, 0.0], dtype=np.float32)])

        rag.app.state.encoder = LockProbe()
        upload = type('Upload', (), {'file': io.BytesIO('texto de estudo'.encode()), 'filename': 'a.txt'})()
        rag.ingest(upload, 'estudos', str(uuid.uuid4()), 'PRIVATE',
                   self.identity(self.org_a, self.user_a))
        self.assertEqual(free_during_embed, [True])

    def test_docx_that_expands_too_much_is_rejected(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('word/document.xml', b'0' * (rag.MAX_DOCX_UNCOMPRESSED_BYTES + 1))
        self.assertLess(len(buffer.getvalue()), rag.MAX_FILE_BYTES)
        with self.assertRaises(rag.HTTPException) as caught:
            rag.extract(buffer.getvalue(), 'bomba.docx')
        self.assertEqual(caught.exception.status_code, 413)

    def test_only_documents_authorized_by_backend_are_retrieved(self):
        approved, pending = str(uuid.uuid4()), str(uuid.uuid4())
        self.insert(approved, self.org_a, self.user_b, 'ORGANIZATION', 'aprovado.md')
        self.insert(pending, self.org_a, self.user_b, 'ORGANIZATION', 'pendente.md')
        result = rag.search(
            rag.Query(question='conteúdo', top_k=8, document_ids=[approved]),
            self.identity(self.org_a, self.user_a),
        )
        self.assertEqual([item['document_id'] for item in result], [approved])
        with self.assertRaises(ValidationError):
            rag.Query(question='conteúdo')

    def test_lab_batch_documents_are_retrieved_inside_their_org(self):
        imported = str(uuid.uuid4())
        self.insert(imported, self.org_a, self.user_b, 'ORGANIZATION', 'lote.md')
        with closing(rag.connect()) as db, db:
            db.execute('UPDATE documents SET import_batch_id=? WHERE id=?', ('lote-1', imported))
        query = rag.Query(question='conteúdo', document_ids=[])
        self.assertEqual(
            [item['document_id'] for item in rag.search(query, self.identity(self.org_a, self.user_a))],
            [imported],
        )
        self.assertEqual(rag.search(query, self.identity(self.org_b, self.user_a)), [])

    def test_delete_is_idempotent_for_never_indexed_document(self):
        missing = str(uuid.uuid4())
        self.assertEqual(
            rag.delete_document(missing, self.identity(self.org_a, self.user_a)),
            {'deleted': False, 'document_id': missing},
        )

    def token(self, **overrides):
        now = int(time.time())
        claims = {
            'type': 'agent-identity', 'sub': self.user_a, 'org': self.org_a,
            'role': 'MEMBER', 'sid': self.session, 'iss': 'apex-backend',
            'aud': 'apex-rag', 'iat': now, 'exp': now + 60, 'jti': str(uuid.uuid4()),
        }
        claims.update(overrides)
        return jwt.encode(claims, rag.app.state.identity_secret, algorithm='HS256')

    def test_accepts_valid_signed_identity(self):
        identity = rag.authenticated_identity(None, self.token())
        self.assertEqual(identity.organization_id, self.org_a)
        self.assertEqual(identity.user_id, self.user_a)

    def test_rejects_expired_or_wrong_audience_identity(self):
        with self.assertRaises(rag.HTTPException) as expired:
            rag.authenticated_identity(None, self.token(exp=int(time.time()) - 60))
        self.assertEqual(expired.exception.status_code, 401)
        with self.assertRaises(rag.HTTPException):
            rag.authenticated_identity(None, self.token(aud='other-service'))


class InternalHardeningTest(unittest.TestCase):
    def test_non_ascii_authorization_is_401_not_500(self):
        rag.app.state.rag_token = 'secret'
        with self.assertRaises(rag.HTTPException) as caught:
            rag.auth('Bearer sécret')
        self.assertEqual(caught.exception.status_code, 401)

    def test_rate_limit_forgets_users_idle_for_a_minute(self):
        rag.RATE_EVENTS.clear()
        old = time.monotonic() - 120
        for i in range(1001):
            rag.RATE_EVENTS[f'user:{i}'] = [old]
        identity = rag.AgentIdentity(
            user_id=str(uuid.uuid4()), organization_id=str(uuid.uuid4()),
            role='MEMBER', session_id=str(uuid.uuid4()),
        )
        rag.enforce_rate_limit(identity)
        self.assertEqual(len(rag.RATE_EVENTS), 2)
        rag.RATE_EVENTS.clear()


class OutlineTest(unittest.TestCase):
    def test_docx_headings_keep_their_level(self):
        from docx import Document
        doc = Document()
        doc.add_heading('Funções', level=1)
        doc.add_paragraph('texto corrido')
        doc.add_heading('Funções do 1º grau', level=2)
        buffer = io.BytesIO()
        doc.save(buffer)
        lines = rag.outline(buffer.getvalue(), 'arquivo.docx')
        self.assertEqual(lines, [
            {'text': 'Funções', 'level': 1},
            {'text': 'texto corrido', 'level': None},
            {'text': 'Funções do 1º grau', 'level': 2},
        ])

    def test_pdf_without_text_is_rejected_with_a_clear_message(self):
        from pypdf import PdfWriter
        writer = PdfWriter()
        writer.add_blank_page(width=200, height=200)
        buffer = io.BytesIO()
        writer.write(buffer)
        with self.assertRaises(rag.HTTPException) as caught:
            rag.outline(buffer.getvalue(), 'arquivo.pdf')
        self.assertEqual(caught.exception.status_code, 422)
        self.assertIn('escaneado', caught.exception.detail)

    def test_other_types_are_refused(self):
        with self.assertRaises(rag.HTTPException) as caught:
            rag.outline(b'x', 'arquivo.png')
        self.assertEqual(caught.exception.status_code, 415)


if __name__ == '__main__':
    unittest.main()
