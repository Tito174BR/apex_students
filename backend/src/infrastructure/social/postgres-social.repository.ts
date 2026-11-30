import type { AccountRole } from '../../core/ports/auth-repository.js';
import type {
  CommentRow,
  CommunityRow,
  ConversationRow,
  GroupRow,
  NotificationRow,
  NotificationType,
  PostRow,
  ProfileRow,
  ProfileSeed,
  ProfileUpdate,
  SocialRepository,
  SocialStore,
} from '../../core/ports/social-repository.js';
import type { FollowStatus } from '../../core/social/relationships.js';
import type { GroupRole } from '../../core/social/groups.js';
import {
  SAFETY_WINDOW_DAYS,
  suspicionLevel,
  type SafetyEvent,
  type SafetyEventKind,
  type SafetyFlag,
  type SuspicionLevel,
} from '../../core/social/message-safety.js';
import type {
  RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

type Row = Record<string, unknown>;

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);
const isoOrNull = (value: unknown): string | null =>
  value == null ? null : iso(value);
const int = (value: unknown): number => Number(value ?? 0);

/** Colunas de perfil + relação do leitor ($1 = leitor). */
const PROFILE_SELECT = `
  SELECT p.*,
    (SELECT f.status FROM social.follows f WHERE f.follower_id = $1 AND f.followee_id = p.user_id) AS my_follow,
    EXISTS (SELECT 1 FROM social.follows f WHERE f.follower_id = p.user_id AND f.followee_id = $1 AND f.status = 'ACCEPTED') AS follows_me,
    (SELECT count(*) FROM social.follows f WHERE f.followee_id = p.user_id AND f.status = 'ACCEPTED') AS followers_count,
    (SELECT count(*) FROM social.follows f WHERE f.follower_id = p.user_id AND f.status = 'ACCEPTED') AS following_count,
    EXISTS (SELECT 1 FROM identity.beta_enrollments b WHERE b.user_id = p.user_id) AS is_beta,
    (SELECT u.founder FROM identity.users u WHERE u.id = p.user_id) AS is_founder
  FROM social.profiles p`;

function mapProfile(r: Row): ProfileRow {
  return {
    userId: String(r.user_id),
    name: String(r.name),
    username: String(r.username),
    discriminator: String(r.discriminator),
    headline: String(r.headline ?? ''),
    bio: String(r.bio ?? ''),
    links: (r.links as ProfileRow['links']) ?? [],
    visibility: r.visibility as ProfileRow['visibility'],
    coverPreset: r.cover_preset as ProfileRow['coverPreset'],
    avatarUrl: (r.avatar_url as string | null) ?? null,
    coverUrl: (r.cover_url as string | null) ?? null,
    goals: (r.goals as ProfileRow['goals']) ?? [],
    rankPoints: int(r.rank_points),
    lastSeenAt: isoOrNull(r.last_seen_at),
    myFollow: (r.my_follow as FollowStatus | null) ?? null,
    followsMe: Boolean(r.follows_me),
    followersCount: int(r.followers_count),
    followingCount: int(r.following_count),
    isBeta: Boolean(r.is_beta),
    isFounder: Boolean(r.is_founder),
    riskLevel: 'NONE',
  };
}

/** Colunas de publicação + estado do leitor ($1 = leitor). */
const POST_SELECT = `
  SELECT po.*,
    (SELECT count(*) FROM social.post_useful u WHERE u.post_id = po.id) AS useful_count,
    (SELECT count(*) FROM social.comments c WHERE c.post_id = po.id) AS comment_count,
    EXISTS (SELECT 1 FROM social.post_useful u WHERE u.post_id = po.id AND u.user_id = $1) AS useful,
    EXISTS (SELECT 1 FROM social.saved_posts s WHERE s.post_id = po.id AND s.user_id = $1) AS saved,
    EXISTS (SELECT 1 FROM social.follows f WHERE f.follower_id = $1 AND f.followee_id = po.author_id AND f.status = 'ACCEPTED') AS follows_author,
    (po.group_id IS NOT NULL AND social.is_group_member(po.group_id)) AS is_group_member,
    (SELECT pr.visibility FROM social.profiles pr WHERE pr.user_id = po.author_id) AS author_visibility
  FROM social.posts po`;

