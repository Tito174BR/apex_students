# Regras de negócio

Status: PARTIAL

Formato: `BR-<DOMÍNIO>-<NÚMERO>`.

## Exam

- **BR-EXAM-001**: uma disciplina do catálogo global não pertence automaticamente a um exame.
- **BR-EXAM-002**: o escopo deve ser determinado pelo Exam Blueprint vigente.
- **BR-EXAM-003**: histórico não pode ser apresentado como garantia de prova futura.

As regras 001 e 002 possuem fundação executável e testes em `backend/src/core/exam`.

## Study

- **BR-STUDY-001**: pré-requisito crítico abaixo da política bloqueia avanço.
- **BR-STUDY-002**: mastery alta não dispensa revisão quando retention está baixa.
- **BR-STUDY-003**: erros recorrentes aumentam evidência de misconception e exigem remediação.
- **BR-STUDY-004**: sessões seguem transições explícitas de estado.
- **BR-STUDY-005**: projeções de retenção devem ser apresentadas como estimativas pedagógicas e nunca como previsões científicas calibradas.

Essas regras possuem implementação inicial em `backend/src/core/study` e `backend/src/core/session`.

## AI

- **BR-AI-001**: LLM não é autoridade de regra de negócio.
- **BR-AI-002**: saída estruturada de IA futura deverá ser validada antes de entrar no domínio.

Ainda não existe integração com IA neste repositório.

## Quality

- **BR-QUALITY-001**: toda regra nova deve possuir teste.
- **BR-QUALITY-002**: comportamento incorreto relevante corrigido deve gerar teste de regressão.
