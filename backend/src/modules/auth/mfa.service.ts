import { Logger } from '@nestjs/common';
import QRCode from 'qrcode';
import {
  canSendEmailCode,
  LOCKOUT_WINDOW_MS,
  lockUntil,
  loginMethods,
  MFA_CHALLENGE_TTL_MS,
  MFA_MAX_ATTEMPTS,
  MfaInputError,
  newEmailCode,
  newRecoveryCodes,
  newTotpSecret,
  normalizeEmailCode,
  normalizeRecoveryCode,
  otpauthUri,
  validateFactorLabel,
  verifyTotp,
  type MfaMethod,
} from '../../core/identity/mfa.js';
import type {
  AccountNotifier,
  SecurityAlertEvent,
} from '../../core/ports/account-notifier.js';
import type {
  AuthAccount,
  AuthRepository,
  SessionMetadata,
} from '../../core/ports/auth-repository.js';
import type {
  MfaChallenge,
  MfaRepository,
  MfaSummary,
} from '../../core/ports/mfa-repository.js';
import type { PasskeyVerifier } from '../../core/ports/passkey-verifier.js';
import type { SecretBox } from '../../core/ports/secret-box.js';
import type { TokenService } from '../../core/ports/token-service.js';
import { AuthServiceError } from './auth-errors.js';

const ISSUER = 'Apex Student';

export interface MfaLoginChallenge {
  mfaRequired: true;
  challengeToken: string;
  methods: MfaMethod[];
}

export interface MfaVerifyInput {
  challengeToken?: unknown;
  method?: unknown;
  code?: unknown;
  response?: unknown;
}

