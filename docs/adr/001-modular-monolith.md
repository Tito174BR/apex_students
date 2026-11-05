# ADR-001 — Monólito modular

Data: 2026-09-27

Status: ACCEPTED

## Contexto

O produto possui um domínio amplo, mas este repositório ainda está no início. Separar cada conceito em package ou serviço agora aumentaria custo operacional sem independência real.

## Decisão

O backend será um monólito modular NestJS. Regras puras ficam em `backend/src/core`; interfaces HTTP e orquestração ficam em `backend/src/modules`.

Serviços separados exigirão motivação operacional, runtime diferente ou consumidores independentes. O frontend permanece um workspace por ter runtime e entrega próprios.
