import { searchTerms } from './postgres-knowledge.repository.js';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresKnowledgeRepository } from './postgres-knowledge.repository.js';

describe('PostgresKnowledgeRepository', () => {
  it('persiste a decisão com casts inequívocos para enum e uuid', async () => {
    const statements: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        statements.push(sql);
        return statements.length === 1
          ? {
              rows: [{ source_id: 'source-id', status: 'REVIEW' }],
              rowCount: 1,
            }
          : { rows: [], rowCount: 1 };
      }),
    };
    const database = {
      runAsUser: vi.fn(
        async (
          _userId: string,
          _role: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation(client),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresKnowledgeRepository(database);

    await repository.review({
      id: 'import-id',
      userId: 'reviewer-id',
      role: 'REVIEWER',
      decision: 'APPROVED',
      notes: 'Fonte conferida.',
    });

    expect(statements[1]).toContain('$2::content.source_status');
    expect(statements[1]).toContain('$3::uuid');
    expect(statements[2]).toContain('$2::content.source_status');
  });

  it('recupera somente chunks ligados a fontes aprovadas', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const database = {
      runAsService: vi.fn(
        async (operation: (client: object) => Promise<unknown>) =>
          operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresKnowledgeRepository(database);

    await repository.searchApproved('frações', 4);

    expect(query.mock.calls[0]?.[0]).toContain("s.status = 'APPROVED'");
  });

  it('busca por qualquer palavra, mas exige palavras suficientes do assunto', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const database = {
      runAsService: vi.fn(
        async (operation: (client: object) => Promise<unknown>) =>
          operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    await new PostgresKnowledgeRepository(database).searchApproved(
      'Técnico em Segurança Ergonomia no trabalho',
      4,
    );
    expect(query.mock.calls[0]?.[1]).toEqual([
      'técnico or segurança or ergonomia or trabalho',
      4,
      ['técnico', 'segurança', 'ergonomia', 'trabalho'],
      3, // 60% de 4 palavras: "segurança" sozinha não basta
    ]);
    expect(query.mock.calls[0]?.[0]).toContain('plainto_tsquery');
  });

  it('só stopwords ou texto vazio: não consulta o banco', async () => {
    const query = vi.fn();
    const database = {
      runAsService: vi.fn(
        async (operation: (client: object) => Promise<unknown>) =>
          operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    await expect(
      new PostgresKnowledgeRepository(database).searchApproved('para com', 4),
    ).resolves.toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('searchTerms: tira sintaxe, palavras curtas, stopwords e repetições; define o piso', () => {
    expect(searchTerms('Regra de três -inversa "e" OR 3x3 regra')).toEqual({
      query: 'regra or três or inversa or 3x3',
      words: ['regra', 'três', 'inversa', '3x3'],
      min: 3,
    });
    expect(searchTerms('Ergonomia no trabalho').min).toBe(2); // 2 palavras: as duas
    expect(searchTerms('Docker').min).toBe(1);
    expect(searchTerms('a de')).toEqual({ query: '', words: [], min: 0 });
    expect(
      searchTerms('um dois três quatro cinco seis sete oito nove dez').words,
    ).toHaveLength(8);
  });
});
