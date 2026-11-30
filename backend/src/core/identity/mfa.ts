import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';

// ADR-013 / BR-AUTH-011..015: segundo fator, bloqueio por tentativas e acesso da sessão.

export const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
/** Códigos errados num mesmo desafio antes de ele morrer (a senha volta a ser pedida). */
export const MFA_MAX_ATTEMPTS = 5;
export const MFA_EMAIL_CODE_COOLDOWN_MS = 60_000;
export const MFA_EMAIL_CODES_PER_CHALLENGE = 3;
export const MFA_RECOVERY_CODE_COUNT = 10;
export const MFA_LABEL_MAX = 60;

/** Falhas (senha ou segundo fator) dentro da janela que travam a conta. */
export const LOCKOUT_THRESHOLD = 10;
export const LOCKOUT_WINDOW_MS = 15 * 60_000;
export const LOCKOUT_DURATION_MS = 15 * 60_000;

export type MfaMethod = 'passkey' | 'totp' | 'email' | 'recovery';
export type MfaFactorKind = 'PASSKEY' | 'TOTP';

export class MfaInputError extends Error {}

/** MFA é escolha da conta, equipe ou aluno: vale só para quem ativou um fator (BR-AUTH-011). */
export function mfaRequired(account: { mfaEnabled: boolean }): boolean {
  return account.mfaEnabled;
}

/** Métodos aceitos no login de quem ativou o MFA. Lista vazia: conta sem fator forte. */
export function loginMethods(input: {
  /** Passkey em qualquer domínio: conta como fator forte da conta. */
  hasPasskey: boolean;
  /** Passkey do domínio do pedido: só ela funciona aqui (a de outro domínio nunca autentica). */
  passkeyHere: boolean;
  hasTotp: boolean;
  recoveryCodesLeft: number;
}): MfaMethod[] {
  const strong = input.hasPasskey || input.hasTotp;
  if (!strong) return [];
  const methods: MfaMethod[] = [];
  if (input.passkeyHere) methods.push('passkey');
  if (input.hasTotp) methods.push('totp');
  methods.push('email');
  if (input.recoveryCodesLeft > 0) methods.push('recovery');
  return methods;
}

export type SessionAccess = 'FULL' | 'REAUTH';

/** O que uma sessão pode fazer: sem o segundo fator, quem ativou o MFA precisa entrar de novo. */
export function sessionAccess(input: {
  mfaEnabled: boolean;
  sessionMfaVerified: boolean;
}): SessionAccess {
  return !mfaRequired(input) || input.sessionMfaVerified ? 'FULL' : 'REAUTH';
}

export function validateFactorLabel(value: unknown, fallback: string): string {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') throw new MfaInputError('label must be text');
  const label = value.trim();
  if (!label || label.length > MFA_LABEL_MAX) {
    throw new MfaInputError(`label must have 1 to ${MFA_LABEL_MAX} characters`);
  }
  return label;
}

/** Fim do bloqueio depois de `failures` falhas na janela; `null` se ainda não trava. */
export function lockUntil(failures: number, now: Date): Date | null {
  return failures >= LOCKOUT_THRESHOLD
    ? new Date(now.getTime() + LOCKOUT_DURATION_MS)
    : null;
}

// --- App autenticador (TOTP, RFC 6238: SHA-1, 6 dígitos, passo de 30 s) ---

export const TOTP_STEP_SECONDS = 30;
/** Passos aceitos para cada lado (relógio do celular adiantado ou atrasado). */
export const TOTP_DRIFT_STEPS = 1;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function newTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.replace(/[\s=-]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new MfaInputError('invalid base32 secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
}

export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secret))
    .update(counter)
    .digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

/**
 * Passo que bateu com o código, ou `null`. Um passo igual ou anterior ao último usado
 * é recusado: o mesmo código não abre duas sessões.
 */
export function verifyTotp(
  secret: string,
  code: unknown,
  nowMs: number,
  lastUsedStep: number | null,
): number | null {
  if (typeof code !== 'string') return null;
  const digits = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(digits)) return null;
  const current = totpStep(nowMs);
  for (let delta = -TOTP_DRIFT_STEPS; delta <= TOTP_DRIFT_STEPS; delta++) {
    const step = current + delta;
    if (lastUsedStep !== null && step <= lastUsedStep) continue;
    if (sameText(totpCode(secret, step), digits)) return step;
  }
  return null;
}

export function otpauthUri(input: {
  secret: string;
  account: string;
  issuer: string;
}): string {
  const label = encodeURIComponent(`${input.issuer}:${input.account}`);
  const params = new URLSearchParams({
    secret: input.secret,
    issuer: input.issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// --- Códigos de recuperação e código por e-mail ---

/** `XXXX-XXXX` em base32 (40 bits aleatórios cada). */
export function newRecoveryCodes(count = MFA_RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(randomBytes(5)).slice(0, 8);
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}

/** Forma canônica para comparar (o aluno pode digitar minúsculo, sem hífen ou com espaços). */
export function normalizeRecoveryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z2-7]{8}$/.test(clean)) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

export function newEmailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function normalizeEmailCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/\s/g, '');
  return /^\d{6}$/.test(digits) ? digits : null;
}

export function canSendEmailCode(input: {
  lastSentAt: Date | null;
  sentCount: number;
  now: Date;
}): boolean {
  if (input.sentCount >= MFA_EMAIL_CODES_PER_CHALLENGE) return false;
  return (
    !input.lastSentAt ||
    input.now.getTime() - input.lastSentAt.getTime() >=
      MFA_EMAIL_CODE_COOLDOWN_MS
  );
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
