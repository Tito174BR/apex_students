import { afterEach } from 'vitest';
import type {
  AuthAccount,
  AuthRepository,
} from '../../core/ports/auth-repository.js';
import { AccountConflictError } from '../../core/ports/auth-repository.js';
import type { PasswordHasher } from '../../core/ports/password-hasher.js';
import type { TokenService } from '../../core/ports/token-service.js';
import type { AuthConfig } from '../../platform/config/auth-config.js';
import { AuthService, AuthServiceError } from './auth.service.js';

const account: AuthAccount = {
  id: 'b3fe2342-8a38-4ac4-ae98-72ece29f5c15',
  email: 'ana@example.com',
  passwordHash: '$argon2id$hash',
  role: 'STUDENT',
  status: 'ACTIVE',
  emailVerifiedAt: '2026-10-15T00:00:00.000Z',
  name: 'Ana',
  birthDate: '2000-01-01',
  timezone: 'America/Sao_Paulo',
  username: 'ana',
  discriminator: '1234',
  avatarUrl: null,
  coverUrl: null,
  termsVersion: 'v1',
  termsAcceptedAt: '2026-10-15T00:00:00.000Z',
  plan: 'free',
  beta: null,
  closedBeta: null,
  panelAreas: [],
  closedBetaLocked: false,
  mfaEnabled: false,
};

function repository(overrides: Partial<AuthRepository> = {}): AuthRepository {
  return {
    currentTermsVersion: vi.fn().mockResolvedValue(null),
    createPasswordAccount: vi.fn().mockResolvedValue(account),
    findByEmail: vi.fn().mockResolvedValue(account),
    findByIdForUser: vi.fn().mockResolvedValue(account),
    findByActiveSessionForUser: vi.fn().mockResolvedValue(account),
    findByExternalIdentity: vi.fn().mockResolvedValue(null),
    updateProfile: vi.fn().mockResolvedValue(account),
    linkExternalIdentity: vi.fn().mockResolvedValue(undefined),
    createSession: vi.fn().mockResolvedValue('session-1'),
    markSessionMfaVerified: vi.fn().mockResolvedValue(undefined),
    revokeOtherSessions: vi.fn().mockResolvedValue(0),
    hasSessionFromAgent: vi.fn().mockResolvedValue(true),
    rotateSession: vi
      .fn()
      .mockResolvedValue({ account, sessionId: 'session-1', rotated: true }),
    revokeSession: vi.fn().mockResolvedValue(undefined),
    revokeAllSessions: vi.fn().mockResolvedValue(undefined),
    purgeExpiredSessions: vi.fn().mockResolvedValue(0),
    updatePassword: vi.fn().mockResolvedValue(true),
    deleteAccount: vi
      .fn()
      .mockResolvedValue({ deleted: true, orphanedFiles: [] }),
    isEmailBanned: vi.fn().mockResolvedValue(false),
    verifyEmail: vi.fn().mockResolvedValue(account),
    suspendAccount: vi.fn().mockResolvedValue(undefined),
    enrollBeta: vi.fn().mockResolvedValue(undefined),
    markBetaWelcomeSeen: vi.fn().mockResolvedValue(undefined),
    markClosedBetaWelcomeSeen: vi.fn().mockResolvedValue(undefined),
    closedBetaAdmission: vi.fn().mockResolvedValue({
      gateEnabled: false,
      openInvite: false,
      inviteTokenMatches: false,
    }),
    createVerificationToken: vi.fn().mockResolvedValue(undefined),
    createPasswordResetToken: vi.fn().mockResolvedValue(undefined),
    passwordResetStats: vi
      .fn()
      .mockResolvedValue({ lastSentAt: null, sentLast24h: 0 }),
    resetPassword: vi.fn().mockResolvedValue({ userId: 'user-1' }),
    verificationEmailStats: vi
      .fn()
      .mockResolvedValue({ lastSentAt: null, sentLast24h: 0 }),
    ...overrides,
  };
}