function mapPost(r: Row): PostRow {
  return {
    id: String(r.id),
    authorId: String(r.author_id),
    kind: r.kind as PostRow['kind'],
    body: String(r.body),
    topicId: (r.topic_id as string | null) ?? null,
    topicLabel: (r.topic_label as string | null) ?? null,
    tags: (r.tags as string[]) ?? [],
    visibility: r.visibility as PostRow['visibility'],
    communityId: (r.community_id as string | null) ?? null,
    groupId: (r.group_id as string | null) ?? null,
    acceptedCommentId: (r.accepted_comment_id as string | null) ?? null,
    createdAt: iso(r.created_at),
    usefulCount: int(r.useful_count),
    commentCount: int(r.comment_count),
    useful: Boolean(r.useful),
    saved: Boolean(r.saved),
    followsAuthor: Boolean(r.follows_author),
    isGroupMember: Boolean(r.is_group_member),
    // sem perfil visível: fecha (não vaza por falta de dado)
    authorVisibility:
      (r.author_visibility as PostRow['authorVisibility'] | null) ?? 'private',
  };
}

const COMMENT_SELECT = `
  SELECT c.*,
    (SELECT count(*) FROM social.comment_useful u WHERE u.comment_id = c.id) AS useful_count,
    EXISTS (SELECT 1 FROM social.comment_useful u WHERE u.comment_id = c.id AND u.user_id = $1) AS useful
  FROM social.comments c`;

function mapComment(r: Row): CommentRow {
  return {
    id: String(r.id),
    postId: String(r.post_id),
    authorId: String(r.author_id),
    body: String(r.body),
    createdAt: iso(r.created_at),
    usefulCount: int(r.useful_count),
    useful: Boolean(r.useful),
  };
}

class PostgresSocialStore implements SocialStore {
  constructor(
    private readonly client: RawSqlClient,
    readonly viewerId: string,
  ) {}

  private async rows(sql: string, params: unknown[] = []): Promise<Row[]> {
    const result = await this.client.query(sql, params);
    return result.rows as Row[];
  }

  // --- Perfis ----------------------------------------------------------------
  async upsertProfile(seed: ProfileSeed): Promise<void> {
    await this.client.query(
      `INSERT INTO social.profiles (user_id, name, username, discriminator, last_seen_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (user_id) DO UPDATE
         SET name = EXCLUDED.name, username = EXCLUDED.username,
             discriminator = EXCLUDED.discriminator, last_seen_at = now()`,
      [this.viewerId, seed.name, seed.username, seed.discriminator],
    );
  }

  async touchPresence(): Promise<void> {
    await this.client.query(
      `UPDATE social.profiles SET last_seen_at = now()
       WHERE user_id = $1 AND (last_seen_at IS NULL OR last_seen_at < now() - interval '1 minute')`,
      [this.viewerId],
    );
  }

  async updateProfile(update: ProfileUpdate): Promise<void> {
    const sets = [
      'headline = $2',
      'bio = $3',
      'links = $4::jsonb',
      'visibility = $5',
      'cover_preset = $6',
      'goals = $7::jsonb',
    ];
    const params: unknown[] = [
      this.viewerId,
      update.headline,
      update.bio,
      JSON.stringify(update.links),
      update.visibility,
      update.coverPreset,
      JSON.stringify(update.goals),
    ];
    if (update.avatarUrl !== undefined) {
      params.push(update.avatarUrl);
      sets.push(`avatar_url = $${params.length}`);
    }
    if (update.coverUrl !== undefined) {
      params.push(update.coverUrl);
      sets.push(`cover_url = $${params.length}`);
    }
    await this.client.query(
      `UPDATE social.profiles SET ${sets.join(', ')} WHERE user_id = $1`,
      params,
    );
  }

  async updateRankPoints(points: number): Promise<void> {
    await this.client.query(
      'UPDATE social.profiles SET rank_points = $2 WHERE user_id = $1',
      [this.viewerId, points],
    );
  }

  async profiles(ids: string[]): Promise<ProfileRow[]> {
    if (!ids.length) return [];
    const rows = await this.rows(
      `${PROFILE_SELECT} WHERE p.user_id = ANY($2::uuid[])`,
      [this.viewerId, ids],
    );
    return this.withRisk(rows.map(mapProfile));
  }

