import type { Pool, PoolClient } from 'pg';

export type ProfileVisibility = 'PUBLIC' | 'PRIVATE';

export interface SocialProfile {
  username: string;
  name: string;
  bio: string;
  visibility: ProfileVisibility;
}

export interface SocialProfileInput {
  username: string;
  bio: string;
  visibility: ProfileVisibility;
}

export interface SocialPost {
  id: string;
  username: string;
  name: string;
  body: string;
  createdAt: string;
  groupSlug: string | null;
}

export interface SocialGroup {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  memberCount: number;
}

export interface SocialGroupInput {
  slug: string;
  name: string;
  description: string;
  visibility: 'PUBLIC' | 'PRIVATE';
}

export interface SocialReport {
  id: string;
  postId: string;
  reporterId: string;
  reason: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
  createdAt: string;
}

export class SocialRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async findByUsername(username: string): Promise<SocialProfile | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<ProfileRow>(
        `SELECT p.username, p.bio, p.visibility, u.email,
                COALESCE(sp.display_name, split_part(u.email, '@', 1)) AS name
         FROM social.profiles p
         JOIN identity.users u ON u.id = p.user_id
         LEFT JOIN identity.student_profiles sp ON sp.user_id = p.user_id
         WHERE p.username = $1 AND u.deleted_at IS NULL`,
        [username.toLowerCase()],
      );
      const row = result.rows[0];
      if (!row || row.visibility !== 'PUBLIC') return null;
      return toProfile(row);
    });
  }

  async findMine(userId: string): Promise<SocialProfile | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<ProfileRow>(
        `SELECT p.username, p.bio, p.visibility, u.email,
                COALESCE(sp.display_name, split_part(u.email, '@', 1)) AS name
         FROM social.profiles p
         JOIN identity.users u ON u.id = p.user_id
         LEFT JOIN identity.student_profiles sp ON sp.user_id = p.user_id
         WHERE p.user_id = $1 AND u.deleted_at IS NULL`,
        [userId],
      );
      return result.rows[0] ? toProfile(result.rows[0]) : null;
    });
  }

  async save(
    userId: string,
    input: SocialProfileInput,
  ): Promise<SocialProfile> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<ProfileRow>(
        `INSERT INTO social.profiles (user_id, username, bio, visibility)
         VALUES ($1, $2, $3, $4::social.profile_visibility)
         ON CONFLICT (user_id) DO UPDATE SET
           username = EXCLUDED.username,
           bio = EXCLUDED.bio,
           visibility = EXCLUDED.visibility,
           updated_at = now()
         RETURNING username, bio, visibility,
           (SELECT email FROM identity.users WHERE id = social.profiles.user_id) AS email,
           (SELECT COALESCE(display_name, split_part(email, '@', 1))
            FROM identity.student_profiles sp
            JOIN identity.users u ON u.id = sp.user_id
            WHERE sp.user_id = social.profiles.user_id) AS name`,
        [userId, input.username.toLowerCase(), input.bio, input.visibility],
      );
      const row = result.rows[0];
      if (!row) throw new Error('social profile was not saved');
      return toProfile(row);
    });
  }

  async listFeed(limit = 30): Promise<SocialPost[]> {
    return this.listPosts(undefined, undefined, limit);
  }

  async listProfileFeed(username: string, limit = 30): Promise<SocialPost[]> {
    return this.listPosts(username.toLowerCase(), undefined, limit);
  }

  async listGroups(limit = 30): Promise<SocialGroup[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<GroupRow>(
        `SELECT g.id, g.slug, g.name, g.description, g.visibility,
                COUNT(m.user_id)::integer AS member_count
         FROM social.groups g
         LEFT JOIN social.group_members m ON m.group_id = g.id
         WHERE g.visibility = 'PUBLIC'
         GROUP BY g.id
         ORDER BY g.created_at DESC
         LIMIT $1`,
        [Math.min(Math.max(limit, 1), 50)],
      );
      return result.rows.map(toGroup);
    });
  }

  async createGroup(
    userId: string,
    input: SocialGroupInput,
  ): Promise<SocialGroup> {
    return this.withServiceContext(async (client) => {
      const group = await client.query<{ id: string }>(
        `INSERT INTO social.groups
          (slug, name, description, owner_id, visibility)
         VALUES ($1, $2, $3, $4, $5::social.group_visibility)
         RETURNING id`,
        [input.slug, input.name, input.description, userId, input.visibility],
      );
      const groupId = group.rows[0]?.id;
      if (!groupId) throw new Error('social group was not created');
      await client.query(
        `INSERT INTO social.group_members (group_id, user_id, role)
         VALUES ($1, $2, 'OWNER')`,
        [groupId, userId],
      );
      const result = await client.query<GroupRow>(
        `SELECT id, slug, name, description, visibility, 1::integer AS member_count
         FROM social.groups WHERE id = $1`,
        [groupId],
      );
      return toGroup(result.rows[0]);
    });
  }

  async joinGroup(userId: string, slug: string): Promise<boolean> {
    return this.withServiceContext(async (client) => {
      const result = await client.query(
        `INSERT INTO social.group_members (group_id, user_id)
         SELECT id, $1 FROM social.groups
         WHERE slug = $2 AND visibility = 'PUBLIC'
         ON CONFLICT (group_id, user_id) DO NOTHING`,
        [userId, slug.toLowerCase()],
      );
      return result.rowCount === 1;
    });
  }

  async listGroupFeed(slug: string, limit = 30): Promise<SocialPost[]> {
    return this.listPosts(undefined, slug.toLowerCase(), limit);
  }

  private async listPosts(
    username: string | undefined,
    groupSlug: string | undefined,
    limit: number,
  ): Promise<SocialPost[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<PostRow>(
        `SELECT post.id, post.body, post.created_at, p.username, g.slug AS group_slug,
                COALESCE(sp.display_name, split_part(u.email, '@', 1)) AS name
         FROM social.posts post
         JOIN identity.users u ON u.id = post.user_id AND u.deleted_at IS NULL
         JOIN social.profiles p ON p.user_id = post.user_id AND p.visibility = 'PUBLIC'
         LEFT JOIN identity.student_profiles sp ON sp.user_id = post.user_id
         LEFT JOIN social.groups g ON g.id = post.group_id
         WHERE post.status = 'PUBLISHED'
           AND (g.id IS NULL OR g.visibility = 'PUBLIC')
           AND ($2::text IS NULL OR p.username = $2)
           AND ($3::text IS NULL OR g.slug = $3)
         ORDER BY post.created_at DESC
         LIMIT $1`,
        [Math.min(Math.max(limit, 1), 50), username ?? null, groupSlug ?? null],
      );
      return result.rows.map(toPost);
    });
  }

  async createPost(
    userId: string,
    body: string,
    groupSlug?: string,
  ): Promise<SocialPost> {
    return this.withServiceContext(async (client) => {
      let groupId: string | null = null;
      if (groupSlug) {
        const group = await client.query<{ id: string }>(
          `SELECT g.id FROM social.groups g
           JOIN social.group_members m ON m.group_id = g.id AND m.user_id = $1
           WHERE g.slug = $2`,
          [userId, groupSlug.toLowerCase()],
        );
        groupId = group.rows[0]?.id || null;
        if (!groupId) throw new Error('group membership is required');
      }
      const result = await client.query<PostRow>(
        `INSERT INTO social.posts (user_id, body, group_id)
         VALUES ($1, $2, $3)
         RETURNING id, body, created_at,
           (SELECT username FROM social.profiles WHERE user_id = $1) AS username,
           (SELECT slug FROM social.groups WHERE id = $3) AS group_slug,
           (SELECT COALESCE(sp.display_name, split_part(u.email, '@', 1))
            FROM identity.users u
            LEFT JOIN identity.student_profiles sp ON sp.user_id = u.id
            WHERE u.id = $1) AS name`,
        [userId, body, groupId],
      );
      const row = result.rows[0];
      if (!row) throw new Error('social post was not created');
      return toPost(row);
    });
  }

  async deletePost(userId: string, postId: string): Promise<boolean> {
    return this.withServiceContext(async (client) => {
      const result = await client.query(
        `UPDATE social.posts
         SET status = 'DELETED'
         WHERE id = $1 AND user_id = $2 AND status <> 'DELETED'`,
        [postId, userId],
      );
      return result.rowCount === 1;
    });
  }

  async reportPost(
    reporterId: string,
    postId: string,
    reason: string,
  ): Promise<void> {
    await this.withServiceContext(async (client) => {
      await client.query(
        `INSERT INTO social.post_reports (post_id, reporter_id, reason)
         VALUES ($1, $2, $3)
         ON CONFLICT (post_id, reporter_id) DO NOTHING`,
        [postId, reporterId, reason],
      );
    });
  }

  async listReports(): Promise<SocialReport[]> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<ReportRow>(
        `SELECT id, post_id, reporter_id, reason, status, created_at
         FROM social.post_reports
         WHERE status = 'OPEN'
         ORDER BY created_at ASC
         LIMIT 100`,
      );
      return result.rows.map(toReport);
    });
  }

  async reviewReport(
    reportId: string,
    status: 'REVIEWED' | 'DISMISSED',
    postStatus?: 'PUBLISHED' | 'HIDDEN',
  ): Promise<boolean> {
    return this.withServiceContext(async (client) => {
      const report = await client.query<{ post_id: string }>(
        `UPDATE social.post_reports
         SET status = $2
         WHERE id = $1 AND status = 'OPEN'
         RETURNING post_id`,
        [reportId, status],
      );
      const postId = report.rows[0]?.post_id;
      if (!postId) return false;
      if (postStatus) {
        await client.query(
          `UPDATE social.posts SET status = $2
           WHERE id = $1`,
          [postId, postStatus],
        );
      }
      return true;
    });
  }

  private async withServiceContext<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    if (!this.pool) throw new Error('database is not configured');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        "SELECT set_config('app.current_role', 'SERVICE', true)",
      );
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}

