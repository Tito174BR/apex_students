import type { AuthAccount } from './auth-repository.js';

/** Passos de outros módulos que precisam acontecer antes de excluir a conta. */
export interface AccountDeletionHook {
  /** Lançar impede a exclusão (ex.: não foi possível cancelar a assinatura). */
  beforeDelete(account: AuthAccount): Promise<void>;
}

export const ACCOUNT_DELETION_HOOK = Symbol('ACCOUNT_DELETION_HOOK');
