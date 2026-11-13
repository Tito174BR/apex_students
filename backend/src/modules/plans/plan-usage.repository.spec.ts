import { describe, expect, it, vi } from 'vitest';
import {
  PlanQuotaExceededError,
  PlanUsageRepository,
} from './plan-usage.repository.js';

describe('PlanUsageRepository', () => {
  it('reserves quota using the current plan and active reservations', async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ daily_questions: 10, monthly_ai_tokens: 30_000 }],
        })
        .mockResolvedValueOnce({ rows: [{ id: 'reservation-1' }] })
        .mockResolvedValueOnce({
          rows: [
            {
              plan_code: 'FREE',
              daily_questions: 10,
              monthly_ai_tokens: 30_000,
              questions_today: '1',
              tokens_this_month: '512',
            },
          ],
        })
        .mockResolvedValueOnce(undefined),
      release: vi.fn(),
    };
    const repository = new PlanUsageRepository({
      connect: vi.fn().mockResolvedValue(client),
    } as never);

    await expect(
      repository.reserveTutorQuota('student-1', 'request-1', 500),
    ).resolves.toBe('reservation-1');
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('FOR UPDATE OF u'),
      ['student-1'],
    );
  });

  it('rolls back when the new reservation would exceed the plan', async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [{ daily_questions: 1, monthly_ai_tokens: 100 }],
        })
        .mockResolvedValueOnce({ rows: [{ id: 'reservation-1' }] })
        .mockResolvedValueOnce({
          rows: [
            {
              plan_code: 'FREE',
              daily_questions: 1,
              monthly_ai_tokens: 100,
              questions_today: '2',
              tokens_this_month: '120',
            },
          ],
        })
        .mockResolvedValueOnce(undefined),
      release: vi.fn(),
    };
    const repository = new PlanUsageRepository({
      connect: vi.fn().mockResolvedValue(client),
    } as never);

    await expect(
      repository.reserveTutorQuota('student-1', 'request-1', 50),
    ).rejects.toBeInstanceOf(PlanQuotaExceededError);
    expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
  });
});
