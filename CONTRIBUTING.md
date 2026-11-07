# Contribuindo

## Pré-requisitos

- Node.js `^22.18.0` ou `>=24.12.0`;
- npm compatível com a versão do Node;
- Docker e Docker Compose, se optar por containers.

## Preparação

```bash
npm install
cp .env.example .env
docker compose up -d database
npm run db:migrate --workspace @app-estudantes/backend
```

Não execute instalações separadas dentro de `backend/` ou `frontend/`: o monorepo mantém um único `package-lock.json`.

## Antes de enviar uma mudança

```bash
npm run check
```

Esse comando verifica formatação, lint, testes unitários e build. Testes e2e ficam separados porque podem exigir navegador ou serviços ativos:

```bash
npm run test:e2e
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
