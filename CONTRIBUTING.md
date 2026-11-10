# Contribuindo

## Pré-requisitos

- Node.js `^22.18.0` ou `>=24.12.0`;
- Yarn 1.22 (`npm i -g yarn` ou `corepack enable`);
- Docker e Docker Compose, se optar por containers.

## Preparação

```bash
yarn install
cp .env.example .env
docker compose up -d database
yarn workspace @app-estudantes/backend db:migrate
```

Não execute instalações separadas dentro de `backend/` ou `frontend/`: o monorepo mantém um único `yarn.lock`.

## Antes de enviar uma mudança

```bash
yarn run check
```

Esse comando verifica formatação, lint, testes unitários e build. Testes e2e ficam separados porque podem exigir navegador ou serviços ativos:

```bash
yarn test:e2e
```

## Onde alterar

- API, contratos HTTP e lógica de servidor: `backend/`;
- telas, estado e navegação: `frontend/`;
- decisões técnicas e operação do conjunto: `docs/` e arquivos da raiz.

Mantenha commits focados e atualize a documentação quando comandos, portas, variáveis ou limites entre os workspaces mudarem.

## Fluxo recomendado para uma feature transversal

Quando uma feature atravessar Core, API, frontend e uma integração externa:

1. modele primeiro a decisão determinística no Core e escreva o teste da regra;
2. exponha somente o contrato necessário em um controller fino;
3. adicione tipos, cliente HTTP, rota e tela no frontend;
4. cubra a jornada principal com e2e;
5. isole extensões e adapters externos em sua própria pasta e declare seus limites;
6. atualize `ROADMAP.md` e `docs/CURRENT_STATE.md` antes de concluir.

Esse fluxo foi validado pela entrega do Radar do Futuro. Ele pode ser
reutilizado para outras features; nomes, contratos e decisões específicas do
Apex Lens não são padrão de produto por si só.
