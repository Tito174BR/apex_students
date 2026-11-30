import {
  AccountConflictError,
  type AccountRole,
  type AccountDeletionResult,
  type AccountStatus,
  type AuthAccount,
  type SessionAccount,
  type AuthRepository,
  type CreatePasswordAccountInput,
} from '../../core/ports/auth-repository.js';
import { bannedEmailKey } from '../../core/identity/account-deletion.js';
import {
  effectivePlan,
  type BetaEnrollment,
} from '../../core/subscription/beta.js';
import {
  closedBetaLocksOut,
  isClosedBetaMember,
  planWithClosedBeta,
} from '../../core/subscription/closed-beta.js';
import type { SubscriptionPlan } from '../../core/subscription/plan-catalog.js';
import { panelAreasOf } from '../../core/admin/panel-access.js';
import {
  type RawSqlClient,
  RlsDatabaseContext,
} from '../../platform/database/rls-database-context.js';

interface AccountRow {
  id: string;
  email: string;
  password_hash: string | null;
  role: AccountRole;
  plan: SubscriptionPlan;
  status: AccountStatus;
  email_verified_at: Date | string | null;
  display_name: string;
  birth_date: Date | string | null;
  timezone: string;
  username: string | null;
  discriminator: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  terms_version: string | null;
  terms_accepted_at: Date | string | null;
  beta_plan: SubscriptionPlan | null;
  beta_enrolled_at: Date | string | null;
  beta_expires_at: Date | string | null;
  beta_welcome_seen_at: Date | string | null;
  closed_beta_invite: string | null;
  closed_beta_welcome_seen_at: Date | string | null;
  panel_areas: string[] | null;
  closed_beta_gate: boolean | null;
  mfa_enabled: boolean | null;
}

const ACCOUNT_SELECT = `
  SELECT u.id, u.email, u.password_hash, u.role, u.plan, u.status, u.email_verified_at,
         p.display_name, p.birth_date, p.timezone, p.username, p.discriminator,
         p.avatar_url, p.cover_url,
         consent.version AS terms_version,
         consent.accepted_at AS terms_accepted_at,
         beta.plan AS beta_plan, beta.enrolled_at AS beta_enrolled_at,
         beta.expires_at AS beta_expires_at,
         beta.welcome_seen_at AS beta_welcome_seen_at,
         cb.id AS closed_beta_invite,
         cb.welcome_seen_at AS closed_beta_welcome_seen_at,
         pa.areas AS panel_areas,
         (SELECT g.enabled FROM platform.closed_beta_gate g) AS closed_beta_gate,
         EXISTS (SELECT 1 FROM identity.mfa_factors f
                  WHERE f.user_id = u.id AND f.confirmed_at IS NOT NULL) AS mfa_enabled
    FROM identity.users u
    JOIN identity.student_profiles p ON p.user_id = u.id
    LEFT JOIN identity.beta_enrollments beta ON beta.user_id = u.id
    LEFT JOIN identity.closed_beta_invites cb
      ON cb.email = lower(u.email) AND cb.ended_at IS NULL
    LEFT JOIN platform.panel_access pa ON pa.user_id = u.id
    LEFT JOIN LATERAL (
      SELECT c.version, c.accepted_at
        FROM identity.consents c
       WHERE c.user_id = u.id AND c.document = 'TERMS'
       ORDER BY c.accepted_at DESC
       LIMIT 1
    ) consent ON true
`;

