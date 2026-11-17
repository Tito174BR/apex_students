import type { Pool } from 'pg';
import { SessionRepository } from './session.repository.js';

describe('SessionRepository', () => {
  it('uses confirmed misconception evidence instead of the client count', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [{ total: '2' }] })
      .mockResolvedValueOnce({ rows: [{ id: 'session-1' }] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'activity-1',
            concept_id: 'concept-1',
            type: 'REMEDIATE',
            sequence: 1,
            policy: 'KAIRYA_STUDY_V1',
            reason: 'Recurring errors indicate a possible misconception',
            confidence: 0.9,
            payload: {},
            completed_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ id: 'decision-1' }] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});
    const release = vi.fn<() => void>();
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release }),
    } as unknown as Pool;

    const result = await new SessionRepository(pool).generateNextActivity(
      'student-1',
      'session-1',
      {
        mastery: 0.8,
        retention: 0.8,
        prerequisiteMastery: 0.8,
        misconceptionCount: 0,
        reviewDue: false,
      },
      'concept-1',
    );

    expect(result.decision.activity).toBe('REMEDIATE');
    // BEGIN, set_config, evidence, session lock, activity, decision, touch, COMMIT
    expect(query.mock.calls[2]?.[0]).toContain("status = 'CONFIRMED'");
    expect(query.mock.calls[2]?.[1]).toEqual(['student-1', 'concept-1']);
    expect(query.mock.calls[4]?.[1]?.[2]).toBe('REMEDIATE');
    expect(JSON.parse(query.mock.calls[5]?.[1]?.[6])).toEqual([
      expect.objectContaining({ misconceptionCount: 2 }),
    ]);
    expect(release).toHaveBeenCalledOnce();
  });
});
