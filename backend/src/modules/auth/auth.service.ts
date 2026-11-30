import { Logger } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  AuthInputError,
  normalizeEmail,
  usernameBase,
  validateAccountProfileUpdate,
  validateLogin,
  validatePassword,
  validateRegistration,
  type RegistrationInput,
} from '../../core/identity/auth-policy.js';
import {
  VERIFICATION_TTL_MS,
  decideResend,
} from '../../core/identity/email-verification.js';
import {
  PASSWORD_RESET_TTL_MS,
  canSendPasswordReset,
} from '../../core/identity/password-reset.js';
import {
  BETA_PLAN,
  betaExpiresAt,
  canEnrollInBeta,
} from '../../core/subscription/beta.js';
import {
  CLOSED_BETA_PLAN,
  closedBetaLocksOut,
  registrationInviteProven,
} from '../../core/subscription/closed-beta.js';
import {
  bannedEmailKey,
  canSelfDelete,
  isDeletionConfirmed,
  proofFor,
} from '../../core/identity/account-deletion.js';
import type { AccountDeletionHook } from '../../core/ports/account-deletion-hook.js';
import type { AccountNotifier } from '../../core/ports/account-notifier.js';
import {
  AccountConflictError,
  type AuthAccount,
  type AuthRepository,
  type SessionMetadata,
} from '../../core/ports/auth-repository.js';
import type { PasswordHasher } from '../../core/ports/password-hasher.js';
import type { TokenService } from '../../core/ports/token-service.js';
import type { VerifiedIdentity } from '../../core/ports/identity-provider.js';
import type { AuthConfig } from '../../platform/config/auth-config.js';
import { AuthServiceError } from './auth-errors.js';
import type {
  MfaLoginChallenge,
  MfaService,
  MfaVerifyInput,
} from './mfa.service.js';

export interface AuthUserView {
  id: string;
  email: string;
  emailVerified: boolean;
  emailVerificationPending: boolean;
  name: string;
  birthDate: string | null;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  role: string;
  plan: AuthAccount['plan'];
  hasPassword: boolean;
  /** Programa beta: entrou, qual plano ganhou, até quando vale e se falta mostrar a boas-vindas. */
  beta: {
    active: boolean;
    expiresAt: string;
    showWelcome: boolean;
    plan: AuthAccount['plan'];
  } | null;
  /** Closed beta: participa agora, com qual plano, e se falta mostrar a boas-vindas (sem prazo). */
  closedBeta: { showWelcome: boolean; plan: AuthAccount['plan'] } | null;
  /** Áreas do painel de administração liberadas para a conta (BR-ADMIN-007). */
  panelAreas: AuthAccount['panelAreas'];
  /** Portão do closed beta barra esta conta: a interface mostra a tela de convite (BR-BETA-006). */
  closedBetaLocked: boolean;
  termsVersion: string | null;
  termsAcceptedAt: string | null;
}

export interface AuthSessionResult {
  user: AuthUserView;
  accessToken: string;
  /** `null`: outra aba já renovou; o cookie que ela recebeu continua valendo. */
  refreshToken: string | null;
  expiresIn: number;
}

export interface RequestMetadata extends SessionMetadata {
  /** Origem do navegador: escolhe as passkeys do domínio certo no desafio de login. */
  origin?: string;
}

export { AuthServiceError };