  /** Grau de suspeita de cada perfil, calculado pelo Core a partir das ocorrências. */
  private async withRisk(profiles: ProfileRow[]): Promise<ProfileRow[]> {
    if (!profiles.length) return profiles;
    const events = await this.rows(
      `SELECT user_id, kind, created_at FROM social.message_safety_events
        WHERE user_id = ANY($1::uuid[])
          AND created_at >= now() - interval '${SAFETY_WINDOW_DAYS} days'`,
      [profiles.map((p) => p.userId)],
    );
    const byUser = new Map<string, SafetyEvent[]>();
    for (const e of events) {
      const list = byUser.get(String(e.user_id)) ?? [];
      list.push({
        kind: e.kind as SafetyEventKind,
        createdAt: iso(e.created_at),
      });
      byUser.set(String(e.user_id), list);
    }
    const now = new Date();
    return profiles.map((p) => ({
      ...p,
      riskLevel: suspicionLevel(byUser.get(p.userId) ?? [], now),
    }));
  }

  async profileByHandle(
    username: string,
    discriminator: string,
  ): Promise<ProfileRow | null> {
    const rows = await this.rows(
      `${PROFILE_SELECT} WHERE p.username = $2 AND p.discriminator = $3`,
      [this.viewerId, username, discriminator],
    );
    return rows[0]
      ? ((await this.withRisk([mapProfile(rows[0])]))[0] ?? null)
      : null;
  }

  async searchProfiles(term: string, limit: number): Promise<ProfileRow[]> {
    const pattern = `%${term.toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const rows = await this.rows(
      `${PROFILE_SELECT}
       WHERE p.user_id <> $1 AND ($2 = '%%' OR lower(p.name) LIKE $2 OR p.username LIKE $2 OR lower(p.headline) LIKE $2)
       ORDER BY p.last_seen_at DESC NULLS LAST LIMIT $3`,
      [this.viewerId, pattern, limit],
    );
    return rows.map(mapProfile);
  }

  // --- Seguir ----------------------------------------------------------------
  async relations() {
    const rows = await this.rows(
      `SELECT follower_id, followee_id, status FROM social.follows
       WHERE follower_id = $1 OR followee_id = $1`,
      [this.viewerId],
    );
    const result = {
      following: [] as string[],
      followers: [] as string[],
      requestsIn: [] as string[],
      requestsOut: [] as string[],
    };
    for (const r of rows) {
      const mine = r.follower_id === this.viewerId;
      const other = String(mine ? r.followee_id : r.follower_id);
      if (r.status === 'ACCEPTED')
        (mine ? result.following : result.followers).push(other);
      else (mine ? result.requestsOut : result.requestsIn).push(other);
    }
    return result;
  }

  async followersOf(userId: string): Promise<string[]> {
    const rows = await this.rows(
      `SELECT follower_id FROM social.follows WHERE followee_id = $1 AND status = 'ACCEPTED'`,
      [userId],
    );
    return rows.map((r) => String(r.follower_id));
  }

  async followingOf(userId: string): Promise<string[]> {
    const rows = await this.rows(
      `SELECT followee_id FROM social.follows WHERE follower_id = $1 AND status = 'ACCEPTED'`,
      [userId],
    );
    return rows.map((r) => String(r.followee_id));
  }

  async follow(followeeId: string, status: FollowStatus): Promise<void> {
    await this.client.query(
      `INSERT INTO social.follows (follower_id, followee_id, status) VALUES ($1, $2, $3)
       ON CONFLICT (follower_id, followee_id) DO NOTHING`,
      [this.viewerId, followeeId, status],
    );
  }

  async unfollow(followeeId: string): Promise<void> {
    await this.client.query(
      'DELETE FROM social.follows WHERE follower_id = $1 AND followee_id = $2',
      [this.viewerId, followeeId],
    );
  }

  async acceptRequest(followerId: string): Promise<boolean> {
    const result = await this.client.query(
      `UPDATE social.follows SET status = 'ACCEPTED'
       WHERE follower_id = $1 AND followee_id = $2 AND status = 'PENDING'`,
      [followerId, this.viewerId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async removeFollower(followerId: string): Promise<boolean> {
    const result = await this.client.query(
      'DELETE FROM social.follows WHERE follower_id = $1 AND followee_id = $2',
      [followerId, this.viewerId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  // --- Publicações -----------------------------------------------------------
  async insertPost(
    post: Parameters<SocialStore['insertPost']>[0],
  ): Promise<string> {
    const rows = await this.rows(
      `INSERT INTO social.posts (author_id, kind, body, topic_id, topic_label, tags, visibility, community_id, group_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [
        this.viewerId,
        post.kind,
        post.body,
        post.topicId,
        post.topicLabel,
        post.tags,
        post.visibility,
        post.communityId,
        post.groupId,
      ],
    );
    return String(rows[0]!.id);
  }

