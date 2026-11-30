import { createHash } from 'node:crypto';

// Exclusão de conta (BR-AUTH-004 a 007). Regras puras.

/** Quem não tem senha (conta do Google) prova a intenção digitando esta palavra. */
export const DELETE_CONFIRMATION_WORD = 'EXCLUIR';

export type DeletionProof =
  | { kind: 'password'; password: unknown }
  | { kind: 'confirmation'; confirmation: unknown };

/**
 * A prova depende da conta: com senha, a senha atual; sem senha, a palavra de
 * confirmação. Mandar o dado errado para o tipo da conta não vale.
 */
export function proofFor(
  hasPassword: boolean,
  body: { password?: unknown; confirmation?: unknown },
): DeletionProof {
  return hasPassword
    ? { kind: 'password', password: body.password }
    : { kind: 'confirmation', confirmation: body.confirmation };
}

export function isDeletionConfirmed(confirmation: unknown): boolean {
  return (
    typeof confirmation === 'string' &&
    confirmation.trim() === DELETE_CONFIRMATION_WORD
  );
}

/** Só contas de estudante se excluem sozinhas; a equipe depende do suporte (há conteúdo revisado ligado a elas). */
export function canSelfDelete(role: string): boolean {
  return role === 'STUDENT';
}

/** Chave do banimento que sobrevive à exclusão: SHA-256 do e-mail normalizado. */
export function bannedEmailKey(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}
