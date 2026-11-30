# APEX RAG LAB

Status: operacional local

O APEX RAG LAB transforma uma biblioteca local em um índice pesquisável e em
um pacote verificável para importação posterior. Ele não executa Qwen, não
gera respostas, não inicializa NestJS ou frontend, não conecta ao PostgreSQL e
não acessa AWS.

## Contrato compartilhado

O serviço e o LAB importam `rag_core.py`. O contrato atual é:

- modelo: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`;
- runtime: FastEmbed em CPU;
- vetores: `float32`, normalizados por norma L2;
- chunks: 440 caracteres, sobreposição 80;
- recuperação: cosseno + FTS5, unidos por RRF com `k=60`;
- candidatos por canal: até 80 antes do corte por `top-k`.

O LAB grava modelo, versão do FastEmbed, dimensão e parâmetros dentro do
SQLite e no manifesto. Uma mudança de contrato torna os vetores anteriores
pendentes de reindexação, mas preserva as extrações.

## Instalação no macOS

```bash
cd /Users/marcus/app-estudantes/services/apex-rag

uv venv --python python3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt
```

Ferramentas de PDF recomendadas:

```bash
brew install poppler tesseract ocrmypdf
```

Docling é opcional e só é carregado quando um PDF digital apresenta sinais de
layout complexo:

```bash
uv pip install --python .venv/bin/python docling
```

Sem Docling, o LAB continua funcional e marca o documento complexo como
`REVIEW_REQUIRED`. Sem OCRmyPDF, PDFs sem camada textual também são marcados
para revisão; OCR nunca é aplicado indiscriminadamente.

## Fluxo completo

Defina caminhos fora do repositório para o estado local e para a exportação.
`/caminho/da/biblioteca` é apenas um marcador e precisa ser substituído por uma
pasta existente. Neste Mac, a biblioteca APEX foi localizada em
`$HOME/rag_brain/Projeto_Apex`:

```bash
SOURCE="$HOME/rag_brain/Projeto_Apex"
WORKSPACE="$HOME/apex-rag-lab"
EXPORT="$HOME/apex-knowledge-export"

test -d "$SOURCE" || { echo "Biblioteca não encontrada: $SOURCE"; exit 1; }
```

### 1. Inventário

```bash
.venv/bin/python -m rag_lab scan \
  --source "$SOURCE" \
  --workspace "$WORKSPACE"
```

O scan é recursivo e aceita PDF, Markdown, DOCX, TXT, JSON e imagens. O caminho
relativo preserva a estrutura área → curso → disciplina → assunto → documento.
O SHA-256 evita reprocessamento de arquivos iguais. Alterações no mesmo caminho
incrementam a versão. Imagens com o mesmo nome-base ou que sejam a única imagem
ao lado de um documento são associadas a ele.

Arquivos idênticos recebem estado `DUPLICATE`. Após a extração, SHA textual e
SimHash também registram candidatos `EXACT_TEXT` ou `NEAR_TEXT`. Nomes como
“Todos os Mapas”, “consolidado” e “coletânea” recebem a marca de material
consolidado sem serem descartados.

### 2. Extração

```bash
.venv/bin/python -m rag_lab extract \
  --workspace "$WORKSPACE"
```

Opções:

```text
--retry-errors       tenta novamente falhas e revisões
--no-ocr             não invoca OCRmyPDF
--no-docling         não tenta Docling
--max-file-mb 256    limita memória por arquivo
```

Estratégias:

- Markdown mantém seções por heading;
- TXT e JSON usam leitura direta e JSON validado;
- DOCX preserva headings, parágrafos e tabelas;
- PDF começa com pypdf por página e inclui textos em 0°, 90°, 180° e 270°;
- OCRmyPDF usa `--skip-text`, um processo e arquivo derivado no workspace;
- Docling é usado apenas para layout complexo quando instalado;
- mapas mentais preservam texto rotacionado, registram as páginas afetadas e
  ficam `REVIEW_REQUIRED` quando as relações espaciais exigem conferência.

O original nunca é alterado. Página, capítulo, seção, caminho, hash e extrator
são persistidos. `Ctrl+C` encerra com código 130 e mantém todos os documentos já
concluídos. O documento corrente volta imediatamente para a fila; basta executar
o mesmo comando para retomar sem começar do zero.

`query` e `report` podem ser usados enquanto a indexação está em andamento sem
alterar o job ativo. Operações de escrita (`scan`, `extract`, `index`, `export` e
`evaluate`) usam uma trava por workspace; uma segunda operação é recusada com
uma mensagem clara em vez de disputar ou recuperar o estado da primeira.

Na recuperação híbrida, candidatos semânticos e textuais continuam usando o
mesmo RRF da API. Trechos textualmente idênticos são consolidados antes do
`top-k`, evitando que um capítulo individual e sua cópia em “Todos os Mapas”
ocupem posições repetidas na resposta.

### 3. Indexação

```bash
.venv/bin/python -m rag_lab index \
  --workspace "$WORKSPACE" \
  --workers 1 \
  --batch-size 8
