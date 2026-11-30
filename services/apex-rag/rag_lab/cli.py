from __future__ import annotations

import argparse
import fcntl
import json
import sys
import time
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager, nullcontext
from pathlib import Path

from rag_core import DEFAULT_EMBEDDING_MODEL
from rag_lab.db import connect, recover_interrupted, utc_now
from rag_lab.exporter import export_package, verify_package
from rag_lab.extractors import MAX_DEFAULT_FILE_BYTES, extract_pending
from rag_lab.indexer import index_pending
from rag_lab.reporting import build_report
from rag_lab.scanner import scan
from rag_lab.search import evaluate, query_index

MUTATING_COMMANDS = frozenset({"scan", "extract", "index", "export", "evaluate"})


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(
        prog="python -m rag_lab",
        description="APEX RAG LAB - ingestão, busca e exportação local sem Qwen/AWS",
    )
    commands = root.add_subparsers(dest="command", required=True)

    scan_cmd = commands.add_parser(
        "scan", help="Inventaria recursivamente a biblioteca"
    )
    scan_cmd.add_argument("--source", type=Path, required=True)
    _workspace(scan_cmd)

    extract_cmd = commands.add_parser("extract", help="Extrai e valida o conteúdo")
    _workspace(extract_cmd)
    extract_cmd.add_argument("--retry-errors", action="store_true")
    extract_cmd.add_argument("--no-ocr", action="store_true")
    extract_cmd.add_argument("--no-docling", action="store_true")
    extract_cmd.add_argument(
        "--max-file-mb",
        type=int,
        default=MAX_DEFAULT_FILE_BYTES // (1024 * 1024),
    )

    index_cmd = commands.add_parser("index", help="Gera embeddings e indexa")
    _workspace(index_cmd)
    index_cmd.add_argument("--workers", type=int, default=1)
    index_cmd.add_argument("--batch-size", type=int, default=8)
    index_cmd.add_argument("--model", default=DEFAULT_EMBEDDING_MODEL)
    index_cmd.add_argument("--include-review", action="store_true")

    query_cmd = commands.add_parser("query", help="Pesquisa o índice local")
    _workspace(query_cmd)
    query_cmd.add_argument("--question", required=True)
    query_cmd.add_argument("--top-k", type=int, default=5)
    query_cmd.add_argument(
        "--mode", choices=("hybrid", "semantic", "text"), default="hybrid"
    )
    query_cmd.add_argument("--json", action="store_true")

    report_cmd = commands.add_parser(
        "report", help="Mostra métricas, pendências e falhas"
    )
    _workspace(report_cmd)
    report_cmd.add_argument("--json", action="store_true")

    export_cmd = commands.add_parser(
        "export", help="Gera pacote verificável de conhecimento"
    )
    _workspace(export_cmd)
    export_cmd.add_argument("--output", type=Path, required=True)
    export_cmd.add_argument("--batch-documents", type=int, default=25)

    verify_cmd = commands.add_parser(
        "verify", help="Verifica hashes, vetores e manifesto"
    )
    verify_cmd.add_argument(
        "--package", "--input", dest="package", type=Path, required=True
    )
    verify_cmd.add_argument("--json", action="store_true")

    evaluate_cmd = commands.add_parser("evaluate", help="Calcula hit@k e MRR")
    _workspace(evaluate_cmd)
    evaluate_cmd.add_argument("--questions", type=Path, required=True)
    evaluate_cmd.add_argument("--top-k", type=int, default=5)
    evaluate_cmd.add_argument("--json", action="store_true")
    return root


def _workspace(command: argparse.ArgumentParser) -> None:
    command.add_argument("--workspace", type=Path, required=True)


def _progress(counters: dict[str, object], relative_path: str) -> None:
    done = int(counters.get("completed", 0)) + int(counters.get("errors", 0))
    total = int(counters.get("total", 0))
    print(
        f"[{done}/{total}] {relative_path} | "
        f"ok={counters.get('completed', 0)} erros={counters.get('errors', 0)}",
        flush=True,
    )


@contextmanager
def _mutation_lock(workspace: Path) -> Iterator[None]:
    workspace.mkdir(parents=True, exist_ok=True)
    lock_path = workspace / ".rag-lab.lock"
    with lock_path.open("a+", encoding="utf-8") as lock_file:
        try:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise RuntimeError(
                "Outra operação de escrita do RAG LAB já está em execução neste "
                "workspace. Aguarde sua conclusão ou interrompa o processo ativo."
            ) from exc
        try:
            yield
        finally:
            fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