  async posts(filter: Parameters<SocialStore['posts']>[0]): Promise<PostRow[]> {
    const where = [
      'NOT EXISTS (SELECT 1 FROM social.post_reports r WHERE r.post_id = po.id AND r.user_id = $1)',
    ];
    const params: unknown[] = [this.viewerId];
    const add = (clause: string, value: unknown) => {
      params.push(value);
      where.push(clause.replaceAll('?', `$${params.length}`));
    };
    if (filter.ids) add('po.id = ANY(?::uuid[])', filter.ids);
    if (filter.authorId) {
      add('po.author_id = ?', filter.authorId);
      where.push('po.group_id IS NULL');
    }
    if (filter.communityId) add('po.community_id = ?', filter.communityId);
    if (filter.groupId) add('po.group_id = ?', filter.groupId);
    // O post guarda o id do assunto como a tela o conhece (`<disciplina>:<assunto>`).
    if (filter.topicId)
      add("(po.topic_id = ? OR po.topic_id LIKE '%:' || ?)", filter.topicId);
    if (filter.feed) where.push('po.group_id IS NULL');
    if (filter.saved) {
      where.push(
        'EXISTS (SELECT 1 FROM social.saved_posts s WHERE s.post_id = po.id AND s.user_id = $1)',
      );
    }
    params.push(filter.limit);
    const rows = await this.rows(
      `${POST_SELECT} WHERE ${where.join(' AND ')} ORDER BY po.created_at DESC LIMIT $${params.length}`,
      params,
    );
    return rows.map(mapPost);
  }