/**
 * Segundo fator, bloqueio por tentativas e alertas (ADR-013, BR-AUTH-011..015).
 * O AuthService decide quando abrir sessão; aqui só se prova o fator.
 */
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(
    private readonly repository: MfaRepository,
    private readonly sessions: Pick<AuthRepository, 'markSessionMfaVerified'>,
    private readonly tokens: TokenService,
    private readonly passkeys: PasskeyVerifier,
    private readonly secretBox: SecretBox | null,
    private readonly notifier: AccountNotifier | null,
    private readonly webauthnOrigins: readonly string[],
    private readonly now: () => Date = () => new Date(),
  ) {}

  // --- Bloqueio (BR-AUTH-013) ---

  async assertNotLocked(userId: string): Promise<void> {
    const until = await this.repository.lockedUntil(userId);
    if (until) throw locked(until);
  }

  /** Falha de senha ou de segundo fator; na décima da janela a conta trava. */
  async recordFailure(account: AuthAccount): Promise<void> {
    const failures = await this.repository.recordFailure(
      account.id,
      LOCKOUT_WINDOW_MS,
    );
    const until = lockUntil(failures, this.now());
    if (!until) return;
    await this.repository.lock(account.id, until);
    this.alert(account, 'ACCOUNT_LOCKED');
  }

  clearFailures(userId: string): Promise<void> {
    return this.repository.clearFailures(userId);
  }

  // --- Login com segundo fator ---

  async openLoginChallenge(
    account: AuthAccount,
    { origin, ...metadata }: SessionMetadata & { origin?: string },
  ): Promise<MfaLoginChallenge> {
    const challengeToken = this.tokens.createOpaqueToken();
    await this.repository.createChallenge({
      userId: account.id,
      purpose: 'LOGIN',
      tokenHash: this.tokens.hashOpaqueToken(challengeToken),
      expiresAt: new Date(this.now().getTime() + MFA_CHALLENGE_TTL_MS),
      ...metadata,
    });
    return {
      mfaRequired: true,
      challengeToken,
      methods: await this.methodsFor(account, origin),
    };
  }

  async sendEmailCode(
    account: AuthAccount,
    challengeToken: unknown,
  ): Promise<void> {
    const challenge = await this.loginChallenge(challengeToken, account.id);
    if (!(await this.methodsFor(account)).includes('email'))
      throw methodNotAllowed();
    if (!this.notifier) {
      throw new AuthServiceError(
        'EMAIL_DELIVERY_UNAVAILABLE',
        'O envio de e-mail não está configurado.',
      );
    }
    if (
      !canSendEmailCode({
        lastSentAt: challenge.emailCodeSentAt,
        sentCount: challenge.emailCodesSent,
        now: this.now(),
      })
    ) {
      throw new AuthServiceError(
        'MFA_EMAIL_COOLDOWN',
        'Espere um minuto para pedir outro código (até 3 por tentativa de login).',
      );
    }
    const code = newEmailCode();
    await this.repository.setEmailCode(
      challenge.id,
      this.tokens.hashOpaqueToken(code),
    );
    await this.notifier.sendMfaCode({
      email: account.email,
      name: account.name,
      code,
    });
  }

  async passkeyLoginOptions(
    account: AuthAccount,
    challengeToken: unknown,
    origin: string | undefined,
  ): Promise<unknown> {
    const challenge = await this.loginChallenge(challengeToken, account.id);
    const rpId = this.rpIdFor(origin);
    const credentials = await this.repository.passkeys(account.id, rpId);
    if (!credentials.length) throw methodNotAllowed();
    const { options, challenge: webauthn } =
      await this.passkeys.authenticationOptions({
        rpId,
        credentials,
      });
    await this.repository.setWebauthnChallenge(challenge.id, webauthn);
    return options;
  }

  /** Dono do desafio, sem abrir sessão (o AuthService abre). */
  async challengeOwner(challengeToken: unknown): Promise<string> {
    return (await this.loginChallenge(challengeToken)).userId;
  }

  /** Prova o fator e gasta o desafio. Erro conta tentativa no desafio e falha no bloqueio. */
  async verifyLogin(
    account: AuthAccount,
    input: MfaVerifyInput,
    origin: string | undefined,
  ): Promise<void> {
    await this.assertNotLocked(account.id);
    const challenge = await this.loginChallenge(
      input.challengeToken,
      account.id,
    );
    const methods = await this.methodsFor(account, origin);
    const method = input.method as MfaMethod;
    if (!methods.includes(method)) throw methodNotAllowed();

    if (!(await this.proves(account, challenge, method, input, origin))) {
      const attempts = await this.repository.addChallengeAttempt(challenge.id);
      if (attempts >= MFA_MAX_ATTEMPTS)
        await this.repository.consumeChallenge(challenge.id);
      await this.recordFailure(account);
      throw new AuthServiceError(
        'MFA_CODE_INVALID',
        'Código ou chave de acesso inválidos.',
      );
    }
    if (!(await this.repository.consumeChallenge(challenge.id)))
      throw challengeInvalid();
    await this.repository.clearFailures(account.id);
    if (method === 'recovery') this.alert(account, 'RECOVERY_CODE_USED');
  }

  // --- Cadastro e gestão dos fatores (sessão autenticada) ---

  async status(
    account: AuthAccount,
  ): Promise<MfaSummary & { required: boolean; totpAvailable: boolean }> {
    const summary = await this.repository.summary(account.id);
    return {
      ...summary,
      // Só quem ativou um fator: o painel não força o cadastro (BR-AUTH-011).
      required: summary.factors.length > 0,
      totpAvailable: this.secretBox !== null,
    };
  }

  async startTotp(
    account: AuthAccount,
    label: unknown,
  ): Promise<{ secret: string; otpauthUri: string; qrSvg: string }> {
    const box = this.requireSecretBox();
    const secret = newTotpSecret();
    const saved = await this.repository.savePendingTotp(
      account.id,
      validateFactorLabel(label, 'App autenticador'),
      box.seal(secret),
    );
    if (!saved) {
      throw new AuthServiceError(
        'MFA_TOTP_EXISTS',
        'Já há um app autenticador. Remova o atual para trocar.',
      );
    }
    const uri = otpauthUri({ secret, account: account.email, issuer: ISSUER });
    return {
      secret,
      otpauthUri: uri,
      qrSvg: await QRCode.toString(uri, { type: 'svg', margin: 1 }),
    };
  }

  async confirmTotp(
    account: AuthAccount,
    sessionId: string,
    code: unknown,
  ): Promise<{ recoveryCodes: string[] | null }> {
    const box = this.requireSecretBox();
    const totp = await this.repository.findTotp(account.id);
    if (!totp || totp.confirmed) {
      throw new AuthServiceError(
        'MFA_TOTP_NOT_PENDING',
        'Comece o cadastro do app autenticador de novo.',
      );
    }
    const step = verifyTotp(
      box.open(totp.secretEnc),
      code,
      this.now().getTime(),
      totp.lastStep,
    );
    if (
      step === null ||
      !(await this.repository.confirmTotp(account.id, step))
    ) {
      throw new AuthServiceError(
        'MFA_CODE_INVALID',
        'Código inválido. Confira a hora do celular.',
      );
    }
    return this.afterFactorAdded(account, sessionId);
  }

  async passkeyRegistrationOptions(
    account: AuthAccount,
    origin: string | undefined,
  ): Promise<{ enrollToken: string; options: unknown }> {
    const rpId = this.rpIdFor(origin);
    const existing = await this.repository.passkeys(account.id, rpId);
    const { options, challenge } = await this.passkeys.registrationOptions({
      rpId,
      userId: account.id,
      userName: account.email,
      displayName: account.name,
      excludeCredentialIds: existing.map((passkey) => passkey.credentialId),
    });
    const enrollToken = this.tokens.createOpaqueToken();
    await this.repository.createChallenge({
      userId: account.id,
      purpose: 'PASSKEY_ENROLL',
      tokenHash: this.tokens.hashOpaqueToken(enrollToken),
      expiresAt: new Date(this.now().getTime() + MFA_CHALLENGE_TTL_MS),
      webauthnChallenge: challenge,
    });
    return { enrollToken, options };
  }

  async registerPasskey(
    account: AuthAccount,
    sessionId: string,
    input: { enrollToken?: unknown; response?: unknown; label?: unknown },
    origin: string | undefined,
  ): Promise<{ recoveryCodes: string[] | null }> {
    const label = validateFactorLabel(input.label, 'Chave de acesso');
    const rpId = this.rpIdFor(origin);
    const challenge =
      typeof input.enrollToken === 'string'
        ? await this.repository.findChallenge(
            this.tokens.hashOpaqueToken(input.enrollToken),
            'PASSKEY_ENROLL',
          )
        : null;
    if (
      !challenge ||
      challenge.userId !== account.id ||
      !challenge.webauthnChallenge
    ) {
      throw challengeInvalid();
    }
    if (!(await this.repository.consumeChallenge(challenge.id)))
      throw challengeInvalid();
    const verified = await this.passkeys.verifyRegistration({
      response: input.response,
      expectedChallenge: challenge.webauthnChallenge,
      origin: origin as string,
      rpId,
    });
    if (!verified) {
      throw new AuthServiceError(
        'MFA_PASSKEY_INVALID',
        'Não foi possível confirmar a chave de acesso.',
      );
    }
    await this.repository.addPasskey({
      userId: account.id,
      label,
      rpId,
      ...verified,
    });
    return this.afterFactorAdded(account, sessionId);
  }

  async removeFactor(account: AuthAccount, factorId: unknown): Promise<void> {
    if (typeof factorId !== 'string')
      throw new MfaInputError('factorId is required');
    // Remover o último fator forte desliga o MFA da conta, equipe ou aluno (BR-AUTH-011).
    const removed = await this.repository.removeFactor(account.id, factorId);
    if (!removed) {
      throw new AuthServiceError(
        'MFA_FACTOR_NOT_FOUND',
        'Fator não encontrado.',
      );
    }
    this.alert(account, 'FACTOR_REMOVED');
  }

  async regenerateRecoveryCodes(
    account: AuthAccount,
  ): Promise<{ recoveryCodes: string[] }> {
    if (!account.mfaEnabled) {
      throw new AuthServiceError(
        'MFA_NOT_ENABLED',
        'Cadastre um segundo fator antes.',
      );
    }
    return { recoveryCodes: await this.issueRecoveryCodes(account.id) };
  }

  /** Alerta de segurança por e-mail. Não bloqueia o fluxo: falha só vira log. */
  alert(
    account: AuthAccount,
    event: SecurityAlertEvent,
    device?: string,
  ): void {
    if (!this.notifier) return;
    void this.notifier
      .sendSecurityAlert({
        email: account.email,
        name: account.name,
        event,
        ...(device ? { device } : {}),
      })
      .catch((error: unknown) =>
        this.logger.warn(
          `alerta de segurança ${event} não saiu: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
        ),
      );
  }

  // --- internos ---

  /** O primeiro fator forte gera os códigos de recuperação; a sessão atual vale como verificada. */
  private async afterFactorAdded(
    account: AuthAccount,
    sessionId: string,
  ): Promise<{ recoveryCodes: string[] | null }> {
    await this.sessions.markSessionMfaVerified(account.id, sessionId);
    const summary = await this.repository.summary(account.id);
    const recoveryCodes =
      summary.recoveryCodesLeft === 0
        ? await this.issueRecoveryCodes(account.id)
        : null;
    this.alert(account, 'FACTOR_ADDED');
    return { recoveryCodes };
  }

  private async issueRecoveryCodes(userId: string): Promise<string[]> {
    const codes = newRecoveryCodes();
    await this.repository.replaceRecoveryCodes(
      userId,
      codes.map((code) => this.tokens.hashOpaqueToken(code)),
    );
    return codes;
  }

  private async methodsFor(
    account: AuthAccount,
    origin?: string,
  ): Promise<MfaMethod[]> {
    const summary = await this.repository.summary(account.id);
    const host =
      origin && this.webauthnOrigins.includes(origin)
        ? new URL(origin).hostname
        : null;
    const passkeys = summary.factors.filter((f) => f.kind === 'PASSKEY');
    return loginMethods({
      hasPasskey: passkeys.length > 0,
      passkeyHere: passkeys.some((f) => f.rpId === host),
      hasTotp: summary.factors.some((factor) => factor.kind === 'TOTP'),
      recoveryCodesLeft: summary.recoveryCodesLeft,
    });
  }

  private async proves(
    account: AuthAccount,
    challenge: MfaChallenge,
    method: MfaMethod,
    input: MfaVerifyInput,
    origin: string | undefined,
  ): Promise<boolean> {
    if (method === 'totp') {
      const totp = await this.repository.findTotp(account.id);
      if (!totp?.confirmed) return false;
      const box = this.requireSecretBox();
      const step = verifyTotp(
        box.open(totp.secretEnc),
        input.code,
        this.now().getTime(),
        totp.lastStep,
      );
      return (
        step !== null && (await this.repository.useTotpStep(totp.id, step))
      );
    }
    if (method === 'email') {
      const code = normalizeEmailCode(input.code);
      return Boolean(
        code && challenge.emailCodeHash === this.tokens.hashOpaqueToken(code),
      );
    }
    if (method === 'recovery') {
      const code = normalizeRecoveryCode(input.code);
      return Boolean(
        code &&
        (await this.repository.useRecoveryCode(
          account.id,
          this.tokens.hashOpaqueToken(code),
        )),
      );
    }
    // passkey
    if (!challenge.webauthnChallenge) return false;
    const rpId = this.rpIdFor(origin);
    const credentialId = this.passkeys.credentialIdOf(input.response);
    const credential = (await this.repository.passkeys(account.id, rpId)).find(
      (passkey) => passkey.credentialId === credentialId,
    );
    if (!credential) return false;
    const result = await this.passkeys.verifyAuthentication({
      response: input.response,
      expectedChallenge: challenge.webauthnChallenge,
      origin: origin as string,
      rpId,
      credential,
    });
    if (!result) return false;
    await this.repository.usePasskey(credential.id, result.signCount);
    return true;
  }

  private async loginChallenge(
    token: unknown,
    userId?: string,
  ): Promise<MfaChallenge> {
    if (typeof token !== 'string' || !token) throw challengeInvalid();
    const challenge = await this.repository.findChallenge(
      this.tokens.hashOpaqueToken(token),
      'LOGIN',
    );
    if (!challenge || (userId && challenge.userId !== userId))
      throw challengeInvalid();
    return challenge;
  }

  /** rpId é o domínio da origem, que precisa estar na lista do CORS (app ou painel). */
  private rpIdFor(origin: string | undefined): string {
    if (!origin || !this.webauthnOrigins.includes(origin)) {
      throw new AuthServiceError(
        'MFA_ORIGIN_NOT_ALLOWED',
        'Chave de acesso não disponível neste endereço.',
      );
    }
    return new URL(origin).hostname;
  }

  private requireSecretBox(): SecretBox {
    if (!this.secretBox) {
      throw new AuthServiceError(
        'MFA_TOTP_UNAVAILABLE',
        'App autenticador indisponível no servidor.',
      );
    }
    return this.secretBox;
  }
}

function locked(until: Date): AuthServiceError {
  return new AuthServiceError(
    'ACCOUNT_LOCKED',
    `Muitas tentativas erradas. A conta foi bloqueada até ${until.toISOString()}. Tente depois ou recupere a senha.`,
  );
}

function challengeInvalid(): AuthServiceError {
  return new AuthServiceError(
    'MFA_CHALLENGE_INVALID',
    'Login expirado. Entre com a senha de novo.',
  );
}

function methodNotAllowed(): AuthServiceError {
  return new AuthServiceError(
    'MFA_METHOD_NOT_ALLOWED',
    'Este método não está disponível para esta conta.',
  );
}
