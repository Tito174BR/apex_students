import type { Pool } from 'pg';
import { MisconceptionRepository } from './misconception.repository.js';

describe('MisconceptionRepository', () => {
  it('persists confirmation with an explicit student boundary', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'misconception-1',
            concept_id: 'concept-1',
            description: 'Confunde numerador e denominador.',
            status: 'CONFIRMED',
            evidence_count: 1,
            confidence: '0.8',
            created_at: '2026-11-20T10:00:00.000Z',
            updated_at: '2026-11-20T10:00:00.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({});
    const release = vi.fn<() => void>();
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release }),
    } as unknown as Pool;

    const result = await new MisconceptionRepository(pool).confirm(
      'student-1',
      {
        conceptId: 'concept-1',
        description: 'Confunde numerador e denominador.',
        confidence: 0.8,
      },
    );

    expect(result).toMatchObject({ status: 'CONFIRMED', evidenceCount: 1 });
    expect(query.mock.calls[2]?.[1]).toEqual([
      'student-1',
      'concept-1',
      'Confunde numerador e denominador.',
    ]);
    expect(query.mock.calls[3]?.[1]).toEqual([
      'student-1',
      'concept-1',
      'Confunde numerador e denominador.',
      0.8,
    ]);
    expect(release).toHaveBeenCalledOnce();
  });
});
