# Contexto do repositório

Este é um monorepo Yarn 1 (classic) com dois workspaces: `@app-estudantes/backend` (NestJS) e `@app-estudantes/frontend` (Vue + Vite).

## Regras de trabalho

- Execute instalação e comandos agregados na raiz.
- Use Yarn 1; preserve o lockfile único `yarn.lock` na raiz e não gere `package-lock.json`.
- Não versione `node_modules`, `dist`, `coverage` ou caches de build.
- Mantenha a API sob o prefixo `/api/v1` e o frontend usando URLs relativas `/api/*`.
- O prefixo público atual é `/api/v1`.
- Mantenha regras determinísticas em `backend/src/core`; controllers devem ser finos.
- Não coloque regra de negócio em componentes Vue, prompts, middleware genérico ou SQL isolado.
- IA pode explicar ou sugerir, mas não define escopo oficial, autorização ou política do produto.
- Toda nova regra de negócio precisa de teste; correções relevantes precisam de regressão.
- Coloque comandos compartilhados na raiz e comandos específicos no workspace responsável.
- Antes de concluir alterações de código ou configuração, rode `yarn run check`; rode e2e quando a mudança tocar o fluxo integrado.

Consulte `docs/ARCHITECTURE.md`, `DOMAIN.md`, `BUSINESS_RULES.md` e `docs/CURRENT_STATE.md` antes de alterar limites do produto.
