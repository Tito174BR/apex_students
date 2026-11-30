<p align="center"><img src="docs/img/logo.png" alt="Apex Student" width="420"></p>

# Apex Student

**Estudo guiado pelas técnicas que a ciência mostra que funcionam, com uma IA que explica e uma regra que decide.**

![Trilha](https://img.shields.io/badge/Trilha-Acesso%20%C3%A0%20educa%C3%A7%C3%A3o-2563eb) ![Status](https://img.shields.io/badge/status-beta%20fechado-22d3ee) ![Stack](https://img.shields.io/badge/NestJS%20%C2%B7%20Vue%203%20%C2%B7%20PostgreSQL-0f766e)

**Trilha: Acesso à educação.** A função principal do produto é ajudar estudantes a aprender: diagnóstico, aula guiada, correção e revisão. Também traz acessibilidade (Libras, alto contraste, teclado). Não é ferramenta para colar em prova nem para burlar avaliação.

## Links rápidos

| | |
|---|---|
| ▶ **Vídeo do pitch (≤ 3 min, sem login)** | https://www.youtube.com/watch?v=AKVnuvWun2k |
| 🌐 **Demo no ar** | https://hackathon.sistemasapex.com.br/ |
| 🎓 **Avaliação de uma mestra em Educação Especial** | https://youtu.be/Acl8QUTnfEQ |
| 💻 **Repositório** | https://github.com/Tito174BR/apex_students |

## O problema e o público

Milhões de brasileiros estudam sozinhos para o ENEM, concursos e cursos técnicos, sem orientação e sem saber o que já aprenderam. Quem tem menos acesso a reforço é quem mais sofre. As técnicas mais usadas por quem estuda sozinho (reler, grifar, resumir) estão entre as de **baixa utilidade** numa revisão de dez técnicas de estudo (Dunlosky et al., 2013).

**Público:** estudantes do ensino médio, vestibulandos, concurseiros e alunos de cursos técnicos e de graduação, incluindo estudantes com deficiência.

## A solução

O estudante escolhe um objetivo e recebe uma trilha. Cada assunto segue um método com base em evidência:

1. **Diagnóstico sem nota**, com a opção "não sei". Tentar antes de estudar melhora o que vem depois (Kornell & Kao, 2009).
2. **Aula que começa pelo erro**, com exemplo resolvido para iniciantes e menos apoio para quem já domina (Sweller; Kalyuga et al., 2003).
3. **Recuperação ativa**: o estudante escreve de memória antes de ver a resposta (Roediger & Karpicke, 2006).
4. **Correção com o porquê** de cada resposta (Hattie & Timperley, 2007).
5. **Caderno de erros e revisão espaçada** em 1, 3, 7 e 21 dias (Cepeda et al., 2006). O chute **não conta como domínio**.

**A IA explica, a regra decide.** O tutor responde mostrando as fontes. Quem calcula o domínio, a revisão e o progresso são regras fixas e testadas no servidor, nunca a IA.

| Tutor que mostra as fontes | Correção de cada resposta |
|---|---|
| ![Tutor respondendo com as fontes do INEP](docs/img/tutor-fontes.png) | ![Correção do diagnóstico](docs/img/correcao.png) |
| **Diagnóstico: começa pelo que errou** | **Trilha por assunto** |
| ![Resultado do diagnóstico](docs/img/diagnostico.png) | ![Trilha](docs/img/trilha.png) |
| **Acessibilidade: VLibras** | **APEX Agent: conhecimento e memória** |
| ![VLibras traduzindo para Libras](docs/img/vlibras.png) | ![APEX Agent](docs/img/agent.png) |

## Funcionalidades

| Status | Funcionalidade |
|---|---|
| ✅ Pronto | Cadastro e login (Google opcional), objetivos e trilha por assunto |
| ✅ Pronto | Diagnóstico, sessão guiada, correção, caderno de erros e revisão espaçada |
| ✅ Pronto | Tutor de IA com fontes e histórico de conversas |
| ✅ Pronto | Flashcards, modo Praticar (quiz, jogo da memória e cartões) e progresso |
| ✅ Pronto | APEX Agent: documentos e memórias por organização |
| ✅ Pronto | Acessibilidade: VLibras, alto contraste, tema claro e escuro, teclado, leitor de tela |
| 🟡 Parcial | Questões geradas por IA a partir do material, com botão para reportar. O banco revisado por humanos está em construção |
| ⏳ Depois | Quiz por assunto com gabarito comentado e desafio entre amigos (aparecem como "em breve" no app) |

## Arquitetura

```mermaid
flowchart LR
  U[Estudante no navegador] --> W[Frontend Vue 3]
  W -->|/api/v1| A[API NestJS]
  A --> C[Core: regras puras e testadas]
  A --> DB[(PostgreSQL 17 + Row-Level Security)]
  A --> S3[(Object storage S3)]
  A --> IA[Roteador de IA multi-provedor]
  A --> RAG[apex-rag: busca nas fontes aprovadas]
  WK[Worker: fila durável no Postgres] --> DB
  RAG --> DB
```

- **Monólito modular:** controller → caso de uso → contrato do Core → adapter. As regras ficam no Core, sem depender de framework.
- **O servidor é a autoridade** sobre identidade, progresso, cotas e permissões. O navegador nunca decide isso.
- **Só conteúdo aprovado por humanos** entra na busca do tutor (DISCOVERED → FETCHED → REVIEW → APPROVED).

## Stack e decisões técnicas

| Tecnologia | Por que escolhemos |
|---|---|
| NestJS + TypeScript | Módulos e injeção de dependência deixam as camadas separadas e testáveis |
| Vue 3 + Vite + Pinia | Interface rápida e componentes simples de manter |
| PostgreSQL 17 + RLS | Os dados de cada usuário ficam isolados no próprio banco, não só no código |
| SQL bruto parametrizado (Sequelize só para pool e transação) | Consultas explícitas e auditáveis, sem mágica de ORM |
| FastAPI (apex-rag) | Embeddings e recuperação de trechos isolados do resto da API |
| Docker Compose | Ambiente idêntico em qualquer máquina, com um comando |

As decisões permanentes estão registradas em [`docs/adr/`](docs/adr).

## Uso de IA

- **No produto:** tutor que explica e cita as fontes, geração de questões de diagnóstico a partir do material e resumos. Há cotas controladas no servidor e troca de provedor em caso de falha. **A IA não decide progresso, não aprova conteúdo e não define o que cai na prova.**
- **No desenvolvimento:** assistentes de código para revisão, testes, documentação e edição do vídeo. Toda mudança passa por testes e revisão humana.

## Como rodar localmente

Pré-requisitos: Docker e Docker Compose.

```bash
cp .env.example .env
docker compose up -d
```

- App: http://localhost:5173
- Saúde da API: http://localhost:3000/api/v1/health

Crie uma conta pelo próprio app (`/comecar`). [Usuário de teste: criar uma conta de demonstração sem dados reais e documentar aqui, ou usar o script de seed.]

Testes: `npm run test:unit` · `npm run test:e2e`

## Dados e conformidade

A demo usa **apenas contas e dados de teste**. Não há dados pessoais reais de terceiros (item 6.9). As pessoas que aparecem nos vídeos autorizaram o uso da imagem.

## Estrutura do repositório

```
backend/            API NestJS + worker
  src/core/         regras de negócio puras e testadas
  src/modules/      controllers e casos de uso
  src/infrastructure/ PostgreSQL, S3, IA, e-mail
frontend/           app do estudante (Vue 3)
services/apex-rag/  serviço de RAG (FastAPI)
docs/               arquitetura, ADRs, pedagogia, API
deploy/             esteira de produção
```

## Origem do código

[Se nenhum código aberto público foi copiado, apagar esta seção. Se foi, citar o link do projeto e o commit em que entrou (item 6.2).]

## Roadmap

- Banco de questões revisado por professores, com gabarito comentado.
- Revisão adaptativa à data da prova.
- Estudo em grupo e desafio entre amigos.
- Parcerias com escolas e cursinhos populares da região Norte.

## Equipe

| Nome | Cidade | Código | LinkedIn |
|---|---|---|---|
| Cristian Roan | Belém - PA | [@cristianoliveira30](https://github.com/cristianoliveira30) · [portfólio](https://cristianoliveira30.github.io/) | [LinkedIn](https://www.linkedin.com/in/cristian-oliveira-317b0b20b/) |
| Paulo Sousa | Belém - PA | [GitLab @paulo-sousa06](https://gitlab.com/paulo-sousa06) | [LinkedIn](https://www.linkedin.com/in/paulo-sousa-2730853b2/) |
| Marcus Vinicius | SP - Capital | [GitLab @Tito174BR](https://gitlab.com/Tito174BR) | [LinkedIn](https://www.linkedin.com/in/marcus-vinicius-fonseca-alhadef/) |

## Licença

[Escolher e adicionar um arquivo LICENSE. Exemplo: MIT. Nenhuma licença pode impedir os jurados de ler, executar e testar o código (item 6.6).]
