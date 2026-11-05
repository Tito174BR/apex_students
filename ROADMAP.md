# Roadmap

## Fundação atual

- monólito modular;
- `/api/v1`;
- regras iniciais de Exam, Study e Session;
- contratos iniciais para o frontend;
- documentação e gate `npm run check`.
- PostgreSQL, schema relacional, auditoria e RLS;
- adapter inicial do tutor para Apex Qwen;
- ports para worker, RustFS, Brain MCP e ML Python.

## Próxima etapa

1. validar o blueprint com fontes oficiais versionadas;
2. introduzir Identity/Access e Student como módulos internos;
3. implementar repositories e contexto transacional de RLS;
4. persistir sessões, checkpoints e decisões;
5. expandir decisões pedagógicas com testes de regra;
6. substituir o scaffold visual do Vue pelos fluxos reais.

## Depois da validação do Core

- content governance e RAG;
- worker e tarefas assíncronas;
- adapter S3 para RustFS;
- memória e contexto cognitivo;
- IA com contratos, budgets e fallback;
- ML apenas com dados, avaliação e fallback determinístico.
