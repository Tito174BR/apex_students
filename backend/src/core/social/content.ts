// Publicações e comentários da comunidade: validação, hashtags e quem pode
// fazer o quê. Regras puras — quem chama persiste e aplica.
import type { ProfileVisibility } from './public-profile.js';
import { canSeeProfile } from './relationships.js';

export type PostKind = 'duvida' | 'material' | 'discussao';
export type PostVisibility = 'public' | 'followers';
export type PlaceType = 'community' | 'group';

export interface PostPlace {
  type: PlaceType;
  id: string;
}

export interface PostTopic {
  id?: string;
  label: string;
}

export interface ValidPost {
  kind: PostKind;
  body: string;
  topic: PostTopic | null;
  visibility: PostVisibility;
  place: PostPlace | null;
  tags: string[];
}

export const POST_KINDS: readonly PostKind[] = [
  'duvida',
  'material',
  'discussao',
];
export const POST_MAX = 2000;
export const COMMENT_MAX = 1000;
export const TOPIC_MAX = 60;
export const MAX_TAGS_PER_POST = 10;

// "#" no começo ou depois de algo que não é letra/número (evita "a#b" e
// âncoras de URL como "site.com/#topo"); 2 a 40 letras, números ou "_".
const HASHTAG = /(^|[^\p{L}\p{N}_/&])#([\p{L}\p{N}_]{2,40})(?![\p{L}\p{N}_])/gu;

/** "#Frações" e "#fracoes" são a mesma tag: sem acento e minúscula. */
export function tagKey(tag: string): string {
  return tag
    .replace(/^#/, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

/** Chaves únicas, na ordem em que aparecem, até o limite. Só número não conta. */
export function extractHashtags(
  text: string,
  max = MAX_TAGS_PER_POST,
): string[] {
  const keys: string[] = [];
  for (const match of text.matchAll(HASHTAG)) {
    const key = tagKey(match[2]!);
    if (/^\d+$/.test(key) || keys.includes(key)) continue;
    keys.push(key);
    if (keys.length === max) break;
  }
  return keys;
}

function normalizeText(value: unknown, max: number, field: string): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const text = value.trim();
  if (!text) throw new Error(`${field} is required`);
  if (text.length > max) {
    throw new Error(`${field} must have at most ${max} characters`);
  }
  return text;
}

export function validatePost(input: {
  kind?: unknown;
  body?: unknown;
  topic?: unknown;
  visibility?: unknown;
  place?: unknown;
}): ValidPost {
  if (!POST_KINDS.includes(input.kind as PostKind)) {
    throw new Error('invalid post kind');
  }
  const body = normalizeText(input.body, POST_MAX, 'body');
  const visibility = input.visibility ?? 'public';
  if (visibility !== 'public' && visibility !== 'followers') {
    throw new Error('invalid post visibility');
  }

  let topic: PostTopic | null = null;
  if (input.topic != null) {
    const raw = input.topic as { id?: unknown; label?: unknown };
    const label = normalizeText(raw.label, TOPIC_MAX, 'topic.label');
    topic =
      typeof raw.id === 'string' && raw.id.trim()
        ? { id: raw.id.trim().slice(0, 120), label }
        : { label };
  }

  let place: PostPlace | null = null;
  if (input.place != null) {
    const raw = input.place as { type?: unknown; id?: unknown };
    if (raw.type !== 'community' && raw.type !== 'group') {
      throw new Error('invalid post place');
    }
    if (typeof raw.id !== 'string' || !raw.id) {
      throw new Error('invalid post place');
    }
    place = { type: raw.type, id: raw.id };
  }

  return {
    kind: input.kind as PostKind,
    body,
    topic,
    // Post de grupo é sempre só dos membros; a visibilidade não se aplica.
    visibility: place?.type === 'group' ? 'public' : visibility,
    place,
    tags: extractHashtags(body),
  };
}

export function validateComment(body: unknown): string {
  return normalizeText(body, COMMENT_MAX, 'comment');
}

export interface PostAccessContext {
  viewerId: string;
  authorId: string;
  visibility: PostVisibility;
  place: PostPlace | null;
  /** O leitor segue o autor (pedido aceito). */
  followsAuthor: boolean;
  /** Post de grupo: o leitor é membro. */
  isGroupMember: boolean;
  /** Visibilidade do perfil do autor: perfil fechado esconde as publicações (BR-SOCIAL-002). */
  authorVisibility: ProfileVisibility;
}

/** Quem pode ver uma publicação. */
export function canViewPost(ctx: PostAccessContext): boolean {
  if (ctx.place?.type === 'group') return ctx.isGroupMember;
  if (ctx.viewerId === ctx.authorId) return true;
  const profileOpen = canSeeProfile({
    viewerId: ctx.viewerId,
    ownerId: ctx.authorId,
    visibility: ctx.authorVisibility,
    viewerFollowsOwner: ctx.followsAuthor,
  });
  return profileOpen && (ctx.visibility === 'public' || ctx.followsAuthor);
}

/** Só o autor de uma dúvida marca a resposta aceita (e só de comentário de outra pessoa). */
export function canAcceptAnswer(input: {
  viewerId: string;
  postAuthorId: string;
  postKind: PostKind;
  commentAuthorId: string;
}): boolean {
  return (
    input.postKind === 'duvida' &&
    input.viewerId === input.postAuthorId &&
    input.commentAuthorId !== input.viewerId
  );
}

/** "Útil" não vale na própria publicação ou comentário. */
export function canMarkUseful(viewerId: string, authorId: string): boolean {
  return viewerId !== authorId;
}