export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly repository: AuthRepository | null,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokenService: TokenService | null,
    private readonly notifier: AccountNotifier | null,
    private readonly config: AuthConfig,
    private readonly deletionHooks: readonly AccountDeletionHook[] = [],
    private readonly mfa: MfaService | null = null,
  ) {}

  async register(
    input: RegistrationInput & {
      googleOnboardingToken?: unknown;
      closedBetaInviteToken?: unknown;
    },
    metadata: RequestMetadata,
  ): Promise<AuthSessionResult> {
    const { repository, tokens } = this.requireInfrastructure();
    // A versão vigente é a publicada no painel; sem nenhuma, vale a do ambiente.
    const registration = validateRegistration(
      input,
      (await repository.currentTermsVersion()) ?? this.config.termsVersion,
    );

    let externalIdentity:
      { provider: 'GOOGLE'; subject: string; email: string } | undefined;
    if (typeof input.googleOnboardingToken === 'string') {
      let onboarding;
      try {
        onboarding = tokens.verifyGoogleOnboardingToken(
          input.googleOnboardingToken,
        );
      } catch {
        throw new AuthServiceError(
          'INVALID_GOOGLE_ONBOARDING',
          'Cadastro do Google inválido ou expirado.',
        );
      }
      if (normalizeEmail(onboarding.email) !== registration.email) {
        throw new AuthServiceError(
          'GOOGLE_EMAIL_MISMATCH',
          'O e-mail do Google não corresponde ao cadastro.',
        );
      }
      externalIdentity = {
        provider: 'GOOGLE',
        subject: onboarding.subject,
        email: registration.email,
      };
    }

    if (
      this.config.requireEmailVerification &&
      !externalIdentity &&
      !this.notifier
    ) {
      throw new AuthServiceError(
        'EMAIL_DELIVERY_UNAVAILABLE',
        'A verificação de e-mail não está configurada.',
      );
    }

    // Quem foi banido não volta criando outra conta com o mesmo e-mail (BR-AUTH-007).
    if (await repository.isEmailBanned(bannedEmailKey(registration.email))) {
      throw new AuthServiceError(
        'ACCOUNT_CONFLICT',
        'Não foi possível criar esta conta.',
      );
    }

    // Portão do closed beta ligado: só cria conta quem prova o convite (BR-BETA-006).
    const inviteToken =
      typeof input.closedBetaInviteToken === 'string' &&
      input.closedBetaInviteToken
        ? input.closedBetaInviteToken
        : null;
    const admission = await repository.closedBetaAdmission(
      registration.email,
      inviteToken ? tokens.hashOpaqueToken(inviteToken) : null,
    );
    if (inviteToken && !admission.inviteTokenMatches) {
      throw new AuthServiceError(
        'CLOSED_BETA_INVITE_INVALID',
        'Link de convite inválido ou encerrado. Peça um novo convite.',
      );
    }
    const openInvite = registrationInviteProven({
      openInvite: admission.openInvite,
      inviteTokenMatches: admission.inviteTokenMatches,
      googleVerified: externalIdentity !== undefined,
    });
    if (
      closedBetaLocksOut({
        gateEnabled: admission.gateEnabled,
        openInvite,
        role: 'STUDENT',
        panelAreas: [],
      })
    ) {
      throw new AuthServiceError(
        'CLOSED_BETA_INVITE_REQUIRED',
        'O APEX está em closed beta: o cadastro é só por convite.',
      );
    }

    const passwordHash = await this.passwordHasher.hash(registration.password);
    const verificationToken =
      this.config.requireEmailVerification && !externalIdentity
        ? tokens.createOpaqueToken()
        : undefined;
    // A conta entra na hora; o que depende do e-mail confirmado é travado por
    // `EmailVerifiedGuard` (BR-AUTH-001), não pelo login.
    const status = 'ACTIVE';
    let account: AuthAccount | null = null;

    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        account = await repository.createPasswordAccount({
          email: registration.email,
          passwordHash,
          name: registration.name,
          birthDate: registration.birthDate,
          username: usernameBase(registration.name),
          discriminator: randomDiscriminator(),
          termsVersion: registration.termsVersion,
          status,
          emailVerified: Boolean(externalIdentity),
          ...(verificationToken
            ? {
                verificationTokenHash:
                  tokens.hashOpaqueToken(verificationToken),
                verificationExpiresAt: new Date(
                  Date.now() + VERIFICATION_TTL_MS,
                ),
              }
            : {}),
          ...(externalIdentity ? { externalIdentity } : {}),
          ...metadata,
        });
        break;
      } catch (error) {
        if (
          error instanceof AccountConflictError &&
          error.field === 'username'
        ) {
          continue;
        }
        if (error instanceof AccountConflictError) {
          throw new AuthServiceError(
            'ACCOUNT_CONFLICT',
            error.field === 'email'
              ? 'Este e-mail já está cadastrado.'
              : 'Não foi possível criar esta conta.',
          );
        }
        throw error;
      }
    }
    if (!account) {
      throw new AuthServiceError(
        'USERNAME_UNAVAILABLE',
        'Não foi possível gerar um identificador único.',
      );
    }

    if (verificationToken) {
      // A conta já existe: falha no envio não desfaz o cadastro; a pessoa pede o reenvio.
      await this.sendVerification(account, verificationToken);
    }
    return this.issueSession(account, metadata);
  }

  async login(
    input: { email?: unknown; password?: unknown },
    metadata: RequestMetadata,
  ): Promise<AuthSessionResult | MfaLoginChallenge> {
    const { repository } = this.requireInfrastructure();
    const credentials = validateLogin(input);
    const account = await repository.findByEmail(credentials.email);
    // Decisão de produto: revela que não há conta (enumeração aceita; o rate limit e o captcha da rota continuam).
    if (!account) {
      throw new AuthServiceError('ACCOUNT_NOT_FOUND', 'Conta inexistente.');
    }
    if (!account.passwordHash) throw unauthorized();
    // Conta travada não testa a senha (BR-AUTH-013): nem certa nem errada muda nada.
    await this.mfa?.assertNotLocked(account.id);
    const valid = await this.passwordHasher.verify(
      account.passwordHash,
      credentials.password,
    );
    if (!valid) {
      await this.mfa?.recordFailure(account);
      throw unauthorized();
    }
    this.assertActive(account);
    // Com fator, só o fator certo zera (verifyLogin); senão errar o código e relogar nunca trava.
    if (!account.mfaEnabled) await this.mfa?.clearFailures(account.id);
    return this.startSession(account, metadata);
  }

  /** Segundo passo do login (BR-AUTH-012): prova o fator e abre a sessão verificada. */
  async verifyMfa(
    input: MfaVerifyInput,
    metadata: RequestMetadata,
    origin: string | undefined,
  ): Promise<AuthSessionResult> {
    const { repository } = this.requireInfrastructure();
    const mfa = this.requireMfa();
    const account = await repository.findByIdForUser(
      await mfa.challengeOwner(input.challengeToken),
    );
    if (!account) throw unauthorized();
    await mfa.verifyLogin(account, input, origin);
    this.assertActive(account);
    return this.issueSession(account, metadata, {
      mfaVerified: true,
      alertNewLogin: true,
    });
  }

  async sendMfaEmailCode(challengeToken: unknown): Promise<void> {
    const account = await this.challengeAccount(challengeToken);
    await this.requireMfa().sendEmailCode(account, challengeToken);
  }

  async mfaPasskeyOptions(
    challengeToken: unknown,
    origin: string | undefined,
  ): Promise<unknown> {
    const account = await this.challengeAccount(challengeToken);
    return this.requireMfa().passkeyLoginOptions(
      account,
      challengeToken,
      origin,
    );
  }

  /** Derruba as outras sessões da conta (contenção, BR-AUTH-014). */
  async revokeOtherSessions(
    userId: string,
    sessionId: string,
  ): Promise<{ revoked: number }> {
    const { repository } = this.requireInfrastructure();
    const revoked = await repository.revokeOtherSessions(userId, sessionId);
    const account =
      revoked > 0 ? await repository.findByIdForUser(userId) : null;
    if (account) this.mfa?.alert(account, 'SESSIONS_REVOKED');
    return { revoked };
  }

  async loginWithGoogle(
    identity: VerifiedIdentity,
    metadata: RequestMetadata,
  ): Promise<
    | AuthSessionResult
    | MfaLoginChallenge
    | {
        onboardingRequired: true;
        googleOnboardingToken: string;
        profile: { email: string; name?: string; pictureUrl?: string };
      }
  > {
    const { repository, tokens } = this.requireInfrastructure();
    if (!identity.emailVerified) {
      throw new AuthServiceError(
        'GOOGLE_EMAIL_UNVERIFIED',
        'O Google não confirmou este endereço de e-mail.',
      );
    }
    const email = normalizeEmail(identity.email);
    const linked = await repository.findByExternalIdentity(
      'GOOGLE',
      identity.subject,
    );
    if (linked) {
      this.assertActive(linked);
      await this.mfa?.assertNotLocked(linked.id);
      return this.startSession(linked, metadata);
    }
    if (await repository.findByEmail(email)) {
      throw new AuthServiceError(
        'GOOGLE_LINK_REQUIRED',
        'Entre com sua senha e vincule o Google nas configurações.',
      );
    }
    return {
      onboardingRequired: true,
      googleOnboardingToken: tokens.signGoogleOnboardingToken({
        subject: identity.subject,
        email,
        ...(identity.name ? { name: identity.name } : {}),
      }),
      profile: {
        email,
        ...(identity.name ? { name: identity.name } : {}),
        ...(identity.pictureUrl ? { pictureUrl: identity.pictureUrl } : {}),
      },
    };
  }

  async linkGoogle(userId: string, identity: VerifiedIdentity): Promise<void> {
    const { repository } = this.requireInfrastructure();
    if (!identity.emailVerified) {
      throw new AuthServiceError(
        'GOOGLE_EMAIL_UNVERIFIED',
        'O Google não confirmou este endereço de e-mail.',
      );
    }
    const account = await repository.findByIdForUser(userId);
    if (!account) throw unauthorized();
    if (normalizeEmail(identity.email) !== account.email) {
      throw new AuthServiceError(
        'GOOGLE_EMAIL_MISMATCH',
        'Vincule uma conta Google com o mesmo e-mail.',
      );
    }
    try {
      await repository.linkExternalIdentity({
        userId,
        provider: 'GOOGLE',
        subject: identity.subject,
        email: account.email,
      });
    } catch (error) {
      if (error instanceof AccountConflictError) {
        throw new AuthServiceError(
          'GOOGLE_ALREADY_LINKED',
          'Esta conta Google já está vinculada.',
        );
      }
      throw error;
    }
  }

  async refresh(refreshToken: string | undefined): Promise<AuthSessionResult> {
    const { repository, tokens } = this.requireInfrastructure();
    if (!refreshToken) throw unauthorized();
    const nextRefreshToken = tokens.createOpaqueToken();
    const rotated = await repository.rotateSession({
      currentTokenHash: tokens.hashOpaqueToken(refreshToken),
      nextTokenHash: tokens.hashOpaqueToken(nextRefreshToken),
      nextExpiresAt: this.refreshExpiry(),
    });
    if (!rotated) throw unauthorized();
    const account = await this.enrollInBeta(rotated.account);
    return this.sessionResult(
      account,
      rotated.rotated ? nextRefreshToken : null,
      rotated.sessionId,
    );
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    const { repository, tokens } = this.requireInfrastructure();
    if (refreshToken) {
      await repository.revokeSession(tokens.hashOpaqueToken(refreshToken));
    }
  }

  async me(userId: string): Promise<AuthUserView> {
    const { repository } = this.requireInfrastructure();
    const account = await repository.findByIdForUser(userId);
    if (!account) throw unauthorized();
    this.assertActive(account);
    return toUserView(account, this.config.requireEmailVerification);
  }

  async updateProfile(
    userId: string,
    input: { name?: unknown; username?: unknown; discriminator?: unknown },
  ): Promise<AuthUserView> {
    const { repository } = this.requireInfrastructure();
    const update = validateAccountProfileUpdate(input);
    let account: AuthAccount | null;
    try {
      account = await repository.updateProfile(userId, update);
    } catch (error) {
      if (error instanceof AccountConflictError && error.field === 'username') {
        throw new AuthServiceError(
          'USERNAME_UNAVAILABLE',
          'Este @usuário#ID já está em uso.',
        );
      }
      throw error;
    }
    if (!account) throw unauthorized();
    this.assertActive(account);
    return toUserView(account, this.config.requireEmailVerification);
  }

  async verifyPassword(userId: string, password: unknown): Promise<void> {
    await this.requireCurrentPassword(userId, password);
  }

  async changePassword(
    userId: string,
    input: { currentPassword?: unknown; newPassword?: unknown },
    metadata: RequestMetadata,
  ): Promise<AuthSessionResult> {
    const { repository } = this.requireInfrastructure();
    const currentAccount = await this.requireCurrentPassword(
      userId,
      input.currentPassword,
    );
    const nextPassword = validatePassword(input.newPassword);
    const hash = await this.passwordHasher.hash(nextPassword);
    const updated = await repository.updatePassword(
      userId,
      currentAccount.passwordHash as string,
      hash,
    );
    if (!updated) throw unauthorized();
    const account = await repository.findByIdForUser(userId);
    if (!account) throw unauthorized();
    // A rota só aceita sessão completa, então a sessão nova herda o segundo fator.
    return this.issueSession(account, metadata, { mfaVerified: true });
  }

  /**
   * Exclui a conta (BR-AUTH-004 a 007). Conta com senha prova com a senha; conta do
   * Google, que não tem senha, digita "EXCLUIR". A assinatura é cancelada antes: se
   * não der, nada é excluído.
   */
  async deleteAccount(
    userId: string,
    body: { password?: unknown; confirmation?: unknown },
  ): Promise<{ orphanedFiles: number }> {
    const { repository } = this.requireInfrastructure();
    const account = await repository.findByIdForUser(userId);
    if (!account) throw unauthorized();
    if (!canSelfDelete(account.role)) {
      throw new AuthServiceError(
        'ACCOUNT_DELETE_RESTRICTED',
        'Contas da equipe são excluídas pelo suporte: escreva para suporte@sistemasapex.com.br.',
      );
    }

    const proof = proofFor(Boolean(account.passwordHash), body);
    if (proof.kind === 'password') {
      await this.requireCurrentPassword(userId, proof.password);
    } else if (!isDeletionConfirmed(proof.confirmation)) {
      throw new AuthServiceError(
        'DELETE_CONFIRMATION_REQUIRED',
        'Digite EXCLUIR para confirmar.',
      );
    }

    for (const hook of this.deletionHooks) await hook.beforeDelete(account);

    const result = await repository.deleteAccount(userId, account.passwordHash);
    if (!result.deleted) throw unauthorized();
    if (result.orphanedFiles.length > 0) {
      this.logger.warn(
        `exclusão deixou ${result.orphanedFiles.length} arquivo(s) de documento para limpar no storage e no RAG`,
      );
    }
    return { orphanedFiles: result.orphanedFiles.length };
  }

  /** Reenvia o link de confirmação para a conta autenticada (BR-AUTH-002). */
  async resendVerification(
    userId: string,
  ): Promise<
    { sent: true } | { sent: false; reason: string; retryAfterSeconds?: number }
  > {
    const { repository, tokens } = this.requireInfrastructure();
    const account = await repository.findByIdForUser(userId);
    if (!account) throw unauthorized();
    if (!this.notifier) {
      throw new AuthServiceError(
        'EMAIL_DELIVERY_UNAVAILABLE',
        'O envio de e-mails não está configurado.',
      );
    }
    const stats = await repository.verificationEmailStats(userId);
    const decision = decideResend({
      emailVerifiedAt: account.emailVerifiedAt,
      lastSentAt: stats.lastSentAt,
      sentLast24h: stats.sentLast24h,
      now: new Date(),
    });
    if (!decision.ok) {
      if (decision.reason === 'ALREADY_VERIFIED') {
        return { sent: false, reason: decision.reason };
      }
      throw new AuthServiceError(
        decision.reason === 'COOLDOWN'
          ? 'VERIFICATION_RESEND_COOLDOWN'
          : 'VERIFICATION_RESEND_LIMIT',
        decision.reason === 'COOLDOWN'
          ? `Aguarde ${decision.retryAfterSeconds} segundos para pedir outro e-mail.`
          : 'Você atingiu o limite de e-mails de hoje. Tente amanhã ou fale com o suporte.',
      );
    }
    const token = tokens.createOpaqueToken();
    // Envia antes de gravar: se o SMTP falhar, o link anterior continua valendo e o
    // intervalo/limite (contados pelos tokens gravados) não é gasto.
    try {
      await this.notifier.sendEmailVerification({
        email: account.email,
        name: account.name,
        token,
      });
    } catch (error) {
      this.logger.error(
        `falha ao reenviar e-mail de verificação: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      throw new AuthServiceError(
        'EMAIL_DELIVERY_UNAVAILABLE',
        'Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.',
      );
    }
    await repository.createVerificationToken({
      userId,
      tokenHash: tokens.hashOpaqueToken(token),
      expiresAt: new Date(Date.now() + VERIFICATION_TTL_MS),
    });
    return { sent: true };
  }

  private async sendVerification(
    account: AuthAccount,
    token: string,
  ): Promise<void> {
    try {
      await this.notifier?.sendEmailVerification({
        email: account.email,
        name: account.name,
        token,
      });
    } catch (error) {
      this.logger.error(
        `falha ao enviar e-mail de verificação: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    }
  }

  /**
   * Pede o link de recuperação (BR-AUTH-010). A resposta é sempre a mesma, exista a
   * conta ou não, para não revelar cadastro; só conta ativa com senha recebe e-mail.
   */
  async requestPasswordReset(email: unknown): Promise<void> {
    const { repository, tokens } = this.requireInfrastructure();
    const address = normalizeEmail(email);
    if (!this.notifier) {
      throw new AuthServiceError(
        'EMAIL_DELIVERY_UNAVAILABLE',
        'O envio de e-mails não está configurado.',
      );
    }
    const account = await repository.findByEmail(address);
    if (!account?.passwordHash || account.status !== 'ACTIVE') return;
    const stats = await repository.passwordResetStats(account.id);
    if (!canSendPasswordReset({ ...stats, now: new Date() })) return;
    const token = tokens.createOpaqueToken();
    await repository.createPasswordResetToken({
      userId: account.id,
      tokenHash: tokens.hashOpaqueToken(token),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    });
    // Sem await: o tempo de resposta não pode revelar se a conta existe (nem depender do SMTP).
    void this.notifier
      .sendPasswordReset({ email: account.email, name: account.name, token })
      .catch((error: unknown) => this.logEmailFailure('recuperação', error));
  }

  /** Troca a senha pelo link do e-mail e encerra todas as sessões; não abre sessão nova. */
  async resetPassword(input: {
    token?: unknown;
    newPassword?: unknown;
  }): Promise<void> {
    const { repository, tokens } = this.requireInfrastructure();
    if (typeof input.token !== 'string' || input.token.length < 20) {
      throw new AuthInputError('invalid reset token');
    }
    const password = validatePassword(input.newPassword);
    const hash = await this.passwordHasher.hash(password);
    const done = await repository.resetPassword(
      tokens.hashOpaqueToken(input.token),
      hash,
    );
    if (!done) {
      throw new AuthServiceError(
        'INVALID_RESET_TOKEN',
        'O link de recuperação é inválido ou expirou.',
      );
    }
    // Aviso ao dono: a troca já valeu; falha no e-mail não a desfaz.
    const account = await repository.findByIdForUser(done.userId);
    if (account) {
      void this.notifier
        ?.sendPasswordChanged({ email: account.email, name: account.name })
        .catch((error: unknown) =>
          this.logEmailFailure('aviso de senha', error),
        );
    }
  }

  private logEmailFailure(kind: string, error: unknown): void {
    this.logger.error(
      `falha ao enviar e-mail de ${kind}: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
    );
  }

  async verifyEmail(token: unknown): Promise<void> {
    const { repository, tokens } = this.requireInfrastructure();
    if (typeof token !== 'string' || token.length < 20) {
      throw new AuthInputError('invalid verification token');
    }
    const account = await repository.verifyEmail(tokens.hashOpaqueToken(token));
    if (!account) {
      throw new AuthServiceError(
        'INVALID_VERIFICATION_TOKEN',
        'O link de verificação é inválido ou expirou.',
      );
    }
  }

  /** Entrada automática no beta: login, cadastro e sessão restaurada até o prazo (BR-SUBSCRIPTION-009). */
  private async enrollInBeta(account: AuthAccount): Promise<AuthAccount> {
    const { repository } = this.requireInfrastructure();
    const now = new Date();
    // Barrada pelo portão do closed beta não começa a contar o beta público (BR-BETA-006).
    if (
      account.closedBetaLocked ||
      !canEnrollInBeta({ now, alreadyEnrolled: account.beta !== null })
    ) {
      return account;
    }
    try {
      await repository.enrollBeta({
        userId: account.id,
        plan: BETA_PLAN,
        enrolledAt: now,
        expiresAt: betaExpiresAt(now),
      });
      return (await repository.findByIdForUser(account.id)) ?? account;
    } catch (error) {
      // O beta é bônus: falhar aqui não pode impedir o login.
      this.logger.error(
        `falha ao registrar entrada no beta: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
      return account;
    }
  }

  async markBetaWelcomeSeen(userId: string): Promise<void> {
    const { repository } = this.requireInfrastructure();
    await repository.markBetaWelcomeSeen(userId);
  }

  async markClosedBetaWelcomeSeen(userId: string): Promise<void> {
    const { repository } = this.requireInfrastructure();
    await repository.markClosedBetaWelcomeSeen(userId);
  }

  /** Login aceito: quem tem segundo fator recebe o desafio; os demais, a sessão. */
  private async startSession(
    account: AuthAccount,
    metadata: RequestMetadata,
  ): Promise<AuthSessionResult | MfaLoginChallenge> {
    if (this.mfa && account.mfaEnabled && !this.config.skipMfa) {
      return this.mfa.openLoginChallenge(account, metadata);
    }
    // Sem fator ativo (equipe ou aluno), a sessão abre só com a senha (BR-AUTH-011).
    return this.issueSession(account, metadata, { alertNewLogin: true });
  }

  private async issueSession(
    account: AuthAccount,
    metadata: RequestMetadata,
    options: { mfaVerified?: boolean; alertNewLogin?: boolean } = {},
  ): Promise<AuthSessionResult> {
    const { repository, tokens } = this.requireInfrastructure();
    account = await this.enrollInBeta(account);
    const knownDevice =
      options.alertNewLogin && this.mfa && metadata.userAgent
        ? await repository.hasSessionFromAgent(account.id, metadata.userAgent)
        : true;
    const refreshToken = tokens.createOpaqueToken();
    const sessionId = await repository.createSession({
      userId: account.id,
      refreshTokenHash: tokens.hashOpaqueToken(refreshToken),
      expiresAt: this.refreshExpiry(),
      metadata,
      mfaVerified: options.mfaVerified ?? this.config.skipMfa ?? false,
    });
    if (!knownDevice) this.mfa?.alert(account, 'NEW_LOGIN', metadata.userAgent);
    return this.sessionResult(account, refreshToken, sessionId);
  }

  private async challengeAccount(
    challengeToken: unknown,
  ): Promise<AuthAccount> {
    const { repository } = this.requireInfrastructure();
    const account = await repository.findByIdForUser(
      await this.requireMfa().challengeOwner(challengeToken),
    );
    if (!account) throw unauthorized();
    return account;
  }

  private requireMfa(): MfaService {
    if (!this.mfa) {
      throw new AuthServiceError(
        'AUTH_UNAVAILABLE',
        'Autenticação não está configurada no servidor.',
      );
    }
    return this.mfa;
  }

  private sessionResult(
    account: AuthAccount,
    refreshToken: string | null,
    sessionId: string,
  ): AuthSessionResult {
    const { tokens } = this.requireInfrastructure();
    return {
      user: toUserView(account, this.config.requireEmailVerification),
      accessToken: tokens.signAccessToken({
        sub: account.id,
        sid: sessionId,
        email: account.email,
        role: account.role,
      }),
      refreshToken,
      expiresIn: this.config.accessTokenTtlSeconds,
    };
  }

  private refreshExpiry(): Date {
    return new Date(
      Date.now() + this.config.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    );
  }

  private assertActive(account: AuthAccount): void {
    if (account.status === 'PENDING') {
      throw new AuthServiceError(
        'EMAIL_NOT_VERIFIED',
        'Confirme seu e-mail antes de entrar.',
      );
    }
    if (account.status === 'SUSPENDED') {
      throw new AuthServiceError(
        'ACCOUNT_DISABLED',
        'Esta conta foi suspensa por violar as regras de uso. Se acha que foi um engano, escreva para suporte@sistemasapex.com.br.',
      );
    }
    if (account.status !== 'ACTIVE') {
      throw new AuthServiceError(
        'ACCOUNT_DISABLED',
        'Esta conta não está ativa.',
      );
    }
  }

  private async requireCurrentPassword(
    userId: string,
    password: unknown,
  ): Promise<AuthAccount & { passwordHash: string }> {
    const { repository } = this.requireInfrastructure();
    const validPassword = validatePassword(password);
    const account = await repository.findByIdForUser(userId);
    if (
      !account?.passwordHash ||
      !(await this.passwordHasher.verify(account.passwordHash, validPassword))
    ) {
      throw unauthorized();
    }
    return account as AuthAccount & { passwordHash: string };
  }

  private requireInfrastructure(): {
    repository: AuthRepository;
    tokens: TokenService;
  } {
    if (!this.repository || !this.tokenService) {
      throw new AuthServiceError(
        'AUTH_UNAVAILABLE',
        'Autenticação não está configurada no servidor.',
      );
    }
    return { repository: this.repository, tokens: this.tokenService };
  }
}

