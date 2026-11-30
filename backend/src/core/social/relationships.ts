// Seguir, ver perfil, amigos, sugestões e presença. Regras puras.
import type { ProfileVisibility } from './public-profile.js';

export type FollowStatus = 'ACCEPTED' | 'PENDING';
export type FollowState = 'none' | 'following' | 'requested';
export type PresenceStatus = 'online' | 'away' | 'offline';

/** Perfil público: seguir entra direto. "Só seguidores" ou privado: vira pedido. */
export function followDecision(
  followerId: string,
  followeeId: string,
  followeeVisibility: ProfileVisibility,
): FollowStatus {
  if (followerId === followeeId) throw new Error('cannot follow yourself');
  return followeeVisibility === 'public' ? 'ACCEPTED' : 'PENDING';
}

/** O que o perfil mostra além do cabeçalho (bio, publicações, listas). */
export function canSeeProfile(input: {
  viewerId: string;
  ownerId: string;
  visibility: ProfileVisibility;
  viewerFollowsOwner: boolean;
}): boolean {
  if (input.viewerId === input.ownerId) return true;
  if (input.visibility === 'public') return true;
  if (input.visibility === 'followers') return input.viewerFollowsOwner;
  return false;
}

/** Amigos = seguem um ao outro (os dois pedidos aceitos). */
export function isFriend(iFollow: boolean, followsMe: boolean): boolean {
  return iFollow && followsMe;
}

/**
 * Sugestões de quem seguir: só quem você ainda não segue nem pediu pra
 * seguir; primeiro quem tem o mesmo tipo de objetivo (ENEM, técnico…).
 */
export function rankSuggestions<
  T extends { id: string; name: string; goals: string[] },
>(
  people: readonly T[],
  context: {
    viewerId: string;
    myGoals: readonly string[];
    excluded: ReadonlySet<string>;
  },
): { person: T; shared: number }[] {
  return people
    .filter((p) => p.id !== context.viewerId && !context.excluded.has(p.id))
    .map((person) => ({
      person,
      shared: person.goals.filter((g) => context.myGoals.includes(g)).length,
    }))
    .sort(
      (a, b) =>
        b.shared - a.shared || a.person.name.localeCompare(b.person.name),
    );
}

export const ONLINE_WINDOW_MINUTES = 5;
export const AWAY_WINDOW_MINUTES = 30;

/** Presença pela última atividade: online até 5 min, ausente até 30 min. */
export function presenceFrom(
  lastSeenAt: string | null,
  now: Date = new Date(),
): { status: PresenceStatus; minutesAgo: number | null } {
  if (!lastSeenAt) return { status: 'offline', minutesAgo: null };
  const minutesAgo = Math.max(
    0,
    Math.floor((now.getTime() - Date.parse(lastSeenAt)) / 60_000),
  );
  if (minutesAgo <= ONLINE_WINDOW_MINUTES)
    return { status: 'online', minutesAgo };
  if (minutesAgo <= AWAY_WINDOW_MINUTES) return { status: 'away', minutesAgo };
  return { status: 'offline', minutesAgo };
}