function hasher(overrides: Partial<PasswordHasher> = {}): PasswordHasher {
  return {
    hash: vi.fn().mockResolvedValue('$argon2id$hash'),
    verify: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function tokens(overrides: Partial<TokenService> = {}): TokenService {
  return {
    signAccessToken: vi.fn().mockReturnValue('access'),
    verifyAccessToken: vi.fn(),
    signGoogleOnboardingToken: vi.fn().mockReturnValue('google-onboarding'),
    verifyGoogleOnboardingToken: vi.fn().mockReturnValue({
      subject: 'google-1',
      email: 'ana@example.com',
    }),
    createOpaqueToken: vi.fn().mockReturnValue('opaque-refresh-token'),
    hashOpaqueToken: vi.fn((value: string) => `hash:${value}`),
    ...overrides,
  };
}

function config(overrides: Partial<AuthConfig> = {}): AuthConfig {
  return {
    hcaptchaSecretKey: undefined,
    googleClientId: undefined,
    jwtSecret: 'x'.repeat(32),
    jwtIssuer: 'test',
    jwtAudience: 'test',
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 30,
    googleOnboardingTtlSeconds: 600,
    realtimeTicketTtlSeconds: 30,
    termsVersion: 'v1',
    secureCookies: false,
    skipCaptchaOnLocalhost: false,
    requireEmailVerification: false,
    webauthnOrigins: [],
    ...overrides,
  };
}

describe('AuthService', () => {
  it('valida e persiste nome e identificador do perfil', async () => {
    const updated = {
      ...account,
      name: 'Ana Beatriz',
      username: 'ana_beatriz',
    };
    const updateProfile = vi.fn().mockResolvedValue(updated);
    const service = new AuthService(
      repository({ updateProfile }),
      hasher(),
      tokens(),
      null,
      config(),
    );

    await expect(
      service.updateProfile(account.id, {
        name: '  Ana Beatriz  ',
        username: 'ANA_BEATRIZ',
        discriminator: '1234',
      }),
    ).resolves.toMatchObject({
      name: 'Ana Beatriz',
      username: 'ana_beatriz',
      discriminator: '1234',
    });
    expect(updateProfile).toHaveBeenCalledWith(account.id, {
      name: 'Ana Beatriz',
      username: 'ana_beatriz',
      discriminator: '1234',
    });
  });

  it('traduz colisão de @usuário#ID em conflito legível', async () => {
    const service = new AuthService(
      repository({
        updateProfile: vi
          .fn()
          .mockRejectedValue(new AccountConflictError('username')),
      }),
      hasher(),
      tokens(),
      null,
      config(),
    );

    await expect(
      service.updateProfile(account.id, {
        username: 'indisponivel',
        discriminator: '1234',
      }),
    ).rejects.toMatchObject({
      code: 'USERNAME_UNAVAILABLE',
      message: 'Este @usuário#ID já está em uso.',
    });
  });

  it('registra a conta com consentimento versionado e cria uma sessão', async () => {
    const createPasswordAccount = vi.fn().mockResolvedValue(account);
    const createSession = vi.fn().mockResolvedValue('session-1');
    const repo = repository({ createPasswordAccount, createSession });
    const signAccessToken = vi.fn().mockReturnValue('access');
    const service = new AuthService(
      repo,
      hasher(),
      tokens({ signAccessToken }),
      null,
      config(),
    );

    const result = await service.register(
      {
        name: ' Ana ',
        email: ' ANA@EXAMPLE.COM ',
        password: 'senha1234',
        passwordConfirmation: 'senha1234',
        birthDate: '2000-01-01',
        acceptedTerms: true,
        termsVersion: 'v1',
      },
      { ipAddress: '127.0.0.1' },
    );

    expect(createPasswordAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'ana@example.com',
        name: 'Ana',
        termsVersion: 'v1',
        status: 'ACTIVE',
      }),
    );
    expect(createSession).toHaveBeenCalled();
    expect(signAccessToken).toHaveBeenCalledWith(
      expect.objectContaining({ sid: 'session-1' }),
    );
    expect(result).toMatchObject({
      accessToken: 'access',
      user: { email: account.email },
    });
  });

  describe('portão do closed beta (BR-BETA-006)', () => {
    const input = {
      name: 'Ana',
      email: 'ana@example.com',
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
      birthDate: '2000-01-01',
      acceptedTerms: true,
      termsVersion: 'v1',
    };

    it('portão ligado sem convite: não cria a conta', async () => {
      const createPasswordAccount = vi.fn();
      const service = new AuthService(
        repository({
          createPasswordAccount,
          closedBetaAdmission: vi.fn().mockResolvedValue({
            gateEnabled: true,
            openInvite: false,
            inviteTokenMatches: false,
          }),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.register(input, { ipAddress: '127.0.0.1' }),
      ).rejects.toMatchObject({ code: 'CLOSED_BETA_INVITE_REQUIRED' });
      expect(createPasswordAccount).not.toHaveBeenCalled();
    });

    // REG-AUTH-007: saber um e-mail convidado bastava para criar a conta dele.
    it('portão ligado com convite mas sem o token do link: não cria a conta', async () => {
      const createPasswordAccount = vi.fn();
      const service = new AuthService(
        repository({
          createPasswordAccount,
          closedBetaAdmission: vi.fn().mockResolvedValue({
            gateEnabled: true,
            openInvite: true,
            inviteTokenMatches: false,
          }),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.register(input, { ipAddress: '127.0.0.1' }),
      ).rejects.toMatchObject({ code: 'CLOSED_BETA_INVITE_REQUIRED' });
      expect(createPasswordAccount).not.toHaveBeenCalled();
    });

    it('portão ligado com o token do convite: confere o hash, cria a conta e envia a confirmação', async () => {
      const createPasswordAccount = vi.fn().mockResolvedValue(account);
      const sendEmailVerification = vi.fn().mockResolvedValue(undefined);
      const closedBetaAdmission = vi.fn().mockResolvedValue({
        gateEnabled: true,
        openInvite: true,
        inviteTokenMatches: true,
      });
      const service = new AuthService(
        repository({ createPasswordAccount, closedBetaAdmission }),
        hasher(),
        tokens(),
        { sendEmailVerification },
        config({ requireEmailVerification: true }),
      );
      await service.register(
        { ...input, closedBetaInviteToken: 'tok' },
        { ipAddress: '127.0.0.1' },
      );
      expect(closedBetaAdmission).toHaveBeenCalledWith(input.email, 'hash:tok');
      expect(createPasswordAccount).toHaveBeenCalledWith(
        expect.objectContaining({ emailVerified: false }),
      );
      // Mesmo e-mail de confirmação do cadastro normal (BR-AUTH-001).
      expect(sendEmailVerification).toHaveBeenCalledWith(
        expect.objectContaining({ email: account.email }),
      );
    });

    it('token que não bate com o convite do e-mail: recusa mesmo com o portão desligado', async () => {
      const createPasswordAccount = vi.fn();
      const service = new AuthService(
        repository({ createPasswordAccount }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.register(
          { ...input, closedBetaInviteToken: 'outro' },
          { ipAddress: '127.0.0.1' },
        ),
      ).rejects.toMatchObject({ code: 'CLOSED_BETA_INVITE_INVALID' });
      expect(createPasswordAccount).not.toHaveBeenCalled();
    });

    it('conta barrada entra para ver a tela, sem começar o beta público', async () => {
      const locked = { ...account, closedBetaLocked: true };
      const enrollBeta = vi.fn();
      const service = new AuthService(
        repository({
          findByEmail: vi.fn().mockResolvedValue(locked),
          enrollBeta,
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      const session = await service.login(
        { email: account.email, password: 'senha1234' },
        { ipAddress: '127.0.0.1' },
      );
      expect(session.user.closedBetaLocked).toBe(true);
      expect(enrollBeta).not.toHaveBeenCalled();
    });
  });

  it('faz verificação Argon2 fictícia quando o e-mail não existe', async () => {
    const verifyAgainstDummy = vi.fn().mockResolvedValue(undefined);
    const passwordHasher = hasher({ verifyAgainstDummy });
    const repo = repository({ findByEmail: vi.fn().mockResolvedValue(null) });
    const service = new AuthService(
      repo,
      passwordHasher,
      tokens(),
      null,
      config(),
    );

    await expect(
      service.login({ email: 'nobody@example.com', password: 'senha1234' }, {}),
    ).rejects.toMatchObject({
      code: 'ACCOUNT_NOT_FOUND',
      message: 'Conta inexistente.',
    });
  });

  it('não vincula Google automaticamente só porque o e-mail coincide', async () => {
    const linkExternalIdentity = vi.fn().mockResolvedValue(undefined);
    const repo = repository({
      findByExternalIdentity: vi.fn().mockResolvedValue(null),
      linkExternalIdentity,
    });
    const service = new AuthService(repo, hasher(), tokens(), null, config());

    await expect(
      service.loginWithGoogle(
        {
          subject: 'google-1',
          email: account.email,
          emailVerified: true,
        },
        {},
      ),
    ).rejects.toMatchObject({ code: 'GOOGLE_LINK_REQUIRED' });
    expect(linkExternalIdentity).not.toHaveBeenCalled();
  });

  it('rotaciona o refresh token sem persistir o token bruto', async () => {
    const rotateSession = vi
      .fn()
      .mockResolvedValue({ account, sessionId: 'session-1', rotated: true });
    const repo = repository({ rotateSession });
    const tokenService = tokens();
    const service = new AuthService(
      repo,
      hasher(),
      tokenService,
      null,
      config(),
    );

    await service.refresh('old-refresh');

    expect(rotateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTokenHash: 'hash:old-refresh',
        nextTokenHash: 'hash:opaque-refresh-token',
      }),
    );
  });

  it('refresh de token já trocado há segundos (outra aba) não devolve novo cookie', async () => {
    const rotateSession = vi
      .fn()
      .mockResolvedValue({ account, sessionId: 'session-1', rotated: false });
    const service = new AuthService(
      repository({ rotateSession }),
      hasher(),
      tokens(),
      null,
      config(),
    );

    const result = await service.refresh('old-refresh');

    expect(result.refreshToken).toBeNull();
    expect(result.accessToken).toBeTruthy();
  });

  it('falha antes de criar a conta quando verificação é obrigatória sem entrega', async () => {
    const createPasswordAccount = vi.fn().mockResolvedValue(account);
    const repo = repository({ createPasswordAccount });
    const service = new AuthService(
      repo,
      hasher(),
      tokens(),
      null,
      config({ requireEmailVerification: true }),
    );

    await expect(
      service.register(
        {
          name: 'Ana',
          email: account.email,
          password: 'senha1234',
          passwordConfirmation: 'senha1234',
          birthDate: '2000-01-01',
          acceptedTerms: true,
          termsVersion: 'v1',
        },
        {},
      ),
    ).rejects.toBeInstanceOf(AuthServiceError);
    expect(createPasswordAccount).not.toHaveBeenCalled();
  });

  it('rejeita troca de senha se o hash mudou entre a verificação e o update', async () => {
    const updatePassword = vi.fn().mockResolvedValue(false);
    const createSession = vi.fn().mockResolvedValue('session-2');
    const repo = repository({ updatePassword, createSession });
    const service = new AuthService(repo, hasher(), tokens(), null, config());

    await expect(
      service.changePassword(
        account.id,
        { currentPassword: 'senha1234', newPassword: 'novaSenha123' },
        {},
      ),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(updatePassword).toHaveBeenCalledWith(
      account.id,
      account.passwordHash,
      '$argon2id$hash',
    );
    expect(createSession).not.toHaveBeenCalled();
  });

  describe('recuperação de senha (BR-AUTH-010)', () => {
    const build = (
      repo: Partial<AuthRepository>,
      sendPasswordReset = vi.fn().mockResolvedValue(undefined),
    ) => ({
      sendPasswordReset,
      service: new AuthService(
        repository(repo),
        hasher(),
        tokens(),
        {
          sendEmailVerification: vi.fn(),
          sendPasswordReset,
          sendPasswordChanged: vi.fn().mockResolvedValue(undefined),
        },
        config(),
      ),
    });

    it('conta ativa com senha recebe o link e o token é guardado só como hash', async () => {
      const createPasswordResetToken = vi.fn().mockResolvedValue(undefined);
      const { service, sendPasswordReset } = build({
        findByEmail: vi.fn().mockResolvedValue(account),
        createPasswordResetToken,
      });
      await service.requestPasswordReset(' Ana@Example.com ');
      expect(createPasswordResetToken).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: account.id,
          tokenHash: 'hash:opaque-refresh-token',
        }),
      );
      expect(sendPasswordReset).toHaveBeenCalledWith({
        email: account.email,
        name: account.name,
        token: 'opaque-refresh-token',
      });
    });

    it.each([
      ['e-mail sem cadastro', null],
      ['conta sem senha (só Google)', { ...account, passwordHash: null }],
      ['conta suspensa', { ...account, status: 'SUSPENDED' as const }],
    ])('%s responde igual e não envia nada', async (_name, found) => {
      const createPasswordResetToken = vi.fn();
      const { service, sendPasswordReset } = build({
        findByEmail: vi.fn().mockResolvedValue(found),
        createPasswordResetToken,
      });
      await expect(
        service.requestPasswordReset('ana@example.com'),
      ).resolves.toBeUndefined();
      expect(createPasswordResetToken).not.toHaveBeenCalled();
      expect(sendPasswordReset).not.toHaveBeenCalled();
    });

    it('pedido dentro do intervalo de 60s é ignorado em silêncio', async () => {
      const { service, sendPasswordReset } = build({
        findByEmail: vi.fn().mockResolvedValue(account),
        passwordResetStats: vi
          .fn()
          .mockResolvedValue({ lastSentAt: new Date(), sentLast24h: 1 }),
      });
      await service.requestPasswordReset(account.email);
      expect(sendPasswordReset).not.toHaveBeenCalled();
    });

    it('não espera o envio para responder (o tempo não revela a conta)', async () => {
      const { service } = build(
        { findByEmail: vi.fn().mockResolvedValue(account) },
        vi.fn().mockReturnValue(new Promise(() => {})),
      );
      await expect(
        service.requestPasswordReset(account.email),
      ).resolves.toBeUndefined();
    });

    it('depois da troca avisa o dono por e-mail; falha no aviso não desfaz a troca', async () => {
      const sendPasswordChanged = vi
        .fn()
        .mockRejectedValue(new Error('smtp fora'));
      const service = new AuthService(
        repository({ findByIdForUser: vi.fn().mockResolvedValue(account) }),
        hasher(),
        tokens(),
        {
          sendEmailVerification: vi.fn(),
          sendPasswordReset: vi.fn(),
          sendPasswordChanged,
        },
        config(),
      );
      await expect(
        service.resetPassword({
          token: 'x'.repeat(30),
          newPassword: 'novaSenha123',
        }),
      ).resolves.toBeUndefined();
      expect(sendPasswordChanged).toHaveBeenCalledWith({
        email: account.email,
        name: account.name,
      });
    });

    it('falha no SMTP não vaza para quem pediu', async () => {
      const { service } = build(
        { findByEmail: vi.fn().mockResolvedValue(account) },
        vi.fn().mockRejectedValue(new Error('smtp fora')),
      );
      await expect(
        service.requestPasswordReset(account.email),
      ).resolves.toBeUndefined();
    });

    it('sem envio de e-mail configurado falha de forma explícita', async () => {
      const service = new AuthService(
        repository(),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.requestPasswordReset(account.email),
      ).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNAVAILABLE' });
    });

    it('redefine pela chave hash do token e valida a senha nova', async () => {
      const resetPassword = vi.fn().mockResolvedValue({ userId: 'user-1' });
      const { service } = build({ resetPassword });
      await service.resetPassword({
        token: 'x'.repeat(30),
        newPassword: 'novaSenha123',
      });
      expect(resetPassword).toHaveBeenCalledWith(
        `hash:${'x'.repeat(30)}`,
        '$argon2id$hash',
      );
      await expect(
        service.resetPassword({ token: 'x'.repeat(30), newPassword: 'curta' }),
      ).rejects.toThrow();
    });

    it('token usado, expirado ou desconhecido responde INVALID_RESET_TOKEN', async () => {
      const { service } = build({
        resetPassword: vi.fn().mockResolvedValue(null),
      });
      await expect(
        service.resetPassword({
          token: 'x'.repeat(30),
          newPassword: 'novaSenha123',
        }),
      ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
    });
  });

  describe('verificação de e-mail depois do primeiro login', () => {
    const registration = {
      name: 'Ana',
      email: account.email,
      password: 'senha1234',
      passwordConfirmation: 'senha1234',
      birthDate: '2000-01-01',
      acceptedTerms: true,
      termsVersion: 'v1',
    };
    const unverified = { ...account, emailVerifiedAt: null };

    it('cria a conta ativa, envia o link e já abre a sessão', async () => {
      const createPasswordAccount = vi.fn().mockResolvedValue(unverified);
      const sendEmailVerification = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({
          createPasswordAccount,
          findByIdForUser: vi.fn().mockResolvedValue(unverified),
        }),
        hasher(),
        tokens(),
        { sendEmailVerification },
        config({ requireEmailVerification: true }),
      );

      const result = await service.register(registration, {});

      expect(createPasswordAccount).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'ACTIVE',
          emailVerified: false,
          verificationTokenHash: 'hash:opaque-refresh-token',
        }),
      );
      expect(sendEmailVerification).toHaveBeenCalledWith({
        email: account.email,
        name: account.name,
        token: 'opaque-refresh-token',
      });
      expect(result).toHaveProperty('accessToken');
      expect(result.user.emailVerified).toBe(false);
    });

    it('falha no envio do e-mail não desfaz o cadastro nem a sessão', async () => {
      const service = new AuthService(
        repository({
          createPasswordAccount: vi.fn().mockResolvedValue(unverified),
        }),
        hasher(),
        tokens(),
        {
          sendEmailVerification: vi
            .fn()
            .mockRejectedValue(new Error('smtp fora')),
        },
        config({ requireEmailVerification: true }),
      );
      await expect(service.register(registration, {})).resolves.toHaveProperty(
        'accessToken',
      );
    });

    it('reenvia um link novo para a conta autenticada', async () => {
      const createVerificationToken = vi.fn().mockResolvedValue(undefined);
      const sendEmailVerification = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({
          findByIdForUser: vi.fn().mockResolvedValue(unverified),
          createVerificationToken,
        }),
        hasher(),
        tokens(),
        { sendEmailVerification },
        config({ requireEmailVerification: true }),
      );

      await expect(service.resendVerification(account.id)).resolves.toEqual({
        sent: true,
      });
      expect(createVerificationToken).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: account.id,
          tokenHash: 'hash:opaque-refresh-token',
        }),
      );
      expect(sendEmailVerification).toHaveBeenCalledTimes(1);
    });

    it('falha no envio do reenvio mantém o link anterior e não gasta o intervalo', async () => {
      const createVerificationToken = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({
          findByIdForUser: vi.fn().mockResolvedValue(unverified),
          createVerificationToken,
        }),
        hasher(),
        tokens(),
        {
          sendEmailVerification: vi
            .fn()
            .mockRejectedValue(new Error('smtp fora')),
        },
        config({ requireEmailVerification: true }),
      );

      await expect(
        service.resendVerification(account.id),
      ).rejects.toMatchObject({ code: 'EMAIL_DELIVERY_UNAVAILABLE' });
      expect(createVerificationToken).not.toHaveBeenCalled();
    });

    it('respeita o intervalo e o limite diário de reenvio', async () => {
      const build = (stats: { lastSentAt: Date | null; sentLast24h: number }) =>
        new AuthService(
          repository({
            findByIdForUser: vi.fn().mockResolvedValue(unverified),
            verificationEmailStats: vi.fn().mockResolvedValue(stats),
          }),
          hasher(),
          tokens(),
          { sendEmailVerification: vi.fn() },
          config({ requireEmailVerification: true }),
        );
      await expect(
        build({ lastSentAt: new Date(), sentLast24h: 1 }).resendVerification(
          account.id,
        ),
      ).rejects.toMatchObject({ code: 'VERIFICATION_RESEND_COOLDOWN' });
      await expect(
        build({ lastSentAt: null, sentLast24h: 5 }).resendVerification(
          account.id,
        ),
      ).rejects.toMatchObject({ code: 'VERIFICATION_RESEND_LIMIT' });
    });

    it('e-mail já confirmado não gera novo envio', async () => {
      const sendEmailVerification = vi.fn();
      const service = new AuthService(
        repository(),
        hasher(),
        tokens(),
        { sendEmailVerification },
        config({ requireEmailVerification: true }),
      );
      await expect(service.resendVerification(account.id)).resolves.toEqual({
        sent: false,
        reason: 'ALREADY_VERIFIED',
      });
      expect(sendEmailVerification).not.toHaveBeenCalled();
    });

    it('sem envio de e-mail configurado não há reenvio', async () => {
      const service = new AuthService(
        repository({ findByIdForUser: vi.fn().mockResolvedValue(unverified) }),
        hasher(),
        tokens(),
        null,
        config({ requireEmailVerification: true }),
      );
      await expect(
        service.resendVerification(account.id),
      ).rejects.toMatchObject({
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
      });
    });
  });

  describe('programa beta', () => {
    const credentials = { email: account.email, password: 'senha1234' };
    const enrolled = {
      ...account,
      plan: 'pro' as const,
      beta: {
        enrolledAt: '2026-10-24T12:00:00.000Z',
        expiresAt: '2027-01-22T12:00:00.000Z',
        plan: 'pro' as const,
        welcomeSeen: false,
      },
    };

    afterEach(() => vi.useRealTimers());

    it('quem faz login até 14/01/2027 entra no beta e recebe o Pro por 90 dias', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-10-24T12:00:00Z'));
      const enrollBeta = vi.fn().mockResolvedValue(undefined);
      const findByIdForUser = vi.fn().mockResolvedValue(enrolled);
      const service = new AuthService(
        repository({ enrollBeta, findByIdForUser }),
        hasher(),
        tokens(),
        null,
        config(),
      );

      const session = await service.login(credentials, {});

      expect(enrollBeta).toHaveBeenCalledWith({
        userId: account.id,
        plan: 'pro',
        enrolledAt: new Date('2026-10-24T12:00:00Z'),
        expiresAt: new Date('2027-01-22T12:00:00Z'),
      });
      expect(session.user.plan).toBe('pro');
      expect(session.user.beta).toEqual({
        active: true,
        expiresAt: '2027-01-22T12:00:00.000Z',
        showWelcome: true,
        plan: 'pro',
      });
    });

    it('depois do prazo ninguém novo entra', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-01-15T03:00:00Z'));
      const enrollBeta = vi.fn();
      const service = new AuthService(
        repository({ enrollBeta }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      const session = await service.login(credentials, {});
      expect(enrollBeta).not.toHaveBeenCalled();
      expect(session.user.beta).toBeNull();
    });

    it('quem já entrou não é inscrito de novo nem ganha outros 90 dias', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-01T12:00:00Z'));
      const enrollBeta = vi.fn();
      const service = new AuthService(
        repository({
          enrollBeta,
          findByEmail: vi.fn().mockResolvedValue(enrolled),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await service.login(credentials, {});
      expect(enrollBeta).not.toHaveBeenCalled();
    });

    it('sessão restaurada pelo refresh também inscreve até o prazo', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));
      const enrollBeta = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({
          enrollBeta,
          findByIdForUser: vi.fn().mockResolvedValue(enrolled),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      const session = await service.refresh('cookie-de-refresh');
      expect(enrollBeta).toHaveBeenCalledTimes(1);
      expect(session.user.plan).toBe('pro');
    });

    it('falha ao registrar a entrada não impede o login', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-10-24T12:00:00Z'));
      const service = new AuthService(
        repository({ enrollBeta: vi.fn().mockRejectedValue(new Error('db')) }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(service.login(credentials, {})).resolves.toHaveProperty(
        'accessToken',
      );
    });

    it('depois dos 90 dias o beta aparece como inativo', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2027-05-01T00:00:00Z'));
      const expired = { ...enrolled, plan: 'free' as const };
      const service = new AuthService(
        repository({ findByEmail: vi.fn().mockResolvedValue(expired) }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      const session = await service.login(credentials, {});
      expect(session.user.beta?.active).toBe(false);
      expect(session.user.plan).toBe('free');
    });

    it('marca a boas-vindas como vista', async () => {
      const markBetaWelcomeSeen = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({ markBetaWelcomeSeen }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await service.markBetaWelcomeSeen(account.id);
      expect(markBetaWelcomeSeen).toHaveBeenCalledWith(account.id);
    });

    it('closed beta: mostra a boas-vindas até ser vista', async () => {
      const member = {
        ...account,
        plan: 'pro' as const,
        closedBeta: { welcomeSeen: false },
      };
      const markClosedBetaWelcomeSeen = vi.fn().mockResolvedValue(undefined);
      const service = new AuthService(
        repository({
          findByEmail: vi.fn().mockResolvedValue(member),
          findByIdForUser: vi.fn().mockResolvedValue(member),
          markClosedBetaWelcomeSeen,
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      const session = await service.login(credentials, {});
      expect(session.user.closedBeta).toEqual({
        showWelcome: true,
        plan: 'pro',
      });
      await service.markClosedBetaWelcomeSeen(account.id);
      expect(markClosedBetaWelcomeSeen).toHaveBeenCalledWith(account.id);
    });
  });

  describe('exclusão de conta', () => {
    it('conta com senha exclui com a senha certa, depois dos ganchos', async () => {
      const order: string[] = [];
      const deleteAccount = vi.fn(async () => {
        order.push('excluir');
        return { deleted: true, orphanedFiles: [] };
      });
      const service = new AuthService(
        repository({ deleteAccount }),
        hasher(),
        tokens(),
        null,
        config(),
        [{ beforeDelete: async () => void order.push('cancelar assinatura') }],
      );
      await service.deleteAccount(account.id, { password: 'senha1234' });
      expect(order).toEqual(['cancelar assinatura', 'excluir']);
      expect(deleteAccount).toHaveBeenCalledWith(
        account.id,
        account.passwordHash,
      );
    });

    it('senha errada não exclui nem chama os ganchos', async () => {
      const beforeDelete = vi.fn();
      const deleteAccount = vi.fn();
      const service = new AuthService(
        repository({ deleteAccount }),
        hasher({ verify: vi.fn().mockResolvedValue(false) }),
        tokens(),
        null,
        config(),
        [{ beforeDelete }],
      );
      await expect(
        service.deleteAccount(account.id, { password: 'errada123' }),
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(beforeDelete).not.toHaveBeenCalled();
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it('conta do Google (sem senha) exclui digitando EXCLUIR', async () => {
      const google = { ...account, passwordHash: null };
      const deleteAccount = vi
        .fn()
        .mockResolvedValue({ deleted: true, orphanedFiles: [] });
      const service = new AuthService(
        repository({
          findByIdForUser: vi.fn().mockResolvedValue(google),
          deleteAccount,
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await service.deleteAccount(account.id, { confirmation: 'EXCLUIR' });
      expect(deleteAccount).toHaveBeenCalledWith(account.id, null);
    });

    it('conta do Google sem a palavra certa não exclui', async () => {
      const google = { ...account, passwordHash: null };
      const deleteAccount = vi.fn();
      const service = new AuthService(
        repository({
          findByIdForUser: vi.fn().mockResolvedValue(google),
          deleteAccount,
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      for (const body of [
        {},
        { confirmation: 'excluir' },
        { password: 'senha1234' },
      ]) {
        await expect(
          service.deleteAccount(account.id, body),
        ).rejects.toMatchObject({
          code: 'DELETE_CONFIRMATION_REQUIRED',
        });
      }
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it('falha ao cancelar a assinatura interrompe a exclusão', async () => {
      const deleteAccount = vi.fn();
      const service = new AuthService(
        repository({ deleteAccount }),
        hasher(),
        tokens(),
        null,
        config(),
        [
          {
            beforeDelete: vi.fn().mockRejectedValue(new Error('gateway fora')),
          },
        ],
      );
      await expect(
        service.deleteAccount(account.id, { password: 'senha1234' }),
      ).rejects.toThrow('gateway fora');
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it('contas da equipe não se excluem sozinhas', async () => {
      const staff = { ...account, role: 'REVIEWER' as const };
      const deleteAccount = vi.fn();
      const service = new AuthService(
        repository({
          findByIdForUser: vi.fn().mockResolvedValue(staff),
          deleteAccount,
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.deleteAccount(account.id, { password: 'senha1234' }),
      ).rejects.toMatchObject({ code: 'ACCOUNT_DELETE_RESTRICTED' });
      expect(deleteAccount).not.toHaveBeenCalled();
    });

    it('se a conta mudou entre a prova e a exclusão, nada é apagado', async () => {
      const service = new AuthService(
        repository({
          deleteAccount: vi
            .fn()
            .mockResolvedValue({ deleted: false, orphanedFiles: [] }),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.deleteAccount(account.id, { password: 'senha1234' }),
      ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    });

    it('quem foi banido não cria outra conta com o mesmo e-mail', async () => {
      const createPasswordAccount = vi.fn();
      const service = new AuthService(
        repository({
          createPasswordAccount,
          isEmailBanned: vi.fn().mockResolvedValue(true),
        }),
        hasher(),
        tokens(),
        null,
        config(),
      );
      await expect(
        service.register(
          {
            name: 'Ana',
            email: account.email,
            password: 'senha1234',
            passwordConfirmation: 'senha1234',
            birthDate: '2000-01-01',
            acceptedTerms: true,
            termsVersion: 'v1',
          },
          {},
        ),
      ).rejects.toMatchObject({ code: 'ACCOUNT_CONFLICT' });
      expect(createPasswordAccount).not.toHaveBeenCalled();
    });
  });
});

describe('AuthService.register: versão vigente dos termos (BR-TERMS-001)', () => {
  it('compara com a versão publicada no painel, não com a do ambiente', async () => {
    const repo = repository({
      currentTermsVersion: vi.fn().mockResolvedValue('terms-2026-11-20'),
    });
    const service = new AuthService(
      repo,
      hasher(),
      tokens(),
      null,
      config({ termsVersion: 'env-version' }),
    );
    await expect(
      service.register(
        {
          name: 'Ana',
          email: 'ana@example.test',
          password: 'senha-forte-123',
          passwordConfirmation: 'senha-forte-123',
          birthDate: '2000-01-01',
          acceptedTerms: true,
          termsVersion: 'env-version',
        },
        { ipAddress: null, userAgent: null } as never,
      ),
    ).rejects.toThrow(/outdated|desatualiz/i);
  });
});

describe('AuthService e o segundo fator (ADR-013)', () => {
  function mfa(overrides: Record<string, unknown> = {}) {
    return {
      assertNotLocked: vi.fn().mockResolvedValue(undefined),
      recordFailure: vi.fn().mockResolvedValue(undefined),
      clearFailures: vi.fn().mockResolvedValue(undefined),
      openLoginChallenge: vi.fn().mockResolvedValue({
        mfaRequired: true,
        challengeToken: 'challenge',
        methods: ['totp'],
      }),
      alert: vi.fn(),
      ...overrides,
    } as unknown as ConstructorParameters<typeof AuthService>[6];
  }

  it('conta com fator recebe o desafio, sem sessão', async () => {
    const repo = repository({
      findByEmail: vi.fn().mockResolvedValue({ ...account, mfaEnabled: true }),
    });
    const service = new AuthService(
      repo,
      hasher(),
      tokens(),
      null,
      config(),
      [],
      mfa(),
    );
    const result = await service.login(
      { email: account.email, password: 'senha-forte-123' },
      {},
    );
    expect(result).toMatchObject({
      mfaRequired: true,
      challengeToken: 'challenge',
    });
    expect(repo.createSession).not.toHaveBeenCalled();
  });

  it('senha certa com fator não zera as falhas: só o fator certo zera (BR-AUTH-013)', async () => {
    const withFactor = mfa();
    const service = new AuthService(
      repository({
        findByEmail: vi
          .fn()
          .mockResolvedValue({ ...account, mfaEnabled: true }),
      }),
      hasher(),
      tokens(),
      null,
      config(),
      [],
      withFactor,
    );
    await service.login(
      { email: account.email, password: 'senha-forte-123' },
      {},
    );
    expect(withFactor!.clearFailures).not.toHaveBeenCalled();

    const noFactor = mfa();
    await new AuthService(
      repository(),
      hasher(),
      tokens(),
      null,
      config(),
      [],
      noFactor,
    ).login({ email: account.email, password: 'senha-forte-123' }, {});
    expect(noFactor!.clearFailures).toHaveBeenCalledWith(account.id);
  });

  it('conta travada não testa a senha; senha errada conta falha', async () => {
    const verify = vi.fn().mockResolvedValue(false);
    const lockedMfa = mfa({
      assertNotLocked: vi
        .fn()
        .mockRejectedValue(new AuthServiceError('ACCOUNT_LOCKED', 'travada')),
    });
    const locked = new AuthService(
      repository(),
      hasher({ verify }),
      tokens(),
      null,
      config(),
      [],
      lockedMfa,
    );
    await expect(
      locked.login({ email: account.email, password: 'senha-forte-123' }, {}),
    ).rejects.toMatchObject({ code: 'ACCOUNT_LOCKED' });
    expect(verify).not.toHaveBeenCalled();

    const open = mfa();
    const service = new AuthService(
      repository(),
      hasher({ verify }),
      tokens(),
      null,
      config(),
      [],
      open,
    );
    await expect(
      service.login({ email: account.email, password: 'senha-forte-123' }, {}),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(open!.recordFailure).toHaveBeenCalled();
  });

  it('equipe sem fator abre sessão não verificada e alerta navegador novo', async () => {
    const staffAccount = {
      ...account,
      panelAreas: ['users'] as AuthAccount['panelAreas'],
    };
    const repo = repository({
      findByEmail: vi.fn().mockResolvedValue(staffAccount),
      hasSessionFromAgent: vi.fn().mockResolvedValue(false),
    });
    const alerts = mfa();
    const service = new AuthService(
      repo,
      hasher(),
      tokens(),
      null,
      config(),
      [],
      alerts,
    );
    await service.login(
      { email: account.email, password: 'senha-forte-123' },
      { userAgent: 'Firefox' },
    );
    expect(repo.createSession).toHaveBeenCalledWith(
      expect.objectContaining({ mfaVerified: false }),
    );
    expect(alerts!.alert).toHaveBeenCalledWith(
      expect.anything(),
      'NEW_LOGIN',
      'Firefox',
    );
  });
});
