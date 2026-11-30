import {
  COMPACTION_BATCH,
  SUMMARY_MAX_CHARS,
  normalizeSummary,
  planCompaction,
} from './conversation-compaction.js';
import type { ConversationTurn } from './conversation-window.js';

const history = (n: number): ConversationTurn[] =>
  Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `m${i}`,
  }));
const limits = { maxTurns: 4, maxChars: 1_000 };

describe('planCompaction', () => {
  it('não resume enquanto o que saiu da janela é menor que o lote', () => {
    const plan = planCompaction(
      history(4 + COMPACTION_BATCH - 2),
      null,
      limits,
    );
    expect(plan.window).toHaveLength(4);
    expect(plan.toSummarize).toBeNull();
    expect(plan.covers).toBe(0);
  });

  it('resume só as mensagens fora da janela ainda não cobertas', () => {
    const plan = planCompaction(
      history(16),
      { content: 'r', covers: 6 },
      limits,
    );
    expect(plan.window.map((t) => t.content)).toEqual([
      'm12',
      'm13',
      'm14',
      'm15',
    ]);
    expect(plan.toSummarize!.map((t) => t.content)).toEqual([
      'm6',
      'm7',
      'm8',
      'm9',
      'm10',
      'm11',
    ]);
    expect(plan.covers).toBe(12);
  });

  it('mantém o resumo existente sem refazer quando ainda não há lote novo', () => {
    const plan = planCompaction(
      history(16),
      { content: 'r', covers: 10 },
      limits,
    );
    expect(plan.toSummarize).toBeNull();
    expect(plan.covers).toBe(10);
  });

  it('limita o trecho enviado para resumir às mensagens mais recentes', () => {
    const long = Array.from({ length: 30 }, (_, i) => ({
      role: (i % 2 === 0 ? 'user' : 'assistant') as ConversationTurn['role'],
      content: 'x'.repeat(1_000),
    }));
    const plan = planCompaction(long, null, { maxTurns: 2, maxChars: 10_000 });
    expect(plan.covers).toBe(28);
    expect(plan.toSummarize!.length).toBeLessThanOrEqual(12);
    expect(plan.toSummarize![0]!.role).toBe('user');
  });
});

describe('normalizeSummary', () => {
  it('apara, limita o tamanho e recusa resumo vazio', () => {
    expect(normalizeSummary('  ok  ')).toBe('ok');
    expect(normalizeSummary('a. '.repeat(2_000)).length).toBeLessThanOrEqual(
      SUMMARY_MAX_CHARS,
    );
    expect(() => normalizeSummary('   ')).toThrow();
  });
});
