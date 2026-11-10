# Frontend

Interface Vue 3 + Vite do [app-estudantes](../README.md). Consome o workspace [`backend/`](../backend/README.md) pelo proxy `/api` configurado em `vite.config.ts`.

O cliente inicial está em `src/lib/api.ts`; tipos de requests e responses ficam em `src/types/api.ts`. Componentes novos devem consumir esse cliente em vez de espalhar chamadas `fetch`.

Para rodar os dois projetos juntos via Docker, veja o [README principal](../README.md).

## PWA (instalação em Windows, macOS e Linux)

O build de produção gera `manifest.webmanifest` e `sw.js` via `vite-plugin-pwa` (configuração em `vite.config.ts`). O service worker não roda no `npm run dev`; para testar, use o build:

```sh
npm run build --workspace frontend
npm run preview --workspace frontend   # http://localhost:4173
```

- **Chrome/Edge (Windows, macOS, Linux):** ícone de instalar na barra de endereço ou o botão de download no header.
- **Safari (macOS 14+):** Arquivo › Adicionar ao Dock.
- **iOS/iPadOS:** Compartilhar › Adicionar à Tela de Início.

A API (`/api/*`) nunca é cacheada; offline, só o app shell funciona (ver `docs/adr/003-pwa-offline-sem-cache-de-api.md`). Para regenerar os ícones a partir de `public/favicon.svg`: `npm run icons --workspace frontend`. O e2e de offline roda contra o build: `CI=1 npm run test:e2e --workspace frontend`.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Recommended Browser Setup

- Chromium-based browsers (Chrome, Edge, Brave, etc.):
  - [Vue.js devtools](https://chromewebstore.google.com/detail/vuejs-devtools/nhdogjmejiglipccpnnnanhbledajbpd)
  - [Turn on Custom Object Formatter in Chrome DevTools](http://bit.ly/object-formatters)
- Firefox:
  - [Vue.js devtools](https://addons.mozilla.org/en-US/firefox/addon/vue-js-devtools/)
  - [Turn on Custom Object Formatter in Firefox DevTools](https://fxdx.dev/firefox-devtools-custom-object-formatters/)

## Type Support for `.vue` Imports in TS

TypeScript cannot handle type information for `.vue` imports by default, so we replace the `tsc` CLI with `vue-tsc` for type checking. In editors, we need [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar) to make the TypeScript language service aware of `.vue` types.

## Customize configuration

See [Vite Configuration Reference](https://vite.dev/config/).

## Uso pelo monorepo (recomendado)

```sh
npm install
npm run dev:frontend
```

Execute esses comandos na raiz do repositório. Para trabalhar diretamente neste workspace, use `npm run <script> --workspace @app-estudantes/frontend`.

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Type-Check, Compile and Minify for Production

```sh
npm run build
```

### Run Unit Tests with [Vitest](https://vitest.dev/)

```sh
npm run test:unit
```

### Run End-to-End Tests with [Playwright](https://playwright.dev)

```sh
# Install browsers for the first run
npx playwright install

# When testing on CI, must build the project first
npm run build

# Runs the end-to-end tests
npm run test:e2e
# Runs the tests only on Chromium
npm run test:e2e -- --project=chromium
# Runs the tests of a specific file
npm run test:e2e -- tests/example.spec.ts
# Runs the tests in debug mode
npm run test:e2e -- --debug
```

### Lint with [ESLint](https://eslint.org/)

```sh
npm run lint
```
