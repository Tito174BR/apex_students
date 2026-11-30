import { describe, expect, it, vi } from 'vitest';
import {
  LOCKOUT_THRESHOLD,
  MFA_MAX_ATTEMPTS,
  totpCode,
  totpStep,
} from '../../core/identity/mfa.js';
import type { AccountNotifier } from '../../core/ports/account-notifier.js';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type {
  MfaChallenge,
  MfaRepository,
  StoredTotp,
} from '../../core/ports/mfa-repository.js';
import type { PasskeyVerifier } from '../../core/ports/passkey-verifier.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { MfaService } from './mfa.service.js';

const NOW = new Date('2026-11-16T12:00:00Z');

const student = {
  id: 'u1',
  email: 'ana@example.com',
  name: 'Ana',
  panelAreas: [],
  mfaEnabled: true,
} as unknown as AuthAccount;
const staff = { ...student, panelAreas: ['users'] } as unknown as AuthAccount;

/** Banco em memória com o mesmo contrato do repositório PostgreSQL. */
function fakeRepository() {
  const state = {
    totp: null as StoredTotp | null,
    passkeys: [] as string[],
    recovery: new Set<string>(),
    challenges: new Map<
      string,
      MfaChallenge & { tokenHash: string; consumed: boolean }
    >(),
    failures: 0,
    lockedUntil: null as Date | null,
  };
  const repo: MfaRepository = {
    summary: async () => ({
      factors: [
        ...(state.totp?.confirmed
          ? [
              {
                id: 't',
                kind: 'TOTP' as const,
                label: 'app',
                rpId: null,
                createdAt: '',
                lastUsedAt: null,
              },
            ]
          : []),
        ...state.passkeys.map((rpId, i) => ({
          id: `p${i}`,
          kind: 'PASSKEY' as const,
          label: 'chave',
          rpId,
          createdAt: '',
          lastUsedAt: null,
        })),
      ],
      recoveryCodesLeft: state.recovery.size,
    }),
    findTotp: async () => state.totp,
    passkeys: async () => [],
    createChallenge: async (input) => {
      state.challenges.set(input.tokenHash, {
        id: input.tokenHash,
        tokenHash: input.tokenHash,
        userId: input.userId,
        purpose: input.purpose,
        webauthnChallenge: input.webauthnChallenge ?? null,
        emailCodeHash: null,
        emailCodeSentAt: null,
        emailCodesSent: 0,
        attempts: 0,
        ipAddress: null,
        userAgent: null,
        consumed: false,
      });
    },
    findChallenge: async (hash, purpose) => {
      const c = state.challenges.get(hash);
      return c && !c.consumed && c.purpose === purpose ? c : null;
    },
    setWebauthnChallenge: async () => {},
    setEmailCode: async (id, hash) => {
      const c = state.challenges.get(id)!;
      c.emailCodeHash = hash;
      c.emailCodeSentAt = NOW;
      c.emailCodesSent += 1;
    },
    addChallengeAttempt: async (id) => ++state.challenges.get(id)!.attempts,
    consumeChallenge: async (id) => {
      const c = state.challenges.get(id)!;
      if (c.consumed) return false;
      c.consumed = true;
      return true;
    },
    savePendingTotp: async (_u, _l, secretEnc) => {
      if (state.totp?.confirmed) return false;
      state.totp = { id: 't', secretEnc, lastStep: null, confirmed: false };
      return true;
    },
    confirmTotp: async (_u, step) => {
      state.totp = { ...state.totp!, confirmed: true, lastStep: step };
      return true;
    },
    useTotpStep: async (_id, step) => {
      if (state.totp!.lastStep !== null && step <= state.totp!.lastStep)
        return false;
      state.totp!.lastStep = step;
      return true;
    },
    addPasskey: async (input) => {
      state.passkeys.push(input.rpId);
    },
    usePasskey: async () => {},
    removeFactor: async () => {
      const strong = (state.totp?.confirmed ? 1 : 0) + state.passkeys.length;
      state.totp = null;
      if (strong - 1 === 0) state.recovery.clear();
      return true;
    },
    replaceRecoveryCodes: async (_u, hashes) => {
      state.recovery = new Set(hashes);
    },
    useRecoveryCode: async (_u, hash) => state.recovery.delete(hash),
    lockedUntil: async () =>
      state.lockedUntil && state.lockedUntil > NOW ? state.lockedUntil : null,
    recordFailure: async () => ++state.failures,
    lock: async (_u, until) => {
      state.lockedUntil = until;
      state.failures = 0;
    },
    clearFailures: async () => {
      state.failures = 0;
    },
  };
  return { repo, state };
}

function setup() {
  const { repo, state } = fakeRepository();
  let next = 0;
  const tokens = {
    createOpaqueToken: () => `token-${++next}`,
    hashOpaqueToken: (value: string) => `hash:${value}`,
  } as unknown as TokenService;
  const notifier = {
    sendMfaCode: vi.fn().mockResolvedValue(undefined),
    sendSecurityAlert: vi.fn().mockResolvedValue(undefined),
  } as unknown as AccountNotifier;
  const sessions = {
    markSessionMfaVerified: vi.fn().mockResolvedValue(undefined),
  };
  const secretBox = {
    seal: (v: string) => `sealed:${v}`,
    open: (v: string) => v.slice(7),
  };
  const service = new MfaService(
    repo,
    sessions,
    tokens,
    {} as PasskeyVerifier,
    secretBox,
    notifier,
    ['http://localhost:5173', 'https://app.example'],
    () => NOW,
  );
  return { service, state, notifier, sessions };
}