  async deletePost(postId: string): Promise<boolean> {
    const result = await this.client.query(
      'DELETE FROM social.posts WHERE id = $1 AND author_id = $2',
      [postId, this.viewerId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async setPostUseful(postId: string, on: boolean): Promise<void> {
    await this.client.query(
      on
        ? 'INSERT INTO social.post_useful (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM social.post_useful WHERE post_id = $1 AND user_id = $2',
      [postId, this.viewerId],
    );
  }

  async setSaved(postId: string, on: boolean): Promise<void> {
    await this.client.query(
      on
        ? 'INSERT INTO social.saved_posts (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM social.saved_posts WHERE post_id = $1 AND user_id = $2',
      [postId, this.viewerId],
    );
  }

  async report(postId: string): Promise<void> {
    await this.client.query(
      'INSERT INTO social.post_reports (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [postId, this.viewerId],
    );
  }

  async setAcceptedComment(
    postId: string,
    commentId: string | null,
  ): Promise<void> {
    await this.client.query(
      'UPDATE social.posts SET accepted_comment_id = $2 WHERE id = $1 AND author_id = $3',
      [postId, commentId, this.viewerId],
    );
  }

  async trendingTags(limit: number): Promise<{ tag: string; count: number }[]> {
    const rows = await this.rows(
      `SELECT tag, count(*) AS count FROM social.posts po, unnest(po.tags) AS tag
       WHERE po.group_id IS NULL AND po.visibility = 'public' AND po.created_at > now() - interval '30 days'
       GROUP BY tag ORDER BY count DESC, tag LIMIT $1`,
      [limit],
    );
    return rows.map((r) => ({ tag: String(r.tag), count: int(r.count) }));
  }

  async insertComment(postId: string, body: string): Promise<string> {
    const rows = await this.rows(
      'INSERT INTO social.comments (post_id, author_id, body) VALUES ($1, $2, $3) RETURNING id',
      [postId, this.viewerId, body],
    );
    return String(rows[0]!.id);
  }

  async comments(postIds: string[]): Promise<CommentRow[]> {
    if (!postIds.length) return [];
    const rows = await this.rows(
      `${COMMENT_SELECT} WHERE c.post_id = ANY($2::uuid[]) ORDER BY c.created_at`,
      [this.viewerId, postIds],
    );
    return rows.map(mapComment);
  }

  async comment(commentId: string): Promise<CommentRow | null> {
    const rows = await this.rows(`${COMMENT_SELECT} WHERE c.id = $2`, [
      this.viewerId,
      commentId,
    ]);
    return rows[0] ? mapComment(rows[0]) : null;
  }

  async deleteComment(commentId: string): Promise<boolean> {
    const result = await this.client.query(
      'DELETE FROM social.comments WHERE id = $1 AND author_id = $2',
      [commentId, this.viewerId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async setCommentUseful(commentId: string, on: boolean): Promise<void> {
    await this.client.query(
      on
        ? 'INSERT INTO social.comment_useful (comment_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM social.comment_useful WHERE comment_id = $1 AND user_id = $2',
      [commentId, this.viewerId],
    );
  }

  // --- Comunidades -----------------------------------------------------------
  async communities(): Promise<CommunityRow[]> {
    const rows = await this.rows(
      `SELECT c.*,
         (SELECT count(*) FROM social.community_members m WHERE m.community_id = c.id) AS members_count,
         EXISTS (SELECT 1 FROM social.community_members m WHERE m.community_id = c.id AND m.user_id = $1) AS is_member,
         COALESCE((SELECT array_agg(m.user_id) FROM social.community_members m
                   WHERE m.community_id = c.id AND m.role = 'moderator'), '{}') AS moderators
       FROM social.communities c ORDER BY c.name`,
      [this.viewerId],
    );
    return rows.map((r) => ({
      id: String(r.id),
      slug: String(r.slug),
      name: String(r.name),
      description: String(r.description),
      icon: String(r.icon),
      goals: (r.goals as string[]) ?? [],
      rules: (r.rules as string[]) ?? [],
      membersCount: int(r.members_count),
      isMember: Boolean(r.is_member),
      moderators: ((r.moderators as string[]) ?? []).map(String),
    }));
  }

  async createdCommunityCount(): Promise<number> {
    const rows = await this.rows(
      'SELECT count(*) AS n FROM social.communities WHERE created_by = $1',
      [this.viewerId],
    );
    return int(rows[0]?.n);
  }

  async communitySlugTaken(slug: string): Promise<boolean> {
    const rows = await this.rows(
      'SELECT 1 FROM social.communities WHERE slug = $1',
      [slug],
    );
    return rows.length > 0;
  }

  async insertCommunity(input: {
    slug: string;
    name: string;
    description: string;
    icon: string;
    goals: string[];
    rules: string[];
  }): Promise<string> {
    const rows = await this.rows(
      `INSERT INTO social.communities (slug, name, description, icon, goals, rules, created_by)
       VALUES ($1, $2, $3, $4, $5::text[], $6::text[], $7)
       RETURNING id`,
      [
        input.slug,
        input.name,
        input.description,
        input.icon,
        input.goals,
        input.rules,
        this.viewerId,
      ],
    );
    const id = String(rows[0]?.id);
    await this.client.query(
      `INSERT INTO social.community_members (community_id, user_id, role)
       VALUES ($1, $2, 'moderator')`,
      [id, this.viewerId],
    );
    return id;
  }

  async setCommunityMember(communityId: string, on: boolean): Promise<void> {
    await this.client.query(
      on
        ? 'INSERT INTO social.community_members (community_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
        : 'DELETE FROM social.community_members WHERE community_id = $1 AND user_id = $2',
      [communityId, this.viewerId],
    );
  }

  // --- Grupos ----------------------------------------------------------------
  async insertGroup(
    group: Parameters<SocialStore['insertGroup']>[0],
  ): Promise<string> {
    const rows = await this.rows(
      `INSERT INTO social.groups (name, description, privacy, topic, community_id, invite_code, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        group.name,
        group.description,
        group.privacy,
        group.topic,
        group.communityId,
        group.inviteCode,
        this.viewerId,
      ],
    );
    return String(rows[0]!.id);
  }

  async groups(
    filter: Parameters<SocialStore['groups']>[0],
  ): Promise<GroupRow[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.ids) {
      params.push(filter.ids);
      where.push(`g.id = ANY($${params.length}::uuid[])`);
    }
    if (filter.inviteCode) {
      params.push(filter.inviteCode);
      where.push(`g.invite_code = $${params.length}`);
    }
    if (filter.communityId) {
      params.push(filter.communityId);
      where.push(`g.community_id = $${params.length}`);
    }
    const rows = await this.rows(
      `SELECT g.*,
         COALESCE((SELECT json_agg(json_build_object('userId', m.user_id, 'role', m.role) ORDER BY m.joined_at)
                   FROM social.group_members m WHERE m.group_id = g.id), '[]') AS members,
         COALESCE((SELECT array_agg(r.user_id ORDER BY r.created_at)
                   FROM social.group_requests r WHERE r.group_id = g.id), '{}') AS requests
       FROM social.groups g
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY g.created_at DESC LIMIT 200`,
      params,
    );
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      privacy: r.privacy as GroupRow['privacy'],
      topic: String(r.topic ?? ''),
      communityId: (r.community_id as string | null) ?? null,
      inviteCode: String(r.invite_code),
      avatarUrl: (r.avatar_url as string | null) ?? null,
      coverUrl: (r.cover_url as string | null) ?? null,
      createdAt: iso(r.created_at),
      members: (r.members as { userId: string; role: GroupRole }[]).map(
        (m) => ({
          userId: String(m.userId),
          role: m.role,
        }),
      ),
      requests: ((r.requests as string[]) ?? []).map(String),
    }));
  }

  async updateGroupImages(
    groupId: string,
    images: { avatarUrl?: string | null; coverUrl?: string | null },
  ): Promise<void> {
    const sets: string[] = [];
    const params: unknown[] = [groupId];
    if (images.avatarUrl !== undefined) {
      params.push(images.avatarUrl);
      sets.push(`avatar_url = $${params.length}`);
    }
    if (images.coverUrl !== undefined) {
      params.push(images.coverUrl);
      sets.push(`cover_url = $${params.length}`);
    }
    if (!sets.length) return;
    await this.client.query(
      `UPDATE social.groups SET ${sets.join(', ')} WHERE id = $1`,
      params,
    );
  }

  async deleteGroup(groupId: string): Promise<boolean> {
    const result = await this.client.query(
      'DELETE FROM social.groups WHERE id = $1',
      [groupId],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async addGroupMember(
    groupId: string,
    userId: string,
    role: GroupRole,
  ): Promise<void> {
    await this.client.query(
      `INSERT INTO social.group_members (group_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [groupId, userId, role],
    );
  }

  async removeGroupMember(groupId: string, userId: string): Promise<void> {
    await this.client.query(
      'DELETE FROM social.group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, userId],
    );
  }

  async addGroupRequest(groupId: string): Promise<void> {
    await this.client.query(
      'INSERT INTO social.group_requests (group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [groupId, this.viewerId],
    );
  }

  async removeGroupRequest(groupId: string, userId: string): Promise<void> {
    await this.client.query(
      'DELETE FROM social.group_requests WHERE group_id = $1 AND user_id = $2',
      [groupId, userId],
    );
  }

  // --- Mensagens -------------------------------------------------------------
  async conversations(filter: { ids?: string[] }): Promise<ConversationRow[]> {
    const params: unknown[] = [this.viewerId];
    let where = '';
    if (filter.ids) {
      params.push(filter.ids);
      where = 'WHERE c.id = ANY($2::uuid[])';
    }
    // O RLS já limita às conversas que a pessoa pode acessar.
    const rows = await this.rows(
      `SELECT c.*, s.last_read_at, COALESCE(s.muted, false) AS muted, s.cleared_at,
         COALESCE((
           SELECT json_agg(json_build_object('id', m.id, 'senderId', m.sender_id, 'body', m.body, 'createdAt', m.created_at, 'safetyFlags', m.safety_flags, 'safetyLevel', m.safety_level) ORDER BY m.created_at)
           FROM (SELECT * FROM social.messages m
                 WHERE m.conversation_id = c.id AND (s.cleared_at IS NULL OR m.created_at > s.cleared_at)
                 ORDER BY m.created_at DESC LIMIT 100) m
         ), '[]') AS messages,
         COALESCE((
           SELECT json_agg(json_build_object('userId', r.user_id, 'lastReadAt', r.last_read_at))
           FROM social.conversation_read_marks(c.id) r
         ), '[]') AS read_by
       FROM social.conversations c
       LEFT JOIN social.conversation_state s ON s.conversation_id = c.id AND s.user_id = $1
       ${where}`,
      params,
    );
    return rows.map((r) => ({
      id: String(r.id),
      kind: r.kind as ConversationRow['kind'],
      userA: (r.user_a as string | null) ?? null,
      userB: (r.user_b as string | null) ?? null,
      groupId: (r.group_id as string | null) ?? null,
      lastReadAt: r.last_read_at
        ? iso(r.last_read_at)
        : new Date(0).toISOString(),
      readBy: (r.read_by as { userId: string; lastReadAt: string }[]).map(
        (mark) => ({
          userId: String(mark.userId),
          lastReadAt: iso(mark.lastReadAt),
        }),
      ),
      muted: Boolean(r.muted),
      clearedAt: isoOrNull(r.cleared_at),
      messages: (
        r.messages as {
          id: string;
          senderId: string;
          body: string;
          createdAt: string;
          safetyFlags: SafetyFlag[] | null;
          safetyLevel: SuspicionLevel | null;
        }[]
      ).map((m) => ({
        id: String(m.id),
        senderId: String(m.senderId),
        body: m.body,
        createdAt: iso(m.createdAt),
        safetyFlags: m.safetyFlags ?? [],
        safetyLevel: m.safetyLevel ?? 'NONE',
      })),
    }));
  }

  async findDirect(otherId: string): Promise<string | null> {
    const [a, b] = [this.viewerId, otherId].sort();
    const rows = await this.rows(
      `SELECT id FROM social.conversations WHERE kind = 'direct' AND user_a = $1 AND user_b = $2`,
      [a, b],
    );
    return rows[0] ? String(rows[0].id) : null;
  }

  async insertDirect(otherId: string): Promise<string> {
    const [a, b] = [this.viewerId, otherId].sort();
    // DO NOTHING (não DO UPDATE): conversas não têm política de UPDATE.
    await this.client.query(
      `INSERT INTO social.conversations (kind, user_a, user_b) VALUES ('direct', $1, $2)
       ON CONFLICT (user_a, user_b) WHERE kind = 'direct' DO NOTHING`,
      [a, b],
    );
    const id = await this.findDirect(otherId);
    if (!id) throw new Error('direct conversation not created');
    return id;
  }

  async ensureGroupConversation(groupId: string): Promise<string> {
    await this.client.query(
      `INSERT INTO social.conversations (kind, group_id) VALUES ('group', $1)
       ON CONFLICT (group_id) DO NOTHING`,
      [groupId],
    );
    const rows = await this.rows(
      `SELECT id FROM social.conversations WHERE kind = 'group' AND group_id = $1`,
      [groupId],
    );
    if (!rows[0]) throw new Error('group conversation not created');
    return String(rows[0].id);
  }

  async insertMessage(
    conversationId: string,
    body: string,
    safety?: { flags: SafetyFlag[]; level: SuspicionLevel },
  ): Promise<string> {
    const rows = await this.rows(
      `INSERT INTO social.messages (conversation_id, sender_id, body, safety_flags, safety_level)
       VALUES ($1, $2, $3, $4::text[], $5) RETURNING id, created_at`,
      [
        conversationId,
        this.viewerId,
        body,
        safety?.flags ?? [],
        safety?.level ?? 'NONE',
      ],
    );
    await this.setConversationState(conversationId, {
      lastReadAt: iso(rows[0]!.created_at),
    });
    return String(rows[0]!.id);
  }

  async safetyEvents(): Promise<SafetyEvent[]> {
    const rows = await this.rows(
      `SELECT kind, created_at FROM social.message_safety_events
        WHERE user_id = $1 AND created_at >= now() - interval '${SAFETY_WINDOW_DAYS} days'`,
      [this.viewerId],
    );
    return rows.map((r) => ({
      kind: r.kind as SafetyEventKind,
      createdAt: iso(r.created_at),
    }));
  }

  async deductRankPoints(points: number): Promise<void> {
    await this.client.query(
      `UPDATE social.profiles SET rank_points = GREATEST(0, rank_points - $2)
        WHERE user_id = $1`,
      [this.viewerId, Math.max(0, Math.floor(points))],
    );
  }

  async recordSafetyEvent(input: {
    kind: SafetyEventKind;
    userId?: string;
    conversationId?: string | null;
    messageId?: string | null;
  }): Promise<void> {
    await this.client.query(
      `INSERT INTO social.message_safety_events (user_id, kind, conversation_id, message_id)
       VALUES ($1, $2, $3, $4)`,
      [
        input.userId ?? this.viewerId,
        input.kind,
        input.conversationId ?? null,
        input.messageId ?? null,
      ],
    );
  }

  async reportMessage(
    messageId: string,
    reason: string,
  ): Promise<{ authorId: string; created: boolean } | null> {
    const author = await this.rows(
      `SELECT sender_id FROM social.messages WHERE id = $1 AND sender_id <> $2`,
      [messageId, this.viewerId],
    );
    if (!author[0]) return null;
    const inserted = await this.rows(
      `INSERT INTO social.message_reports (message_id, user_id, reason)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING message_id`,
      [messageId, this.viewerId, reason],
    );
    return {
      authorId: String(author[0].sender_id),
      created: inserted.length > 0,
    };
  }

  async setConversationState(
    conversationId: string,
    state: { lastReadAt?: string; muted?: boolean; clearedAt?: string },
  ): Promise<void> {
    await this.client.query(
      `INSERT INTO social.conversation_state (conversation_id, user_id, last_read_at, muted, cleared_at)
       VALUES ($1, $2, COALESCE($3::timestamptz, to_timestamp(0)), COALESCE($4, false), $5::timestamptz)
       ON CONFLICT (conversation_id, user_id) DO UPDATE SET
         last_read_at = GREATEST(social.conversation_state.last_read_at, COALESCE($3::timestamptz, social.conversation_state.last_read_at)),
         muted = COALESCE($4, social.conversation_state.muted),
         cleared_at = COALESCE($5::timestamptz, social.conversation_state.cleared_at)`,
      [
        conversationId,
        this.viewerId,
        state.lastReadAt ?? null,
        state.muted ?? null,
        state.clearedAt ?? null,
      ],
    );
  }

  // --- Notificações ----------------------------------------------------------
  async notify(
    recipientId: string,
    type: NotificationType,
    refs: { postId?: string; groupId?: string } = {},
  ): Promise<void> {
    if (recipientId === this.viewerId) return;
    await this.client.query(
      `INSERT INTO social.notifications (recipient_id, actor_id, type, post_id, group_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        recipientId,
        this.viewerId,
        type,
        refs.postId ?? null,
        refs.groupId ?? null,
      ],
    );
  }

  async notifications(limit: number): Promise<NotificationRow[]> {
    const rows = await this.rows(
      `SELECT n.*, g.name AS group_name FROM social.notifications n
       LEFT JOIN social.groups g ON g.id = n.group_id
       WHERE n.recipient_id = $1 ORDER BY n.created_at DESC LIMIT $2`,
      [this.viewerId, limit],
    );
    return rows.map((r) => ({
      id: String(r.id),
      type: r.type as NotificationType,
      actorId: (r.actor_id as string | null) ?? null,
      postId: (r.post_id as string | null) ?? null,
      groupId: (r.group_id as string | null) ?? null,
      groupName: (r.group_name as string | null) ?? null,
      createdAt: iso(r.created_at),
      readAt: isoOrNull(r.read_at),
    }));
  }

  async markNotificationRead(id: string | 'all'): Promise<void> {
    if (id === 'all') {
      await this.client.query(
        'UPDATE social.notifications SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL',
        [this.viewerId],
      );
      return;
    }
    await this.client.query(
      'UPDATE social.notifications SET read_at = now() WHERE id = $1 AND recipient_id = $2 AND read_at IS NULL',
      [id, this.viewerId],
    );
  }

  async deleteNotification(id: string): Promise<void> {
    await this.client.query(
      'DELETE FROM social.notifications WHERE id = $1 AND recipient_id = $2',
      [id, this.viewerId],
    );
  }
}

export class PostgresSocialRepository implements SocialRepository {
  constructor(private readonly db: RlsDatabaseContext) {}

  run<T>(
    account: { id: string; role: string },
    operation: (store: SocialStore) => Promise<T>,
  ): Promise<T> {
    return this.db.runAsUser(
      account.id,
      account.role as AccountRole,
      (client) => operation(new PostgresSocialStore(client, account.id)),
    );
  }
}
