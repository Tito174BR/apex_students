/** Eventos de segurança avisados ao dono da conta (ADR-013, BR-AUTH-015). */
export type SecurityAlertEvent =
  | 'NEW_LOGIN'
  | 'FACTOR_ADDED'
  | 'FACTOR_REMOVED'
  | 'ACCOUNT_LOCKED'
  | 'RECOVERY_CODE_USED'
  | 'SESSIONS_REVOKED'
  | 'MFA_RESET';

export interface AccountNotifier {
  sendEmailVerification(input: {
    email: string;
    name: string;
    token: string;
  }): Promise<void>;
  /** Aviso depois da troca de senha, para o dono notar um acesso indevido. */
  sendPasswordChanged(input: { email: string; name: string }): Promise<void>;
  sendPasswordReset(input: {
    email: string;
    name: string;
    token: string;
  }): Promise<void>;
  /** Código de 6 dígitos do segundo fator por e-mail (só aluno). */
  sendMfaCode(input: {
    email: string;
    name: string;
    code: string;
  }): Promise<void>;
  sendSecurityAlert(input: {
    email: string;
    name: string;
    event: SecurityAlertEvent;
    /** Navegador/aparelho resumido, quando o evento vem de um login. */
    device?: string;
  }): Promise<void>;
}

export const ACCOUNT_NOTIFIER = Symbol('ACCOUNT_NOTIFIER');