def _job(
    db, command: str, operation: Callable[[], dict[str, object]]
) -> dict[str, object]:
    job_id = str(uuid.uuid4())
    started = time.perf_counter()
    db.execute(
        "INSERT INTO jobs(id,command,status,counters_json,started_at) VALUES(?,?,'RUNNING','{}',?)",
        (job_id, command, utc_now()),
    )
    db.commit()
    try:
        result = operation()
        result["elapsed_seconds"] = round(time.perf_counter() - started, 3)
        db.execute(
            "UPDATE jobs SET status='SUCCEEDED',counters_json=?,error=NULL,finished_at=? "
            "WHERE id=?",
            (json.dumps(result, ensure_ascii=False, sort_keys=True), utc_now(), job_id),
        )
        db.commit()
        return result
    except Exception as exc:
        db.execute(
            "UPDATE jobs SET status='FAILED',error=?,finished_at=? WHERE id=?",
            (str(exc)[:1000], utc_now(), job_id),
        )
        db.commit()
        raise
    except KeyboardInterrupt:
        db.execute(
            "UPDATE jobs SET status='FAILED',error=?,finished_at=? WHERE id=?",
            ("Interrompido pelo usuário", utc_now(), job_id),
        )
        db.commit()
        recover_interrupted(db)
        raise


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    try:
        if args.command == "verify":
            result = verify_package(args.package)
            _print(result, args.json)
            return 0 if result["valid"] else 2

        if args.command == "scan":
            args.source = args.source.expanduser().resolve()
            if not args.source.is_dir():
                raise ValueError(
                    f"Diretório de origem inexistente: {args.source}. "
                    "Informe a pasta real que contém seus PDFs e Markdown."
                )

        workspace = args.workspace.expanduser().resolve()
        mutating = args.command in MUTATING_COMMANDS
        operation_lock = _mutation_lock(workspace) if mutating else nullcontext()
        with operation_lock, connect(workspace) as db:
            if mutating:
                recovered = recover_interrupted(db)
                if any(recovered.values()):
                    print(f"Retomada: {recovered}", file=sys.stderr)

            if args.command == "scan":
                result = _job(db, "scan", lambda: scan(args.source, db))
            elif args.command == "extract":
                result = _job(
                    db,
                    "extract",
                    lambda: extract_pending(
                        db,
                        workspace,
                        retry_errors=args.retry_errors,
                        allow_ocr=not args.no_ocr,
                        allow_docling=not args.no_docling,
                        max_file_bytes=args.max_file_mb * 1024 * 1024,
                        progress=_progress,
                    ),
                )
            elif args.command == "index":
                result = _job(
                    db,
                    "index",
                    lambda: index_pending(
                        db,
                        workspace,
                        model_name=args.model,
                        workers=args.workers,
                        batch_size=args.batch_size,
                        include_review=args.include_review,
                        progress=_progress,
                    ),
                )
            elif args.command == "query":
                result = query_index(
                    db, workspace, args.question, args.top_k, args.mode
                )
                if args.json:
                    print(json.dumps(result, ensure_ascii=False, indent=2))
                else:
                    _print_query(args.question, result)
                return 0
            elif args.command == "report":
                result = build_report(db, workspace)
                _print(result, args.json)
                return 0
            elif args.command == "export":
                manifest = _job(
                    db,
                    "export",
                    lambda: export_package(db, args.output, args.batch_documents),
                )
                result = {
                    "output": str(args.output.expanduser().resolve()),
                    "package_id": manifest["package_id"],
                    "statistics": manifest["statistics"],
                }
            elif args.command == "evaluate":
                result = _job(
                    db,
                    "evaluate",
                    lambda: evaluate(db, workspace, args.questions, args.top_k),
                )
                _print(result, args.json)
                return 0
            else:
                raise AssertionError("Comando não tratado")
        _print(result, True)
        return 0
    except KeyboardInterrupt:
        print(
            "\nInterrompido. O progresso concluído foi salvo; "
            "execute o mesmo comando para retomar.",
            file=sys.stderr,
        )
        return 130
    except (TypeError, ValueError, RuntimeError, OSError) as exc:
        print(f"erro: {exc}", file=sys.stderr)
        return 2


def _print(value: object, as_json: bool) -> None:
    if as_json or isinstance(value, (dict, list)):
        print(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True))
    else:
        print(value)


def _print_query(question: str, results: list[dict[str, object]]) -> None:
    print(f"Pergunta: {question}")
    if not results:
        print("Nenhum trecho recuperado.")
        return
    for index, result in enumerate(results, 1):
        location = result["chapter"] or (
            f"página {result['page']}" if result["page"] else "sem página"
        )
        print(
            f"\n[{index}] score={result['retrieval_score']} similaridade={result['similarity']}"
        )
        print(f"arquivo: {result['source']}")
        print(f"caminho: {result['relative_path']} | {location}")
        print(f"documento: {result['document_id']} | chunk: {result['chunk_id']}")
        print(str(result["text"]))
