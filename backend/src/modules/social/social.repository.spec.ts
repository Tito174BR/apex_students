import type { Pool } from 'pg';
import { SocialRepository } from './social.repository.js';

describe('SocialRepository', () => {
  it.each([
    ['feed', (repo: SocialRepository) => repo.listFeed()],
    ['group feed', (repo: SocialRepository) => repo.listGroupFeed('segredo')],
  ])('hides posts from private groups in the %s', async (_, list) => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const pool = {
      connect: vi.fn().mockResolvedValue({ query, release: vi.fn() }),
    } as unknown as Pool;

    await list(new SocialRepository(pool));

    const select = query.mock.calls
      .map(([sql]) => String(sql))
      .find((sql) => sql.includes('FROM social.posts'));
    expect(select).toContain("(g.id IS NULL OR g.visibility = 'PUBLIC')");
  });
});