function toUserView(
  account: AuthAccount,
  verificationRequired: boolean,
): AuthUserView {
  return {
    id: account.id,
    email: account.email,
    emailVerified: Boolean(account.emailVerifiedAt),
    /** A verificação está ligada e este e-mail ainda não foi confirmado: a interface avisa e o servidor barra IA e escrita no social. */
    emailVerificationPending: verificationRequired && !account.emailVerifiedAt,
    name: account.name,
    birthDate: account.birthDate,
    username: account.username,
    discriminator: account.discriminator,
    avatarUrl: account.avatarUrl,
    coverUrl: account.coverUrl,
    role: account.role,
    plan: account.plan,
    hasPassword: Boolean(account.passwordHash),
    beta: account.beta
      ? {
          active: new Date(account.beta.expiresAt).getTime() > Date.now(),
          expiresAt: account.beta.expiresAt,
          showWelcome: !account.beta.welcomeSeen,
          plan: account.beta.plan,
        }
      : null,
    closedBeta: account.closedBeta
      ? {
          showWelcome: !account.closedBeta.welcomeSeen,
          plan: CLOSED_BETA_PLAN,
        }
      : null,
    panelAreas: account.panelAreas,
    closedBetaLocked: account.closedBetaLocked,
    termsVersion: account.termsVersion,
    termsAcceptedAt: account.termsAcceptedAt,
  };
}

function randomDiscriminator(): string {
  return String(randomInt(0, 10_000)).padStart(4, '0');
}

function unauthorized(): AuthServiceError {
  return new AuthServiceError('INVALID_CREDENTIALS', 'Credenciais inválidas.');
}
