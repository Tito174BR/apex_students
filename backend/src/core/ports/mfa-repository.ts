import type { MfaFactorKind } from '../identity/mfa.js';

export interface MfaFactorView {
  id: string;
  kind: MfaFactorKind;
  label: string;
  /** Domínio da passkey (só funciona nele); null no app autenticador. */
  rpId: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface MfaSummary {
  factors: MfaFactorView[];
  recoveryCodesLeft: number;
}

export interface StoredTotp {
  id: string;
  secretEnc: string;
  lastStep: number | null;
  confirmed: boolean;
}

export interface StoredPasskey {
  id: string;
  credentialId: string;
  publicKey: string;
  signCount: number;
  transports: string[];
}

export type MfaChallengePurpose = 'LOGIN' | 'PASSKEY_ENROLL';

export interface MfaChallenge {
  id: string;
  userId: string;
  purpose: MfaChallengePurpose;
  webauthnChallenge: string | null;
  emailCodeHash: string | null;
  emailCodeSentAt: Date | null;
  emailCodesSent: number;
  attempts: number;
  ipAddress: string | null;
  userAgent: string | null;
}

/** Fatores, desafios e bloqueio (ADR-013). Só fatores confirmados contam como MFA ligado. */
export interface MfaRepository {
  summary(userId: string): Promise<MfaSummary>;
  findTotp(userId: string): Promise<StoredTotp | null>;
  /** Passkeys confirmadas para o domínio (rpId) de onde veio o pedido. */
  passkeys(userId: string, rpId: string): Promise<StoredPasskey[]>;

  createChallenge(input: {
    userId: string;
    purpose: MfaChallengePurpose;
    tokenHash: string;
    expiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
    webauthnChallenge?: string;
  }): Promise<void>;
  /** Desafio vivo (não usado, não expirado) do propósito pedido. */
  findChallenge(
    tokenHash: string,
    purpose: MfaChallengePurpose,
  ): Promise<MfaChallenge | null>;
  setWebauthnChallenge(id: string, challenge: string): Promise<void>;
  setEmailCode(id: string, codeHash: string): Promise<void>;
  /** Soma uma tentativa errada e devolve o total. */
  addChallengeAttempt(id: string): Promise<number>;
  /** Gasta o desafio; `false` se outro pedido já gastou (clique duplo). */
  consumeChallenge(id: string): Promise<boolean>;

  /** Grava (ou troca) o app autenticador pendente; `false` se já há um confirmado. */
  savePendingTotp(
    userId: string,
    label: string,
    secretEnc: string,
  ): Promise<boolean>;
  confirmTotp(userId: string, step: number): Promise<boolean>;
  /** Marca o passo como usado só se for mais novo que o último (nada de reuso concorrente). */
  useTotpStep(factorId: string, step: number): Promise<boolean>;
  addPasskey(input: {
    userId: string;
    label: string;
    credentialId: string;
    publicKey: string;
    signCount: number;
    rpId: string;
    transports: string[];
  }): Promise<void>;
  usePasskey(factorId: string, signCount: number): Promise<void>;
  /**
   * Remove o fator (`false` se não existe). Sem fator confirmado depois, o MFA da conta
   * desliga: apaga os códigos de recuperação junto.
   */
  removeFactor(userId: string, factorId: string): Promise<boolean>;

  replaceRecoveryCodes(userId: string, codeHashes: string[]): Promise<void>;
  useRecoveryCode(userId: string, codeHash: string): Promise<boolean>;

  /** Fim do bloqueio vigente, ou `null`. */
  lockedUntil(userId: string): Promise<Date | null>;
  /** Soma uma falha na janela (zera a janela vencida) e devolve o total da janela. */
  recordFailure(userId: string, windowMs: number): Promise<number>;
  lock(userId: string, until: Date): Promise<void>;
  clearFailures(userId: string): Promise<void>;
}

export const MFA_REPOSITORY = Symbol('MFA_REPOSITORY');
