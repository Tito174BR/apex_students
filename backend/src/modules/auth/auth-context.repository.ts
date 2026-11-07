import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthContext {
  user: AuthenticatedUser;
  needsOnboarding: boolean;
}

export interface StudentProfile {
  displayName: string;
  preferences: Record<string, unknown>;
}

interface VerifiedIdentity {
  subject: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

interface SessionMetadata {
  ipAddress?: string;
  userAgent?: string;
}

interface StudentProfileRow {
  display_name: string;
  preferences: Record<string, unknown>;
}

export class AuthContextRepository {
  constructor(private readonly pool: Pool | null) {}

  get available(): boolean {
    return this.pool !== null;
  }

  async register(
    email: string,
    password: string,
    name: string,
    metadata: SessionMetadata,
  ): Promise<{ context: AuthContext; token: string }> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO identity.users (email, password_hash, status)
         VALUES ($1, $2, 'ACTIVE')
         RETURNING id`,
        [normalizeEmail(email), hashPassword(password)],
      );
      const userId = result.rows[0]?.id;
      if (!userId) throw new Error('user was not created');

      await client.query(
        `INSERT INTO identity.student_profiles (user_id, display_name)
         VALUES ($1, $2)`,
        [userId, name.trim()],
      );

      return this.createSession(client, userId, metadata);
    });
  }

  async login(
    email: string,
    password: string,
    metadata: SessionMetadata,
  ): Promise<{ context: AuthContext; token: string } | null> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<{
        id: string;
        email: string;
        name: string | null;
        password_hash: string | null;
      }>(
        `SELECT u.id, u.email, u.password_hash, p.display_name AS name
         FROM identity.users u
         LEFT JOIN identity.student_profiles p ON p.user_id = u.id
         WHERE u.email = $1 AND u.deleted_at IS NULL AND u.status <> 'SUSPENDED'`,
        [normalizeEmail(email)],
      );
      const user = result.rows[0];
      if (
        !user?.password_hash ||
        !verifyPassword(password, user.password_hash)
      ) {
        return null;
      }

      return this.createSession(client, user.id, metadata, {
        id: user.id,
        email: user.email,
        name: user.name || user.email.split('@')[0] || user.email,
      });
    });
  }

  async loginWithGoogle(
    identity: VerifiedIdentity,
    metadata: SessionMetadata,
  ): Promise<{ context: AuthContext; token: string }> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<{ id: string; email: string }>(
        `INSERT INTO identity.users (email, status, email_verified_at)
         VALUES ($1, 'PENDING', CASE WHEN $2 THEN now() ELSE NULL END)
         ON CONFLICT (email) WHERE deleted_at IS NULL
         DO UPDATE SET email_verified_at = CASE WHEN $2 THEN now() ELSE identity.users.email_verified_at END,
                       updated_at = now()
         RETURNING id, email`,
        [normalizeEmail(identity.email), identity.emailVerified],
      );
      const user = result.rows[0];
      if (!user) throw new Error('user was not created');

      const profile = await client.query<{ display_name: string }>(
        'SELECT display_name FROM identity.student_profiles WHERE user_id = $1',
        [user.id],
      );

      return this.createSession(
        client,
        user.id,
        metadata,
        {
          id: user.id,
          email: user.email,
          name:
            profile.rows[0]?.display_name ||
            identity.name?.trim() ||
            user.email.split('@')[0] ||
            user.email,
        },
        profile.rows.length === 0,
      );
    });
  }

  async findByToken(token: string): Promise<AuthContext | null> {
    if (!token.trim()) return null;
    return this.withServiceContext(async (client) => {
      const result = await client.query<
        AuthenticatedUser & { has_profile: boolean }
      >(
        `SELECT u.id, u.email,
                COALESCE(p.display_name, split_part(u.email, '@', 1)) AS name,
                (p.user_id IS NOT NULL) AS has_profile
         FROM identity.auth_sessions s
         JOIN identity.users u ON u.id = s.user_id
         LEFT JOIN identity.student_profiles p ON p.user_id = u.id
         WHERE s.refresh_token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > now()
           AND u.deleted_at IS NULL
           AND u.status IN ('ACTIVE', 'PENDING')`,
        [hashToken(token)],
      );
      const row = result.rows[0];
      return row
        ? {
            user: { id: row.id, email: row.email, name: row.name },
            needsOnboarding: !row.has_profile,
          }
        : null;
    });
  }

  async updateProfile(
    userId: string,
    displayName: string,
    preferences: Record<string, unknown>,
  ): Promise<StudentProfile> {
    return this.withServiceContext(async (client) => {
      const result = await client.query<StudentProfileRow>(
        `INSERT INTO identity.student_profiles (user_id, display_name, preferences)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (user_id) DO UPDATE SET
           display_name = EXCLUDED.display_name,
           preferences = EXCLUDED.preferences,
           updated_at = now()
         RETURNING display_name, preferences`,
        [userId, displayName.trim(), JSON.stringify(preferences)],
      );
      const profile = result.rows[0];
      if (!profile) throw new Error('profile was not saved');
      return {
        displayName: profile.display_name,
        preferences: profile.preferences,
      };
    });
  }

  async revoke(token: string): Promise<void> {
    if (!token.trim()) return;
    await this.withServiceContext(async (client) => {
      await client.query(
        'UPDATE identity.auth_sessions SET revoked_at = now() WHERE refresh_token_hash = $1 AND revoked_at IS NULL',
        [hashToken(token)],
      );
    });
  }

  private async createSession(
    client: PoolClient,
    userId: string,
    metadata: SessionMetadata,
    user?: AuthenticatedUser,
    needsOnboarding = false,
  ): Promise<{ context: AuthContext; token: string }> {
    const token = randomBytes(32).toString('base64url');
    await client.query(
      `INSERT INTO identity.auth_sessions
        (user_id, refresh_token_hash, ip_address, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, now() + interval '30 days')`,
      [
        userId,
        hashToken(token),
        metadata.ipAddress || null,
        metadata.userAgent || null,
      ],
    );

    const authenticatedUser =
      user ||
      (
        await client.query<AuthenticatedUser & { has_profile: boolean }>(
          `SELECT u.id, u.email,
                  COALESCE(p.display_name, split_part(u.email, '@', 1)) AS name,
                  (p.user_id IS NOT NULL) AS has_profile
           FROM identity.users u
           LEFT JOIN identity.student_profiles p ON p.user_id = u.id
           WHERE u.id = $1`,
          [userId],
        )
      ).rows[0];
    if (!authenticatedUser) throw new Error('user was not found');

    return {
      token,
      context: { user: authenticatedUser, needsOnboarding },
    };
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

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

export function verifyPassword(password: string, encoded: string): boolean {
  const [, salt, expectedHex] = encoded.split('$');
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
