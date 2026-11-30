import type {
  MfaChallenge,
  MfaChallengePurpose,
  MfaRepository,
  MfaSummary,
  StoredPasskey,
  StoredTotp,
} from '../../core/ports/mfa-repository.js';
import type { MfaFactorKind } from '../../core/identity/mfa.js';
import { RlsDatabaseContext } from '../../platform/database/rls-database-context.js';

type Stamp = Date | string | null;
const iso = (value: Stamp) => (value ? new Date(value).toISOString() : null);

/**
 * ADR-013. Fluxos sem sessão (login, bloqueio) correm como serviço com o `user_id`
 * explícito; o que a conta faz logada corre com o RLS da própria conta.
 */
export class PostgresMfaRepository implements MfaRepository {
  constructor(private readonly database: RlsDatabaseContext) {}

  summary(userId: string): Promise<MfaSummary> {
    return this.database.runAsService(async (client) => {
      const factors = await client.query<{
        id: string;
        kind: MfaFactorKind;
        label: string;
        rp_id: string | null;
        created_at: Stamp;
        last_used_at: Stamp;
      }>(
        `SELECT id, kind, label, rp_id, created_at, last_used_at
           FROM identity.mfa_factors
          WHERE user_id = $1 AND confirmed_at IS NOT NULL
          ORDER BY created_at`,
        [userId],
      );
      const codes = await client.query<{ left: string | number }>(
        `SELECT count(*) AS left FROM identity.mfa_recovery_codes
          WHERE user_id = $1 AND used_at IS NULL`,
        [userId],
      );
      return {
        factors: factors.rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          label: row.label,
          rpId: row.rp_id,
          createdAt: iso(row.created_at) ?? '',
          lastUsedAt: iso(row.last_used_at),
        })),
        recoveryCodesLeft: Number(codes.rows[0]?.left ?? 0),
      };
    });
  }

  findTotp(userId: string): Promise<StoredTotp | null> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        id: string;
        totp_secret_enc: string;
        totp_last_step: string | number | null;
        confirmed_at: Stamp;
      }>(
        `SELECT id, totp_secret_enc, totp_last_step, confirmed_at
           FROM identity.mfa_factors WHERE user_id = $1 AND kind = 'TOTP'`,
        [userId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        secretEnc: row.totp_secret_enc,
        lastStep:
          row.totp_last_step === null ? null : Number(row.totp_last_step),
        confirmed: row.confirmed_at !== null,
      };
    });
  }

  passkeys(userId: string, rpId: string): Promise<StoredPasskey[]> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        id: string;
        credential_id: string;
        public_key: string;
        sign_count: string | number;
        transports: string[] | null;
      }>(
        `SELECT id, credential_id, public_key, sign_count, transports
           FROM identity.mfa_factors
          WHERE user_id = $1 AND kind = 'PASSKEY' AND rp_id = $2
            AND confirmed_at IS NOT NULL
          ORDER BY created_at`,
        [userId, rpId],
      );
      return result.rows.map((row) => ({
        id: row.id,
        credentialId: row.credential_id,
        publicKey: row.public_key,
        signCount: Number(row.sign_count),
        transports: row.transports ?? [],
      }));
    });
  }

  async createChallenge(input: {
    userId: string;
    purpose: MfaChallengePurpose;
    tokenHash: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
    webauthnChallenge?: string;
  }): Promise<void> {
    await this.database.runAsService(async (client) => {
      // Um desafio vivo por propósito: abrir outro aposenta o anterior.
      await client.query(
        `UPDATE identity.mfa_challenges SET consumed_at = now()
          WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL`,
        [input.userId, input.purpose],
      );
      await client.query(
        `INSERT INTO identity.mfa_challenges
           (user_id, purpose, token_hash, expires_at, ip_address, user_agent, webauthn_challenge)
         VALUES ($1, $2, $3, $4, $5::inet, $6, $7)`,
        [
          input.userId,
          input.purpose,
          input.tokenHash,
          input.expiresAt,
          input.ipAddress ?? null,
          input.userAgent?.slice(0, 500) ?? null,
          input.webauthnChallenge ?? null,
        ],
      );
    });
  }

  findChallenge(
    tokenHash: string,
    purpose: MfaChallengePurpose,
  ): Promise<MfaChallenge | null> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{
        id: string;
        user_id: string;
        purpose: MfaChallengePurpose;
        webauthn_challenge: string | null;
        email_code_hash: string | null;
        email_code_sent_at: Stamp;
        email_codes_sent: number;
        attempts: number;
        ip_address: string | null;
        user_agent: string | null;
      }>(
        `SELECT id, user_id, purpose, webauthn_challenge, email_code_hash, email_code_sent_at,
                email_codes_sent, attempts, host(ip_address) AS ip_address, user_agent
           FROM identity.mfa_challenges
          WHERE token_hash = $1 AND purpose = $2
            AND consumed_at IS NULL AND expires_at > now()`,
        [tokenHash, purpose],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        userId: row.user_id,
        purpose: row.purpose,
        webauthnChallenge: row.webauthn_challenge,
        emailCodeHash: row.email_code_hash,
        emailCodeSentAt: row.email_code_sent_at
          ? new Date(row.email_code_sent_at)
          : null,
        emailCodesSent: Number(row.email_codes_sent),
        attempts: Number(row.attempts),
        ipAddress: row.ip_address,
        userAgent: row.user_agent,
      };
    });
  }

  async setWebauthnChallenge(id: string, challenge: string): Promise<void> {
    await this.database.runAsService((client) =>
      client.query(
        `UPDATE identity.mfa_challenges SET webauthn_challenge = $2 WHERE id = $1`,
        [id, challenge],
      ),
    );
  }

  async setEmailCode(id: string, codeHash: string): Promise<void> {
    await this.database.runAsService((client) =>
      client.query(
        `UPDATE identity.mfa_challenges
            SET email_code_hash = $2, email_code_sent_at = now(),
                email_codes_sent = email_codes_sent + 1
          WHERE id = $1`,
        [id, codeHash],
      ),
    );
  }

  addChallengeAttempt(id: string): Promise<number> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{ attempts: number }>(
        `UPDATE identity.mfa_challenges SET attempts = attempts + 1
          WHERE id = $1 RETURNING attempts`,
        [id],
      );
      return Number(result.rows[0]?.attempts ?? Number.MAX_SAFE_INTEGER);
    });
  }

  consumeChallenge(id: string): Promise<boolean> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `UPDATE identity.mfa_challenges SET consumed_at = now()
          WHERE id = $1 AND consumed_at IS NULL AND expires_at > now()
        RETURNING id`,
        [id],
      );
      return result.rows.length === 1;
    });
  }

  savePendingTotp(
    userId: string,
    label: string,
    secretEnc: string,
  ): Promise<boolean> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      const result = await client.query(
        `INSERT INTO identity.mfa_factors (user_id, kind, label, totp_secret_enc)
         VALUES ($1, 'TOTP', $2, $3)
         ON CONFLICT (user_id) WHERE kind = 'TOTP'
         DO UPDATE SET label = EXCLUDED.label, totp_secret_enc = EXCLUDED.totp_secret_enc,
                       totp_last_step = NULL, created_at = now()
           WHERE identity.mfa_factors.confirmed_at IS NULL
        RETURNING id`,
        [userId, label, secretEnc],
      );
      return result.rows.length === 1;
    });
  }

  confirmTotp(userId: string, step: number): Promise<boolean> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      const result = await client.query(
        `UPDATE identity.mfa_factors
            SET confirmed_at = now(), totp_last_step = $2, last_used_at = now()
          WHERE user_id = $1 AND kind = 'TOTP' AND confirmed_at IS NULL
        RETURNING id`,
        [userId, step],
      );
      return result.rows.length === 1;
    });
  }

  useTotpStep(factorId: string, step: number): Promise<boolean> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `UPDATE identity.mfa_factors SET totp_last_step = $2, last_used_at = now()
          WHERE id = $1 AND kind = 'TOTP' AND confirmed_at IS NOT NULL
            AND (totp_last_step IS NULL OR totp_last_step < $2)
        RETURNING id`,
        [factorId, step],
      );
      return result.rows.length === 1;
    });
  }

  async addPasskey(input: {
    userId: string;
    label: string;
    credentialId: string;
    publicKey: string;
    signCount: number;
    rpId: string;
    transports: string[];
  }): Promise<void> {
    await this.database.runAsUser(input.userId, 'STUDENT', (client) =>
      client.query(
        `INSERT INTO identity.mfa_factors
           (user_id, kind, label, credential_id, public_key, sign_count, rp_id, transports, confirmed_at)
         VALUES ($1, 'PASSKEY', $2, $3, $4, $5, $6, $7::text[], now())`,
        [
          input.userId,
          input.label,
          input.credentialId,
          input.publicKey,
          input.signCount,
          input.rpId,
          input.transports,
        ],
      ),
    );
  }

  async usePasskey(factorId: string, signCount: number): Promise<void> {
    await this.database.runAsService((client) =>
      client.query(
        `UPDATE identity.mfa_factors SET sign_count = $2, last_used_at = now()
          WHERE id = $1 AND kind = 'PASSKEY'`,
        [factorId, signCount],
      ),
    );
  }

  removeFactor(userId: string, factorId: string): Promise<boolean> {
    return this.database.runAsUser(userId, 'STUDENT', async (client) => {
      // Trava os fatores da conta: remoções simultâneas veem o mesmo estado dos códigos.
      const rows = await client.query<{ id: string; confirmed: boolean }>(
        `SELECT id, confirmed_at IS NOT NULL AS confirmed
           FROM identity.mfa_factors WHERE user_id = $1 FOR UPDATE`,
        [userId],
      );
      const target = rows.rows.find((row) => row.id === factorId);
      if (!target) return false;
      const strongAfter = rows.rows.filter(
        (row) => row.confirmed && row.id !== factorId,
      ).length;
      await client.query(
        `DELETE FROM identity.mfa_factors WHERE id = $1 AND user_id = $2`,
        [factorId, userId],
      );
      if (strongAfter === 0) {
        await client.query(
          `DELETE FROM identity.mfa_recovery_codes WHERE user_id = $1`,
          [userId],
        );
      }
      return true;
    });
  }

  async replaceRecoveryCodes(
    userId: string,
    codeHashes: string[],
  ): Promise<void> {
    await this.database.runAsUser(userId, 'STUDENT', async (client) => {
      await client.query(
        `DELETE FROM identity.mfa_recovery_codes WHERE user_id = $1`,
        [userId],
      );
      await client.query(
        `INSERT INTO identity.mfa_recovery_codes (user_id, code_hash)
         SELECT $1, unnest($2::text[])`,
        [userId, codeHashes],
      );
    });
  }

  useRecoveryCode(userId: string, codeHash: string): Promise<boolean> {
    return this.database.runAsService(async (client) => {
      const result = await client.query(
        `UPDATE identity.mfa_recovery_codes SET used_at = now()
          WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
        RETURNING id`,
        [userId, codeHash],
      );
      return result.rows.length === 1;
    });
  }

  lockedUntil(userId: string): Promise<Date | null> {
    return this.database.runAsService(async (client) => {
      const result = await client.query<{ locked_until: Stamp }>(
        `SELECT locked_until FROM identity.auth_lockouts
          WHERE user_id = $1 AND locked_until > now()`,
        [userId],
      );
      const until = result.rows[0]?.locked_until;
      return until ? new Date(until) : null;
    });
  }

  recordFailure(userId: string, windowMs: number): Promise<number> {
    return this.database.runAsService(async (client) => {
      // Atômico: falhas simultâneas não se perdem; janela vencida recomeça do 1.
      const result = await client.query<{ failures: number }>(
        `INSERT INTO identity.auth_lockouts (user_id, failures, window_started_at)
         VALUES ($1, 1, now())
         ON CONFLICT (user_id) DO UPDATE SET
           failures = CASE
             WHEN identity.auth_lockouts.window_started_at < now() - ($2::int * interval '1 millisecond')
             THEN 1 ELSE LEAST(identity.auth_lockouts.failures + 1, 32000) END,
           window_started_at = CASE
             WHEN identity.auth_lockouts.window_started_at < now() - ($2::int * interval '1 millisecond')
             THEN now() ELSE identity.auth_lockouts.window_started_at END,
           updated_at = now()
        RETURNING failures`,
        [userId, windowMs],
      );
      return Number(result.rows[0]?.failures ?? 0);
    });
  }

  async lock(userId: string, until: Date): Promise<void> {
    await this.database.runAsService((client) =>
      client.query(
        `UPDATE identity.auth_lockouts
            SET locked_until = $2, failures = 0, window_started_at = now(), updated_at = now()
          WHERE user_id = $1`,
        [userId, until],
      ),
    );
  }

  async clearFailures(userId: string): Promise<void> {
    await this.database.runAsService((client) =>
      client.query(
        `UPDATE identity.auth_lockouts SET failures = 0, locked_until = NULL, updated_at = now()
          WHERE user_id = $1 AND (failures > 0 OR locked_until IS NOT NULL)`,
        [userId],
      ),
    );
  }
}
