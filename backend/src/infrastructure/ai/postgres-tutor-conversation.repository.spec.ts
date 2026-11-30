import { describe, expect, it, vi } from 'vitest';
import type { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';
import { PostgresTutorConversationRepository } from './postgres-tutor-conversation.repository.js';

describe('PostgresTutorConversationRepository', () => {
  it('stores an absent conversation context as SQL NULL', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          title: 'Genética',
          context: null,
          archived_at: null,
          created_at: '2026-10-29T23:11:58.000Z',
          updated_at: '2026-10-29T23:11:58.000Z',
        },
      ],
    });
    const database = {
      runAsTenant: vi.fn(
        async (
          _userId: string,
          _role: string,
          _organizationId: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresTutorConversationRepository(database);

    await repository.create(
      '00000000-0000-4000-8000-000000000010',
      'STUDENT',
      '00000000-0000-4000-8000-000000000030',
      { title: 'Me dê 3 questões de genética com gabarito' },
    );

    expect(query.mock.calls[0]?.[1]?.[3]).toBeNull();
  });

  it('loads messages by their database sequence, not UUID or equal timestamps', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rowCount: 1, rows: [{}] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: '00000000-0000-4000-8000-000000000001',
            role: 'USER',
            content: 'Pergunta',
            created_at: '2026-10-18T12:00:00.000Z',
          },
          {
            id: '00000000-0000-4000-8000-000000000002',
            role: 'ASSISTANT',
            content: 'Resposta',
            created_at: '2026-10-18T12:00:00.000Z',
          },
        ],
      });
    const database = {
      runAsTenant: vi.fn(
        async (
          _userId: string,
          _role: string,
          _organizationId: string,
          operation: (client: object) => Promise<unknown>,
        ) => operation({ query }),
      ),
    } as unknown as RlsDatabaseContext;
    const repository = new PostgresTutorConversationRepository(database);

    const history = await repository.history(
      '00000000-0000-4000-8000-000000000010',
      'STUDENT',
      '00000000-0000-4000-8000-000000000030',
      '00000000-0000-4000-8000-000000000020',
    );

    expect(query.mock.calls[1]?.[0]).toContain('ORDER BY message_order');
    expect(history?.map(({ role, content }) => ({ role, content }))).toEqual([
      { role: 'user', content: 'Pergunta' },
      { role: 'assistant', content: 'Resposta' },
    ]);
  });
});