export class PostgresAuthRepository implements AuthRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  currentTermsVersion(): Promise<string | null> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{ version: string }>(
        `SELECT version FROM platform.terms_versions
          ORDER BY published_at DESC, version DESC LIMIT 1`,
      );
      return result.rows[0]?.version ?? null;
    });
  }

  async createPasswordAccount(
    input: CreatePasswordAccountInput,
  ): Promise<AuthAccount> {
    try {
      return await this.database.runAsService(async (client) => {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO identity.users
             (email, password_hash, role, status, email_verified_at)
           VALUES ($1, $2, 'STUDENT', $3, CASE WHEN $4 THEN now() ELSE NULL END)
           RETURNING id`,
          [input.email, input.passwordHash, input.status, input.emailVerified],
        );
        const userId = inserted.rows[0]?.id;
        if (!userId) throw new Error('failed to create account');

        await client.query(
          `INSERT INTO identity.student_profiles
             (user_id, display_name, birth_date, username, discriminator)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            userId,
            input.name,
            input.birthDate,
            input.username,
            input.discriminator,
          ],
        );
        await client.query(
          `INSERT INTO identity.consents
             (user_id, document, version, ip_address, user_agent)
           VALUES
             ($1, 'TERMS', $2, $3, $4),
             ($1, 'PRIVACY', $2, $3, $4)`,
          [
            userId,
            input.termsVersion,
            input.ipAddress ?? null,
            input.userAgent ?? null,
          ],
        );

        const organizationName = personalOrganizationName(input.name);
        const organization = await client.query<{ id: string }>(
          `INSERT INTO identity.organizations(name, slug, created_by)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [organizationName, `personal-${userId}`, userId],
        );
        const organizationId = organization.rows[0]?.id;
        if (!organizationId)
          throw new Error('failed to create personal organization');
        await client.query(
          `INSERT INTO identity.organization_members
             (organization_id, user_id, role)
           VALUES ($1, $2, 'OWNER')`,
          [organizationId, userId],
        );

        if (input.verificationTokenHash && input.verificationExpiresAt) {
          await client.query(
            `INSERT INTO identity.email_verification_tokens
               (user_id, token_hash, expires_at)
             VALUES ($1, $2, $3)`,
            [userId, input.verificationTokenHash, input.verificationExpiresAt],
          );
        }
        if (input.externalIdentity) {
          await client.query(
            `INSERT INTO identity.external_identities
               (user_id, provider, provider_subject, provider_email)
             VALUES ($1, $2, $3, $4)`,
            [
              userId,
              input.externalIdentity.provider,
              input.externalIdentity.subject,
              input.externalIdentity.email,
            ],
          );
        }

        const account = await this.findBy(client, 'u.id = $1', [userId]);
        if (!account) throw new Error('created account could not be loaded');
        return account;
      });
    } catch (error) {
      throw mapConflict(error);
    }
  }

  findByEmail(email: string): Promise<AuthAccount | null> {
    return this.database.runAsService((client) =>
      this.findBy(client, 'u.email = $1 AND u.deleted_at IS NULL', [email]),
    );
  }

  findByIdForUser(userId: string): Promise<AuthAccount | null> {
    return this.database.runAsUser(userId, 'STUDENT', (client) =>
      this.findBy(client, 'u.id = $1 AND u.deleted_at IS NULL', [userId]),
    );
  }

  findByActiveSessionForUser(
    userId: string,
    sessionId: string,
  ): Promise<SessionAccount | null> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      const session = await client.query<{ verified: boolean }>(
        `SELECT s.mfa_verified_at IS NOT NULL AS verified
           FROM identity.auth_sessions s
          WHERE s.id = $2 AND s.user_id = $1
            AND s.revoked_at IS NULL AND s.expires_at > now()`,
        [userId, sessionId],
      );
      const verified = session.rows[0]?.verified;
      if (verified === undefined) return null;
      const account = await this.findBy(
        client,
        'u.id = $1 AND u.deleted_at IS NULL',
        [userId],
      );
      return account ? { ...account, sessionMfaVerified: verified } : null;
    });
  }

  findByExternalIdentity(
    provider: 'GOOGLE',
    subject: string,
  ): Promise<AuthAccount | null> {
    return this.database.runAsService((client) =>
      this.findBy(
        client,
        `EXISTS (
          SELECT 1 FROM identity.external_identities e
           WHERE e.user_id = u.id AND e.provider = $1 AND e.provider_subject = $2
        ) AND u.deleted_at IS NULL`,
        [provider, subject],
      ),
    );
  }

  async updateProfile(
    userId: string,
    input: { name?: string; username?: string; discriminator?: string },
  ): Promise<AuthAccount | null> {
    try {
      return await this.database.runAsUser(
        userId,
        'STUDENT',
        async (client) => {
          const updated = await client.query(
            `UPDATE identity.student_profiles
                SET display_name = COALESCE($2, display_name),
                    username = COALESCE($3, username),
                    discriminator = COALESCE($4, discriminator),
                    updated_at = now()
              WHERE user_id = $1`,
            [
              userId,
              input.name ?? null,
              input.username ?? null,
              input.discriminator ?? null,
            ],
          );
          if (updated.rowCount !== 1) return null;
          return this.findBy(client, 'u.id = $1 AND u.deleted_at IS NULL', [
            userId,
          ]);
        },
      );
    } catch (error) {
      throw mapConflict(error);
    }
  }

  async linkExternalIdentity(input: {
    userId: string;
    provider: 'GOOGLE';
    subject: string;
    email: string;
  }): Promise<void> {
    try {
      await this.database.runAsUser(input.userId, 'STUDENT', async (client) => {
        await client.query(
          `INSERT INTO identity.external_identities
             (user_id, provider, provider_subject, provider_email)
           VALUES ($1, $2, $3, $4)`,
          [input.userId, input.provider, input.subject, input.email],
        );
      });
    } catch (error) {
      throw mapConflict(error);
    }
  }

  async createSession(input: {
    userId: string;
    refreshTokenHash: string;
    expiresAt: Date;
    metadata: {
      ipAddress?: string;
      userAgent?: string;
      deviceName?: string;
    };
    mfaVerified?: boolean;
  }): Promise<string> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO identity.auth_sessions
           (user_id, refresh_token_hash, expires_at, ip_address, user_agent, device_name,
            mfa_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END)
         RETURNING id`,
        [
          input.userId,
          input.refreshTokenHash,
          input.expiresAt,
          input.metadata.ipAddress ?? null,
          input.metadata.userAgent ?? null,
          input.metadata.deviceName ?? null,
          input.mfaVerified === true,
        ],
      );
      const sessionId = result.rows[0]?.id;
      if (!sessionId) throw new Error('failed to create auth session');
      return sessionId;
    });
  }

  async markSessionMfaVerified(
    userId: string,
    sessionId: string,
  ): Promise<void> {
    await this.database.runAsUser(userId, 'STUDENT', (client) =>
      client.query(
        `UPDATE identity.auth_sessions SET mfa_verified_at = now()
          WHERE id = $2 AND user_id = $1 AND revoked_at IS NULL AND mfa_verified_at IS NULL`,
        [userId, sessionId],
      ),
    );
  }

  revokeOtherSessions(userId: string, keepSessionId: string): Promise<number> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      const result = await client.query(
        `UPDATE identity.auth_sessions SET revoked_at = now()
          WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
        [userId, keepSessionId],
      );
      return result.rowCount;
    });
  }

  hasSessionFromAgent(userId: string, userAgent: string): Promise<boolean> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `SELECT 1 FROM identity.auth_sessions
          WHERE user_id = $1 AND user_agent = $2 LIMIT 1`,
        [userId, userAgent],
      );
      return result.rows.length > 0;
    });
  }

  rotateSession(input: {
    currentTokenHash: string;
    nextTokenHash: string;
    nextExpiresAt: Date;
  }): Promise<{
    account: AuthAccount;
    sessionId: string;
    rotated: boolean;
  } | null> {
    return this.database.runAsService(async (client) => {
      // Token atual: troca. Token trocado há menos de 15 s (outra aba renovando junto):
      // só reconhece a sessão, sem mexer no token que a outra aba acabou de receber.
      const updated = await client.query<{
        user_id: string;
        session_id: string;
        rotated: boolean;
      }>(
        `UPDATE identity.auth_sessions s
            SET previous_refresh_token_hash = CASE WHEN s.refresh_token_hash = $1 THEN $1 ELSE s.previous_refresh_token_hash END,
                rotated_at = CASE WHEN s.refresh_token_hash = $1 THEN now() ELSE s.rotated_at END,
                expires_at = CASE WHEN s.refresh_token_hash = $1 THEN $3 ELSE s.expires_at END,
                refresh_token_hash = CASE WHEN s.refresh_token_hash = $1 THEN $2 ELSE s.refresh_token_hash END
           FROM identity.users u
          WHERE (s.refresh_token_hash = $1
                 OR (s.previous_refresh_token_hash = $1
                     AND s.rotated_at > now() - interval '15 seconds'))
            AND s.user_id = u.id
            AND s.revoked_at IS NULL
            AND s.expires_at > now()
            AND u.status = 'ACTIVE'
            AND u.deleted_at IS NULL
          RETURNING s.user_id, s.id AS session_id, (s.refresh_token_hash = $2) AS rotated`,
        [input.currentTokenHash, input.nextTokenHash, input.nextExpiresAt],
      );
      const row = updated.rows[0];
      if (!row) return null;
      const account = await this.findBy(
        client,
        'u.id = $1 AND u.deleted_at IS NULL',
        [row.user_id],
      );
      return account
        ? { account, sessionId: row.session_id, rotated: row.rotated }
        : null;
    });
  }

  async revokeSession(refreshTokenHash: string): Promise<void> {
    await this.database.runAsService(async (client) => {
      await client.query(
        `UPDATE identity.auth_sessions
            SET revoked_at = COALESCE(revoked_at, now())
          WHERE refresh_token_hash = $1`,
        [refreshTokenHash],
      );
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.database.runAsUser(userId, 'STUDENT', async (client) => {
      await client.query(
        `UPDATE identity.auth_sessions SET revoked_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
    });
  }

  purgeExpiredSessions(retentionDays: number): Promise<number> {
    const days = Math.max(1, Math.min(365, Math.floor(retentionDays)));
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `DELETE FROM identity.auth_sessions
          WHERE expires_at < now() - make_interval(days => $1)
             OR revoked_at < now() - make_interval(days => $1)`,
        [days],
      );
      return result.rowCount;
    });
  }

  updatePassword(
    userId: string,
    expectedPasswordHash: string,
    passwordHash: string,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      const result = await client.query(
        `UPDATE identity.users SET password_hash = $3, updated_at = now()
          WHERE id = $1 AND password_hash = $2 AND status = 'ACTIVE'`,
        [userId, expectedPasswordHash, passwordHash],
      );
      if (result.rowCount !== 1) return false;
      await client.query(
        `UPDATE identity.auth_sessions SET revoked_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return true;
    });
  }

  deleteAccount(
    userId: string,
    expectedPasswordHash: string | null,
  ): Promise<AccountDeletionResult> {
    return this.database.runAsService(async (client) => {
      // Confere antes de apagar qualquer coisa: se a conta mudou, nada é tocado.
      const current = await client.query(
        `SELECT 1 FROM identity.users
          WHERE id = $1 AND password_hash IS NOT DISTINCT FROM $2
          FOR UPDATE`,
        [userId, expectedPasswordHash],
      );
      if (current.rowCount !== 1) return { deleted: false, orphanedFiles: [] };

      // Organizações só dessa conta saem com ela; as compartilhadas passam para
      // outro membro. As chaves `created_by` e as do agente são RESTRICT.
      await client.query(
        `CREATE TEMP TABLE _solo_orgs ON COMMIT DROP AS
           SELECT o.id FROM identity.organizations o
            WHERE o.created_by = $1
              AND NOT EXISTS (
                SELECT 1 FROM identity.organization_members m
                 WHERE m.organization_id = o.id AND m.user_id <> $1)`,
        [userId],
      );
      await client.query(
        'DELETE FROM agent.tool_executions WHERE user_id = $1 OR organization_id IN (SELECT id FROM _solo_orgs)',
        [userId],
      );
      await client.query(
        'DELETE FROM agent.memories WHERE owner_user_id = $1 OR organization_id IN (SELECT id FROM _solo_orgs)',
        [userId],
      );
      const documents = await client.query<{
        storage_key: string;
        rag_document_id: string | null;
      }>(
        `DELETE FROM agent.documents
          WHERE owner_user_id = $1 OR organization_id IN (SELECT id FROM _solo_orgs)
          RETURNING storage_key, rag_document_id`,
        [userId],
      );
      await client.query(
        'DELETE FROM ai.conversations WHERE organization_id IN (SELECT id FROM _solo_orgs)',
      );
      await client.query(
        'DELETE FROM identity.organizations WHERE id IN (SELECT id FROM _solo_orgs)',
      );
      await client.query(
        `UPDATE identity.organizations o
            SET created_by = (
              SELECT m.user_id FROM identity.organization_members m
               WHERE m.organization_id = o.id AND m.user_id <> $1
               ORDER BY (m.role = 'OWNER') DESC, m.joined_at
               LIMIT 1)
          WHERE o.created_by = $1`,
        [userId],
      );

      // Tickets de suporte abertos com o e-mail da conta (a política só deixa apagar os dela).
      await client.query(
        `DELETE FROM platform.support_tickets
          WHERE lower(requester_email) = (SELECT lower(email) FROM identity.users WHERE id = $1)`,
        [userId],
      );
      const deleted = await client.query(
        `DELETE FROM identity.users WHERE id = $1`,
        [userId],
      );
      // A auditoria guarda e-mail e hash da senha (inclusive o registro desta exclusão).
      await client.query('SELECT platform.purge_user_audit($1)', [userId]);
      return {
        deleted: deleted.rowCount === 1,
        orphanedFiles: documents.rows.map((row) => ({
          storageKey: row.storage_key,
          ragDocumentId: row.rag_document_id,
        })),
      };
    });
  }

  isEmailBanned(emailHash: string): Promise<boolean> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        'SELECT 1 FROM identity.banned_emails WHERE email_hash = $1',
        [emailHash],
      );
      return result.rowCount === 1;
    });
  }

  verifyEmail(tokenHash: string): Promise<AuthAccount | null> {
    return this.database.runAsService(async (client) => {
      const used = await client.query<{ user_id: string }>(
        `UPDATE identity.email_verification_tokens t
            SET used_at = now()
          WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.expires_at > now()
          RETURNING t.user_id`,
        [tokenHash],
      );
      const userId = used.rows[0]?.user_id;
      if (!userId) return null;
      // Conta já ativa (verificação depois do primeiro login) só ganha a data.
      await client.query(
        `UPDATE identity.users
            SET status = CASE WHEN status = 'PENDING' THEN 'ACTIVE'::identity.user_status ELSE status END,
                email_verified_at = COALESCE(email_verified_at, now()),
                updated_at = now()
          WHERE id = $1 AND status IN ('PENDING', 'ACTIVE')`,
        [userId],
      );
      return this.findBy(client, 'u.id = $1 AND u.deleted_at IS NULL', [
        userId,
      ]);
    });
  }

  createVerificationToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    return this.database.runAsService(async (client) => {
      // Só o link mais novo vale: os anteriores deixam de funcionar.
      await client.query(
        `UPDATE identity.email_verification_tokens
            SET used_at = now()
          WHERE user_id = $1 AND used_at IS NULL`,
        [input.userId],
      );
      await client.query(
        `INSERT INTO identity.email_verification_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [input.userId, input.tokenHash, input.expiresAt],
      );
    });
  }

  createPasswordResetToken(input: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void> {
    return this.database.runAsService(async (client) => {
      // Só o link mais novo vale.
      await client.query(
        `UPDATE identity.password_reset_tokens
            SET used_at = now()
          WHERE user_id = $1 AND used_at IS NULL`,
        [input.userId],
      );
      await client.query(
        `INSERT INTO identity.password_reset_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [input.userId, input.tokenHash, input.expiresAt],
      );
    });
  }

  passwordResetStats(
    userId: string,
  ): Promise<{ lastSentAt: Date | null; sentLast24h: number }> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        last_sent: Date | string | null;
        sent: string | number;
      }>(
        `SELECT max(created_at) AS last_sent,
                count(*) FILTER (WHERE created_at > now() - interval '24 hours') AS sent
           FROM identity.password_reset_tokens
          WHERE user_id = $1`,
        [userId],
      );
      const row = result.rows[0];
      return {
        lastSentAt: row?.last_sent ? new Date(row.last_sent) : null,
        sentLast24h: Number(row?.sent ?? 0),
      };
    });
  }

  resetPassword(
    tokenHash: string,
    passwordHash: string,
  ): Promise<{ userId: string } | null> {
    return this.database.runAsService(async (client) => {
      // FOR UPDATE trava o token: dois cliques ao mesmo tempo não trocam a senha duas vezes.
      // A troca vem antes de gastar o token: se a conta não pode trocar, o link continua intacto.
      const updated = await client.query<{ id: string }>(
        `WITH t AS (
           SELECT user_id FROM identity.password_reset_tokens
            WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
              FOR UPDATE
         )
         UPDATE identity.users u SET password_hash = $2, updated_at = now()
           FROM t
          WHERE u.id = t.user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
            AND u.password_hash IS NOT NULL
        RETURNING u.id`,
        [tokenHash, passwordHash],
      );
      const userId = updated.rows[0]?.id;
      if (!userId) return null;
      await client.query(
        `UPDATE identity.password_reset_tokens SET used_at = now()
          WHERE user_id = $1 AND used_at IS NULL`,
        [userId],
      );
      await client.query(
        `UPDATE identity.auth_sessions SET revoked_at = now()
          WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return { userId };
    });
  }

  verificationEmailStats(
    userId: string,
  ): Promise<{ lastSentAt: Date | null; sentLast24h: number }> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        last_sent: Date | string | null;
        sent: string | number;
      }>(
        `SELECT max(created_at) AS last_sent,
                count(*) FILTER (WHERE created_at > now() - interval '24 hours') AS sent
           FROM identity.email_verification_tokens
          WHERE user_id = $1`,
        [userId],
      );
      const row = result.rows[0];
      return {
        lastSentAt: row?.last_sent ? new Date(row.last_sent) : null,
        sentLast24h: Number(row?.sent ?? 0),
      };
    });
  }

  enrollBeta(input: {
    userId: string;
    plan: SubscriptionPlan;
    enrolledAt: Date;
    expiresAt: Date;
  }): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `INSERT INTO identity.beta_enrollments (user_id, plan, enrolled_at, expires_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO NOTHING`,
        [input.userId, input.plan, input.enrolledAt, input.expiresAt],
      );
    });
  }

  suspendAccount(userId: string, reason: string): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `UPDATE identity.users SET status = 'SUSPENDED', updated_at = now()
          WHERE id = $1 AND status = 'ACTIVE'`,
        [userId],
      );
      await client.query(
        `UPDATE identity.auth_sessions SET revoked_at = COALESCE(revoked_at, now())
          WHERE user_id = $1`,
        [userId],
      );
      await client.query(
        `INSERT INTO identity.account_bans (user_id, reason) VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, reason.slice(0, 200)],
      );
      // O banimento precisa sobreviver à exclusão da conta (BR-AUTH-007).
      const owner = await client.query<{ email: string }>(
        'SELECT email FROM identity.users WHERE id = $1',
        [userId],
      );
      if (owner.rows[0]) {
        await client.query(
          `INSERT INTO identity.banned_emails (email_hash) VALUES ($1)
           ON CONFLICT (email_hash) DO NOTHING`,
          [bannedEmailKey(owner.rows[0].email)],
        );
      }
    });
  }

  markBetaWelcomeSeen(userId: string): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `UPDATE identity.beta_enrollments
            SET welcome_seen_at = COALESCE(welcome_seen_at, now())
          WHERE user_id = $1`,
        [userId],
      );
    });
  }

  closedBetaAdmission(
    email: string,
    inviteTokenHash: string | null,
  ): Promise<{
    gateEnabled: boolean;
    openInvite: boolean;
    inviteTokenMatches: boolean;
  }> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        gate_enabled: boolean | null;
        open_invite: boolean;
        token_matches: boolean;
      }>(
        `SELECT (SELECT enabled FROM platform.closed_beta_gate) AS gate_enabled,
                EXISTS (SELECT 1 FROM identity.closed_beta_invites
                         WHERE email = lower($1) AND ended_at IS NULL) AS open_invite,
                EXISTS (SELECT 1 FROM identity.closed_beta_invites
                         WHERE email = lower($1) AND ended_at IS NULL
                           AND token_hash = $2) AS token_matches`,
        [email, inviteTokenHash],
      );
      const row = result.rows[0];
      return {
        gateEnabled: row?.gate_enabled === true,
        openInvite: row?.open_invite === true,
        inviteTokenMatches: row?.token_matches === true,
      };
    });
  }

  markClosedBetaWelcomeSeen(userId: string): Promise<void> {
    return this.database.runAsService(async (client) => {
      await client.query(
        `UPDATE identity.closed_beta_invites
            SET welcome_seen_at = COALESCE(welcome_seen_at, now())
          WHERE ended_at IS NULL
            AND email = (SELECT lower(email) FROM identity.users WHERE id = $1)`,
        [userId],
      );
    });
  }

  private async findBy(
    client: RawSqlClient,
    predicate: string,
    values: unknown[],
  ): Promise<AuthAccount | null> {
    const result = await client.query<AccountRow>(
      `${ACCOUNT_SELECT} WHERE ${predicate} LIMIT 1`,
      values,
    );
    const row = result.rows[0];
    return row ? mapAccount(row) : null;
  }
}

function personalOrganizationName(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ').slice(0, 100);
  return `${normalized || 'Estudante'} — pessoal`;
}

function mapAccount(row: AccountRow): AuthAccount {
  const closedBeta = isClosedBetaMember({
    emailVerified: row.email_verified_at != null,
    openInvite: row.closed_beta_invite != null,
  });
  const enrollment: BetaEnrollment | null =
    row.beta_plan && row.beta_enrolled_at && row.beta_expires_at
      ? {
          plan: row.beta_plan,
          enrolledAt: new Date(row.beta_enrolled_at),
          expiresAt: new Date(row.beta_expires_at),
        }
      : null;
  const panelAreas = panelAreasOf(
    {
      role: row.role,
      status: row.status,
      emailVerifiedAt: toIso(row.email_verified_at),
    },
    row.panel_areas ?? [],
  );
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    plan: planWithClosedBeta(
      effectivePlan(row.plan, enrollment, new Date()),
      closedBeta,
    ),
    status: row.status,
    emailVerifiedAt: toIso(row.email_verified_at),
    name: row.display_name,
    birthDate: toDateOnly(row.birth_date),
    timezone: row.timezone,
    username: row.username ?? 'student',
    discriminator: row.discriminator ?? '0000',
    avatarUrl: row.avatar_url,
    coverUrl: row.cover_url,
    termsVersion: row.terms_version,
    termsAcceptedAt: toIso(row.terms_accepted_at),
    beta: enrollment
      ? {
          enrolledAt: enrollment.enrolledAt.toISOString(),
          expiresAt: enrollment.expiresAt.toISOString(),
          plan: enrollment.plan,
          welcomeSeen: row.beta_welcome_seen_at !== null,
        }
      : null,
    closedBeta: closedBeta
      ? { welcomeSeen: row.closed_beta_welcome_seen_at !== null }
      : null,
    panelAreas,
    closedBetaLocked: closedBetaLocksOut({
      gateEnabled: row.closed_beta_gate === true,
      openInvite: row.closed_beta_invite != null,
      role: row.role,
      panelAreas,
    }),
    mfaEnabled: row.mfa_enabled === true,
  };
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function toDateOnly(value: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function mapConflict(error: unknown): unknown {
  const conflict = databaseConflict(error);
  if (!conflict) return error;
  const constraint = conflict.constraint ?? '';
  if (constraint.includes('users_email')) {
    return new AccountConflictError('email', 'email already registered');
  }
  if (constraint.includes('username_tag')) {
    return new AccountConflictError('username', 'username tag already exists');
  }
  if (constraint.includes('external_identities')) {
    return new AccountConflictError(
      'externalIdentity',
      'external identity already linked',
    );
  }
  return new AccountConflictError('unknown');
}

function databaseConflict(
  error: unknown,
): { code: string; constraint?: string } | null {
  if (isPostgresError(error) && error.code === '23505') return error;
  if (typeof error !== 'object' || error === null) return null;
  const wrapped = error as Record<string, unknown>;
  for (const property of ['original', 'parent'] as const) {
    if (property in wrapped) {
      const cause = wrapped[property];
      if (isPostgresError(cause) && cause.code === '23505') return cause;
    }
  }
  return null;
}

function isPostgresError(
  error: unknown,
): error is { code: string; constraint?: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  );
}
