// Grupos de estudo: criação, entrada, saída e administração. Regras puras.

export type GroupPrivacy = 'open' | 'closed';
export type GroupRole = 'admin' | 'member';

export const GROUP_NAME_MIN = 3;
export const GROUP_NAME_MAX = 60;
export const GROUP_DESCRIPTION_MAX = 300;
export const GROUP_TOPIC_MAX = 60;

export interface ValidGroup {
  name: string;
  description: string;
  privacy: GroupPrivacy;
  topic: string;
  communityId: string | null;
}

export function validateGroup(
  input: {
    name?: unknown;
    description?: unknown;
    privacy?: unknown;
    topic?: unknown;
    communityId?: unknown;
  },
  context: { isCommunityMember: boolean },
): ValidGroup {
  const name =
    typeof input.name === 'string'
      ? input.name.trim().replace(/\s+/g, ' ')
      : '';
  if (name.length < GROUP_NAME_MIN || name.length > GROUP_NAME_MAX) {
    throw new Error(
      `O nome precisa ter de ${GROUP_NAME_MIN} a ${GROUP_NAME_MAX} caracteres.`,
    );
  }
  const description =
    typeof input.description === 'string' ? input.description.trim() : '';
  if (description.length > GROUP_DESCRIPTION_MAX) {
    throw new Error(
      `A descrição pode ter até ${GROUP_DESCRIPTION_MAX} caracteres.`,
    );
  }
  if (input.privacy !== 'open' && input.privacy !== 'closed') {
    throw new Error('Privacidade inválida.');
  }
  const topic =
    typeof input.topic === 'string'
      ? input.topic.trim().slice(0, GROUP_TOPIC_MAX)
      : '';
  const communityId =
    typeof input.communityId === 'string' && input.communityId
      ? input.communityId
      : null;
  if (communityId && !context.isCommunityMember) {
    throw new Error('Participe da comunidade pra criar um grupo nela.');
  }
  return { name, description, privacy: input.privacy, topic, communityId };
}

/** Grupo aberto: entra direto. Fechado: vira pedido aos admins. */
export function joinDecision(privacy: GroupPrivacy): 'member' | 'request' {
  return privacy === 'open' ? 'member' : 'request';
}

/** Único admin não sai (precisa excluir o grupo ou passar a admin antes). */
export function canLeaveGroup(
  role: GroupRole | null,
  adminCount: number,
): boolean {
  if (!role) return false;
  return !(role === 'admin' && adminCount <= 1);
}

/** Código de convite legível a partir do nome + sufixo aleatório. */
export function inviteCodeFor(name: string, suffix: string): string {
  const base =
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 16) || 'grupo';
  return `${base}-${suffix}`;
}

/** Um grupo de estudo comporta no máximo 40 pessoas; vale para todos os planos. */
export const GROUP_MEMBER_LIMIT = 40;
/** Uma comunidade acumula até 500 pessoas, somando os grupos dela. */
export const COMMUNITY_MEMBER_LIMIT = 500;

export function groupHasRoom(memberCount: number): boolean {
  return memberCount < GROUP_MEMBER_LIMIT;
}

export function communityHasRoom(memberCount: number): boolean {
  return memberCount < COMMUNITY_MEMBER_LIMIT;
}
