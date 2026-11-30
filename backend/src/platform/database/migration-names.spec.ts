import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('nomes das migrações', () => {
  const names = readdirSync(
    fileURLToPath(new URL('./migrations/', import.meta.url)),
  )
    .filter((name) => name.endsWith('.sql'))
    .sort();

  // Letra depois do número (039a_) encaixa uma migração entre duas já aplicadas sem renumerar.
  it('seguem o formato NNN_descricao.sql (ou NNNa_)', () => {
    for (const name of names)
      expect(name).toMatch(/^\d{3}[a-z]?_[a-z0-9_]+\.sql$/);
  });

  it('não repetem número', () => {
    const counts = new Map<string, number>();
    for (const name of names) {
      const number = name.slice(0, name.indexOf('_'));
      counts.set(number, (counts.get(number) ?? 0) + 1);
    }
    const repeated = [...counts]
      .filter(([, count]) => count > 1)
      .map(([number]) => number);
    expect(repeated).toEqual([]);
  });
});