```

Somente documentos `INDEX_PENDING` são processados. Documentos inalterados e
já indexados não têm embeddings recalculados. O processamento é um documento
por vez, em pequenos lotes, e limita FastEmbed a no máximo quatro threads.

Para indexar deliberadamente um item pendente de revisão:

```bash
.venv/bin/python -m rag_lab index \
  --workspace "$WORKSPACE" \
  --include-review
```

### 4. Consulta

```bash
.venv/bin/python -m rag_lab query \
  --workspace "$WORKSPACE" \
  --question "O que é responsabilidade civil do Estado?" \
  --top-k 5
```

Modos disponíveis: `hybrid`, `semantic` e `text`. A saída mostra pergunta,
trecho, arquivo, caminho relativo, página/capítulo, score, similaridade, ID do
documento e ID do chunk. O comando não chama Qwen e não inventa resposta.

Use `--json` quando o resultado for consumido por outra ferramenta.

### 5. Avaliação

Crie um JSON ou JSONL como `rag_lab/examples/questions.example.jsonl` e execute:

```bash
.venv/bin/python -m rag_lab evaluate \
  --workspace "$WORKSPACE" \
  --questions rag_lab/examples/questions.example.jsonl \
  --top-k 5
```

Cada pergunta deve informar pelo menos um destes critérios:

- `expected_path`;
- `expected_document_id`;
- `expected_text`.

O relatório contém `hit@k`, MRR, rank e caminhos devolvidos por pergunta.

### 6. Relatório

```bash
.venv/bin/python -m rag_lab report \
  --workspace "$WORKSPACE" \
  --json
```

Inclui arquivos por estado, falhas, revisões, OCR, páginas, chunks, embeddings,
duplicatas, imagens associadas, materiais consolidados e tamanho do workspace.

### 7. Exportação e verificação

O diretório de saída deve estar vazio.

```bash
.venv/bin/python -m rag_lab export \
  --workspace "$WORKSPACE" \
  --output "$EXPORT" \
  --batch-documents 25

.venv/bin/python -m rag_lab verify \
  --package "$EXPORT"
```

Estrutura:

```text
manifest.json
integrity-report.json
import-batches/
  batch-00001.json
assets.json                 # quando houver imagens
assets/                     # cópias associadas e verificadas por hash
```

Cada lote carrega documentos, versões, hierarquia, páginas, chunks e embeddings
Base64. O manifesto registra SHA-256 e tamanho de cada arquivo. `verify` rejeita
hash divergente, caminho inseguro, ID repetido, chunk vazio e vetor com dimensão
incorreta.

## Importação posterior no APEX RAG

Não execute esta etapa contra AWS durante a preparação local. Quando houver uma
janela autorizada, cada arquivo em `import-batches/` poderá ser enviado ao
serviço:

```bash
curl -X POST "https://HOST/imports/knowledge/batches" \
  -H "Authorization: Bearer $RAG_INTERNAL_TOKEN" \
  -H "X-Apex-Agent-Identity: $SIGNED_AGENT_IDENTITY" \
  -H "Content-Type: application/json" \
  --data-binary @"$EXPORT/import-batches/batch-00001.json"
```

Rollback de um lote:

```bash
curl -X POST "https://HOST/imports/knowledge/batches/BATCH_ID/rollback" \
  -H "Authorization: Bearer $RAG_INTERNAL_TOKEN" \
  -H "X-Apex-Agent-Identity: $SIGNED_AGENT_IDENTITY"
```

O importador exige `OWNER` ou `ADMIN`, deriva a organização somente do JWT
assinado, rejeita campos extras, valida contrato/dimensão, deduplica por tenant,
escreve o lote em transação e mantém versões anteriores. O rollback não remove
um documento ainda referenciado por outro lote ativo e nunca substitui um
arquivo SQLite inteiro.

## Estados

```text
DISCOVERED -> EXTRACT_PENDING -> EXTRACTING -> INDEX_PENDING
                                            -> REVIEW_REQUIRED
INDEX_PENDING -> INDEXING -> INDEXED
qualquer etapa -> FAILED
arquivo removido -> MISSING
SHA-256 repetido -> DUPLICATE
```

`REVIEW_REQUIRED` não entra no índice sem `--include-review`. O relatório é a
fonte para decidir se o material deve ser corrigido, OCRado novamente ou
aprovado manualmente.

## Testes

```bash
.venv/bin/python -m unittest -v \
  test_multitenancy.py \
  test_rag_lab.py \
  test_knowledge_import.py
```

Os testes cobrem Markdown, DOCX, JSON, PDF textual, detecção de PDF sem camada
textual, documento grande, deduplicação, reindexação incremental, retomada,
busca vetorial/textual, página, avaliação, exportação, integridade, importação,
isolamento multi-tenant e rollback. Eles não significam que uma biblioteca real
tenha sido processada.
