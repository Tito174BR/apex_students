# ADR-003 — PWA com app shell offline e API sem cache

Data: 2026-11-10

Status: ACCEPTED

## Contexto

O frontend precisa ser instalável como aplicativo em Windows, macOS e Linux sem manter builds nativos por sistema. Estudantes também usam computadores compartilhados (escola, biblioteca), e a API trabalha com sessão em cookie HttpOnly.

## Decisão

- O frontend é um PWA gerado por `vite-plugin-pwa` (Workbox, modo `generateSW`). O app shell inteiro, incluindo os chunks lazy das rotas, entra em precache.
- Requisições `/api/*` nunca são cacheadas pelo service worker e não caem no fallback de SPA. Dados do estudante só existem com rede e sessão válida.
- Atualizações usam `registerType: 'prompt'`: a versão nova só é ativada quando o estudante confirma, para não interromper uma sessão de estudo.
- A instalação usa o diálogo nativo do Chromium (Chrome/Edge em Windows, macOS e Linux) e instruções guiadas no Safari (macOS e iOS). Firefox desktop não instala PWAs e não exibe a opção.
- `sw.js`, `manifest.webmanifest` e o shell são servidos com `Cache-Control: no-cache`; `/assets/` é imutável.

## Consequências

- Offline, o estudante abre o app e navega pelas telas, mas ações que dependem do servidor falham e o app exibe o aviso de conexão perdida.
- Fila de sincronização offline (ex. registrar tentativas sem rede) exige decisão de produto e regra no Core antes de existir.
- Os ícones são gerados a partir de `frontend/public/favicon.svg` com `yarn workspace @app-estudantes/frontend icons`.