interface ProfileRow {
  username: string;
  bio: string;
  visibility: ProfileVisibility;
  email: string;
  name: string;
}

interface PostRow {
  id: string;
  username: string;
  name: string;
  body: string;
  created_at: string;
  group_slug: string | null;
}

interface GroupRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  visibility: 'PUBLIC' | 'PRIVATE';
  member_count: number | string;
}

interface ReportRow {
  id: string;
  post_id: string;
  reporter_id: string;
  reason: string;
  status: SocialReport['status'];
  created_at: string;
}

function toProfile(row: ProfileRow): SocialProfile {
  return {
    username: row.username,
    name: row.name || row.email.split('@')[0] || row.email,
    bio: row.bio,
    visibility: row.visibility,
  };
}

function toGroup(row: GroupRow): SocialGroup {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    visibility: row.visibility,
    memberCount: Number(row.member_count),
  };
}

function toReport(row: ReportRow): SocialReport {
  return {
    id: row.id,
    postId: row.post_id,
    reporterId: row.reporter_id,
    reason: row.reason,
    status: row.status,
    createdAt: row.created_at,
  };
}

function toPost(row: PostRow): SocialPost {
  return {
    id: row.id,
    username: row.username,
    name: row.name || row.username,
    body: row.body,
    createdAt: row.created_at,
    groupSlug: row.group_slug,
  };
}