async function enrollTotp(ctx: ReturnType<typeof setup>, account = student) {
  const { secret } = await ctx.service.startTotp(account, undefined);
  const result = await ctx.service.confirmTotp(
    account,
    's1',
    totpCode(secret, totpStep(NOW.getTime()) - 1),
  );
  return { secret, ...result };
}

describe('MfaService', () => {
  it('primeiro fator gera 10 códigos de recuperação e verifica a sessão atual', async () => {
    const ctx = setup();
    const { recoveryCodes, secret } = await enrollTotp(ctx);
    expect(recoveryCodes).toHaveLength(10);
    expect(ctx.sessions.markSessionMfaVerified).toHaveBeenCalledWith(
      'u1',
      's1',
    );
    expect(ctx.state.totp?.secretEnc).toBe(`sealed:${secret}`);
  });

  it('o mesmo código TOTP não abre duas sessões', async () => {
    const ctx = setup();
    const { secret } = await enrollTotp(ctx);
    const code = totpCode(secret, totpStep(NOW.getTime()));
    const first = await ctx.service.openLoginChallenge(student, {});
    await ctx.service.verifyLogin(
      student,
      { challengeToken: first.challengeToken, method: 'totp', code },
      undefined,
    );
    const second = await ctx.service.openLoginChallenge(student, {});
    await expect(
      ctx.service.verifyLogin(
        student,
        { challengeToken: second.challengeToken, method: 'totp', code },
        undefined,
      ),
    ).rejects.toMatchObject({ code: 'MFA_CODE_INVALID' });
  });

  it(`desafio morre na ${MFA_MAX_ATTEMPTS}ª tentativa errada`, async () => {
    const ctx = setup();
    await enrollTotp(ctx);
    const { challengeToken } = await ctx.service.openLoginChallenge(
      student,
      {},
    );
    for (let i = 0; i < MFA_MAX_ATTEMPTS; i++) {
      await expect(
        ctx.service.verifyLogin(
          student,
          { challengeToken, method: 'totp', code: '000000' },
          undefined,
        ),
      ).rejects.toMatchObject({ code: 'MFA_CODE_INVALID' });
    }
    await expect(
      ctx.service.verifyLogin(
        student,
        { challengeToken, method: 'totp', code: '000000' },
        undefined,
      ),
    ).rejects.toMatchObject({ code: 'MFA_CHALLENGE_INVALID' });
  });

  it('trava a conta na décima falha e avisa por e-mail', async () => {
    const ctx = setup();
    for (let i = 0; i < LOCKOUT_THRESHOLD; i++)
      await ctx.service.recordFailure(student);
    await expect(ctx.service.assertNotLocked('u1')).rejects.toMatchObject({
      code: 'ACCOUNT_LOCKED',
    });
    expect(ctx.notifier.sendSecurityAlert).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'ACCOUNT_LOCKED' }),
    );
  });

  it('código de recuperação vale uma vez só', async () => {
    const ctx = setup();
    const { recoveryCodes } = await enrollTotp(ctx);
    const code = recoveryCodes![0].toLowerCase().replace('-', '');
    const first = await ctx.service.openLoginChallenge(student, {});
    await ctx.service.verifyLogin(
      student,
      { challengeToken: first.challengeToken, method: 'recovery', code },
      undefined,
    );
    const second = await ctx.service.openLoginChallenge(student, {});
    await expect(
      ctx.service.verifyLogin(
        student,
        { challengeToken: second.challengeToken, method: 'recovery', code },
        undefined,
      ),
    ).rejects.toMatchObject({ code: 'MFA_CODE_INVALID' });
  });

  it('equipe e aluno com MFA ativo podem receber código por e-mail', async () => {
    const ctx = setup();
    await enrollTotp(ctx, staff);
    const challenge = await ctx.service.openLoginChallenge(staff, {});
    expect(challenge.methods).toContain('email');
    await ctx.service.sendEmailCode(staff, challenge.challengeToken);
    expect(ctx.notifier.sendMfaCode).toHaveBeenCalledOnce();
  });

  it('equipe também desativa o MFA removendo o último fator, e perde os códigos', async () => {
    const ctx = setup();
    await enrollTotp(ctx, staff);
    await ctx.service.removeFactor(staff, 't');
    expect(ctx.state.recovery.size).toBe(0);
    expect((await ctx.service.status(staff)).required).toBe(false);
  });

  it('desafio de outra conta não serve', async () => {
    const ctx = setup();
    await enrollTotp(ctx);
    const { challengeToken } = await ctx.service.openLoginChallenge(
      student,
      {},
    );
    const other = { ...student, id: 'u2' } as AuthAccount;
    await expect(
      ctx.service.verifyLogin(
        other,
        { challengeToken, method: 'totp', code: '123456' },
        undefined,
      ),
    ).rejects.toMatchObject({ code: 'MFA_CHALLENGE_INVALID' });
  });

  it('passkey de outro domínio no mesmo banco não aparece no login deste domínio', async () => {
    const ctx = setup();
    ctx.state.passkeys.push('localhost');
    const prod = await ctx.service.openLoginChallenge(student, {
      origin: 'https://app.example',
    });
    expect(prod.methods).not.toContain('passkey');
    expect(prod.methods).toContain('email');
    const local = await ctx.service.openLoginChallenge(student, {
      origin: 'http://localhost:5173',
    });
    expect(local.methods).toContain('passkey');
  });

  it('passkey só em origem do CORS', async () => {
    const ctx = setup();
    await expect(
      ctx.service.passkeyRegistrationOptions(student, 'https://evil.example'),
    ).rejects.toMatchObject({ code: 'MFA_ORIGIN_NOT_ALLOWED' });
  });
});
