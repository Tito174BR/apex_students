import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AuthAccount } from '../../core/ports/auth-repository.js';
import type { ObjectStorage } from '../../core/ports/object-storage.js';
import type { RealtimePublisher } from '../../core/ports/realtime-publisher.js';
import type {
  CommentRow,
  ConversationRow,
  GroupRow,
  PostRow,
  ProfileRow,
  SocialRepository,
  SocialStore,
} from '../../core/ports/social-repository.js';
import {
  canAcceptAnswer,
  canMarkUseful,
  canViewPost,
  validateComment,
  validatePost,
} from '../../core/social/content.js';
import {
  COMMUNITY_MEMBER_LIMIT,
  GROUP_MEMBER_LIMIT,
  canLeaveGroup,
  communityHasRoom,
  groupHasRoom,
  inviteCodeFor,
  joinDecision,
  validateGroup,
} from '../../core/social/groups.js';
import { parseImageDataUrl, validateImage } from '../../core/social/media.js';
import { extractLinks } from '../../core/content/recommendations.js';
import {
  REJECTION_MESSAGES,
  decodeImageDataUrl,
  imagePenaltyFor,
  judgeImage,
  type ModerationThresholds,
} from '../../core/social/image-moderation.js';
import type { ImageModerator } from '../../core/ports/image-moderator.js';
import {
  analyzeMessage,
  canSendDirectMessages,
  safetyEventFor,
  suspicionLevel,
  type SafetyFlag,
} from '../../core/social/message-safety.js';
import {
  canSendDirect,
  canUseGroupChat,
  validateMessage,
} from '../../core/social/messaging.js';
import { validateProfile } from '../../core/social/public-profile.js';
import { computeRank, rankFromPoints } from '../../core/social/rank.js';
import {
  canSeeProfile,
  followDecision,
  isFriend,
  presenceFrom,
  rankSuggestions,
} from '../../core/social/relationships.js';
import { isUuid, UUID_PATTERN } from '../../core/shared/uuid.js';
import { spaceReportFeedback } from '../../core/social/space-report.js';
import type { FeedbackRepository } from '../../core/ports/feedback-repository.js';
import {
  communityCreateLimit,
  communitySlug,
  validateCommunity,
  type ValidCommunity,
} from '../../core/social/communities.js';

type Account = Pick<
  AuthAccount,
  'id' | 'role' | 'name' | 'username' | 'discriminator'
> &
  Partial<Pick<AuthAccount, 'plan'>>;

const FEED_LIMIT = 100;
const MAX_GOALS = 10;

function badRequest(error: unknown): never {
  throw new BadRequestException(
    error instanceof Error ? error.message : 'invalid input',
  );
}

function parseHandle(
  handle: string,
): { username: string; discriminator: string } | null {
  const match = /^([a-z0-9_]{3,20})-(\d{4})$/.exec(handle);
  return match ? { username: match[1]!, discriminator: match[2]! } : null;
}

function mediaStorageKey(value: string | null | undefined): string | null {
  const prefix = '/api/v1/social/media/';
  return value?.startsWith(prefix)
    ? `social/media/${value.slice(prefix.length)}`
    : null;
}
@Injectable()
export class SocialService {
  private readonly logger = new Logger(SocialService.name);

  constructor(
    private readonly repository: SocialRepository,
    private readonly realtime: RealtimePublisher | null = null,
    private readonly moderation: ImageModeration | null = null,
    private readonly storage: ObjectStorage | null = null,
    private readonly allowInlineMedia = true,
    private readonly feedback: FeedbackRepository | null = null,
  ) {}

  private async storeImages(images: {
    avatarUrl?: string | null;
    coverUrl?: string | null;
  }): Promise<{
    values: { avatarUrl?: string | null; coverUrl?: string | null };
    createdKeys: string[];
  }> {
    const hasUpload = Object.values(images).some(
      (value) => typeof value === 'string',
    );
    if (!this.storage) {
      if (hasUpload && !this.allowInlineMedia) {
        throw new ServiceUnavailableException(
          'O armazenamento de imagens não está configurado.',
        );
      }
      return { values: images, createdKeys: [] };
    }

    const values: { avatarUrl?: string | null; coverUrl?: string | null } = {};
    const createdKeys: string[] = [];
    try {
      for (const kind of ['avatar', 'cover'] as const) {
        const field = kind === 'avatar' ? 'avatarUrl' : 'coverUrl';
        const value = images[field];
        if (value === undefined || value === null) {
          if (value === null) values[field] = null;
          continue;
        }
        const parsed = parseImageDataUrl(value, kind);
        const file = `${randomUUID()}.${parsed.extension}`;
        const key = `social/media/${file}`;
        await this.storage.put(key, parsed.body, parsed.contentType);
        createdKeys.push(key);
        values[field] = `/api/v1/social/media/${file}`;
      }
      return { values, createdKeys };
    } catch (error) {
      await this.removeKeys(createdKeys);
      throw error;
    }
  }

  private async removeReplacedImages(
    previous: { avatarUrl?: string | null; coverUrl?: string | null },
    next: { avatarUrl?: string | null; coverUrl?: string | null },
  ): Promise<void> {
    const keys = (['avatarUrl', 'coverUrl'] as const)
      .filter((field) => field in next && previous[field] !== next[field])
      .map((field) => mediaStorageKey(previous[field]))
      .filter((key): key is string => key !== null);
    await this.removeKeys(keys);
  }

  private async removeKeys(keys: readonly string[]): Promise<void> {
    if (!this.storage) return;
    for (const key of keys) {
      try {
        await this.storage.remove(key);
      } catch (error) {
        this.logger.warn(
          `falha ao remover mídia ${key}: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
        );
      }
    }
  }

  /** Remove avatar e capa antes de excluir a conta; falhas não bloqueiam o direito de exclusão. */
  async removeProfileImages(account: Account): Promise<void> {
    try {
      const profile = await this.run(account, async (store) => {
        const [row] = await store.profiles([account.id]);
        return row;
      });
      await this.removeKeys(
        [
          mediaStorageKey(profile?.avatarUrl),
          mediaStorageKey(profile?.coverUrl),
        ].filter((key): key is string => key !== null),
      );
    } catch (error) {
      this.logger.warn(
        `fotos do perfil ${account.id} não foram apagadas do storage: ${error instanceof Error ? error.message : 'erro desconhecido'}`,
      );
    }
  }

  /**
   * Checagem de imagem no servidor (BR-SOCIAL-011): o navegador só avisa antes; aqui
   * é que decide. Recusa sem punir quando o modelo tem dúvida; com certeza alta
   * registra a ocorrência e aplica a escada de penalidades (BR-SOCIAL-012).
   */
  private async screenImages(
    account: Account,
    images: { avatarUrl?: string | null; coverUrl?: string | null },
  ): Promise<void> {
    if (!this.moderation) return;
    for (const value of [images.avatarUrl, images.coverUrl]) {
      if (typeof value !== 'string') continue;
      let verdict;
      try {
        verdict = judgeImage(
          await this.moderation.moderator.classify(decodeImageDataUrl(value)),
          this.moderation.thresholds,
        );
      } catch {
        // Sem o filtro não há como liberar: tenta de novo daqui a pouco.
        throw new ServiceUnavailableException({
          code: 'MODERATION_UNAVAILABLE',
          message:
            'Não foi possível verificar a imagem agora. Tente de novo em instantes.',
        });
      }
      if (verdict.action === 'allow') continue;
      if (verdict.action === 'reject') {
        throw new UnprocessableEntityException({
          code: 'IMAGE_REJECTED',
          message: REJECTION_MESSAGES[verdict.reason],
        });
      }
      await this.punishImage(account, verdict.reason);
    }
  }

  private async punishImage(
    account: Account,
    reason: 'SEXUAL' | 'VIOLENCE',
  ): Promise<never> {
    const penalty = await this.run(account, async (store) => {
      await store.recordSafetyEvent({ kind: 'IMAGE_STRIKE' });
      const strikes = (await store.safetyEvents()).filter(
        (e) => e.kind === 'IMAGE_STRIKE',
      ).length;
      const result = imagePenaltyFor(strikes);
      if (result.pointsLost > 0)
        await store.deductRankPoints(result.pointsLost);
      return result;
    });
    if (penalty.banned) {
      await this.moderation?.suspendAccount(
        account.id,
        'Tentativas repetidas de enviar imagem proibida',
      );
      throw new ForbiddenException({
        code: 'ACCOUNT_BANNED',
        message:
          'Sua conta foi suspensa por tentativas repetidas de enviar imagens proibidas. Se acha que foi um engano, escreva para suporte@sistemasapex.com.br.',
      });
    }
    throw new UnprocessableEntityException({
      code: 'IMAGE_BLOCKED',
      message: `${REJECTION_MESSAGES[reason]} Esta tentativa foi registrada${
        penalty.pointsLost > 0
          ? ` e você perdeu ${penalty.pointsLost} pontos`
          : ''
      }. Repetir leva à restrição e ao banimento da conta.`,
      strikes: penalty.strikes,
    });
  }

  /** Quem entrou, saiu ou foi removido: membros e a pessoa afetada recarregam o grupo e o chat. */
  private publishGroup(userIds: Iterable<string>, groupId: string): void {
    this.publish(userIds, 'social.group.updated', { groupId });
  }

  private publish(
    userIds: Iterable<string>,
    type: string,
    data: Record<string, unknown> = {},
  ): void {
    const event = {
      type,
      occurredAt: new Date().toISOString(),
      data,
    };
    for (const userId of new Set(userIds)) {
      this.realtime?.publishToUser(userId, event);
    }
  }

  /** Toda operação garante o perfil social (e registra a presença). */
  private run<T>(
    account: Account,
    operation: (store: SocialStore) => Promise<T>,
  ): Promise<T> {
    return this.repository.run(account, async (store) => {
      await store.upsertProfile({
        name: account.name,
        username: account.username,
        discriminator: account.discriminator,
      });
      return operation(store);
    });
  }

  // --- Montagem das respostas ---------------------------------------------------
  private person(viewerId: string, row: ProfileRow) {
    const canSee = canSeeProfile({
      viewerId,
      ownerId: row.userId,
      visibility: row.visibility,
      viewerFollowsOwner: row.myFollow === 'ACCEPTED',
    });
    return {
      id: row.userId,
      name: row.name,
      handle: `${row.username}-${row.discriminator}`,
      headline: row.headline,
      avatarUrl: row.avatarUrl,
      coverUrl: canSee ? row.coverUrl : null,
      coverPreset: row.coverPreset,
      visibility: row.visibility,
      // Perfil fechado: só o cabeçalho pra quem não pode ver.
      bio: canSee ? row.bio : '',
      links: canSee ? row.links : [],
      goals: canSee ? row.goals : [],
      rank: rankFromPoints(row.rankPoints),
      followState:
        row.myFollow === 'ACCEPTED'
          ? 'following'
          : row.myFollow === 'PENDING'
            ? 'requested'
            : 'none',
      followsMe: row.followsMe,
      followersCount: row.followersCount,
      followingCount: row.followingCount,
      beta: row.isBeta,
      founder: row.isFounder,
      // Só grau médio ou alto aparece para os outros (BR-SOCIAL-012).
      risk:
        row.riskLevel === 'MEDIUM' || row.riskLevel === 'HIGH'
          ? row.riskLevel
          : null,
      canSee,
      presence: presenceFrom(row.lastSeenAt),
    };
  }

  private async people(store: SocialStore, ids: Iterable<string>) {
    const unique = [...new Set(ids)];
    const rows = await store.profiles(unique);
    return rows.map((row) => this.person(store.viewerId, row));
  }

  private post(row: PostRow) {
    return {
      id: row.id,
      authorId: row.authorId,
      kind: row.kind,
      body: row.body,
      topic: row.topicLabel
        ? { ...(row.topicId ? { id: row.topicId } : {}), label: row.topicLabel }
        : null,
      tags: row.tags,
      visibility: row.visibility,
      place: row.groupId
        ? { type: 'group' as const, id: row.groupId }
        : row.communityId
          ? { type: 'community' as const, id: row.communityId }
          : null,
      createdAt: row.createdAt,
      usefulCount: row.usefulCount,
      commentCount: row.commentCount,
      useful: row.useful,
      saved: row.saved,
      acceptedCommentId: row.acceptedCommentId,
    };
  }

  private visiblePosts(store: SocialStore, rows: PostRow[]): PostRow[] {
    return rows.filter((row) =>
      canViewPost({
        viewerId: store.viewerId,
        authorId: row.authorId,
        visibility: row.visibility,
        place: row.groupId
          ? { type: 'group', id: row.groupId }
          : row.communityId
            ? { type: 'community', id: row.communityId }
            : null,
        followsAuthor: row.followsAuthor,
        isGroupMember: row.isGroupMember,
        authorVisibility: row.authorVisibility,
      }),
    );
  }

  /** Publicações + autores + respostas aceitas (pra prévia no card). */
  private async postBundle(store: SocialStore, rows: PostRow[]) {
    const visible = this.visiblePosts(store, rows);
    const acceptedIds = visible
      .map((p) => p.acceptedCommentId)
      .filter((id): id is string => !!id);
    const accepted = acceptedIds.length
      ? (
          await store.comments(
            visible.filter((p) => p.acceptedCommentId).map((p) => p.id),
          )
        ).filter((c) => acceptedIds.includes(c.id))
      : [];
    const people = await this.people(store, [
      ...visible.map((p) => p.authorId),
      ...accepted.map((c) => c.authorId),
    ]);
    return {
      posts: visible.map((row) => this.post(row)),
      acceptedAnswers: accepted.map((c) => this.comment(c)),
      people,
    };
  }

  private comment(row: CommentRow) {
    return {
      id: row.id,
      postId: row.postId,
      authorId: row.authorId,
      body: row.body,
      createdAt: row.createdAt,
      usefulCount: row.usefulCount,
      useful: row.useful,
    };
  }

  private group(viewerId: string, row: GroupRow) {
    const me = row.members.find((m) => m.userId === viewerId);
    const isAdmin = me?.role === 'admin';
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      privacy: row.privacy,
      topic: row.topic,
      communityId: row.communityId,
      avatarUrl: row.avatarUrl,
      coverUrl: row.coverUrl,
      createdAt: row.createdAt,
      members: row.members.map((m) => m.userId),
      admins: row.members
        .filter((m) => m.role === 'admin')
        .map((m) => m.userId),
      // Pedidos: o admin vê todos; quem pediu vê só o próprio.
      requests: isAdmin
        ? row.requests
        : row.requests.filter((id) => id === viewerId),
      // Convite só pra quem está dentro.
      inviteCode: me ? row.inviteCode : '',
    };
  }

  private conversation(row: ConversationRow) {
    return {
      id: row.id,
      kind: row.kind,
      groupId: row.groupId,
      userA: row.userA,
      userB: row.userB,
      lastReadAt: row.lastReadAt,
      readBy: row.readBy,
      muted: row.muted,
      messages: row.messages.map((m) => ({
        id: m.id,
        from: m.senderId,
        body: m.body,
        sentAt: m.createdAt,
        ...(m.safetyFlags.length > 0
          ? { safety: { flags: m.safetyFlags, level: m.safetyLevel } }
          : {}),
      })),
    };
  }

  private async requirePost(
    store: SocialStore,
    postId: string,
  ): Promise<PostRow> {
    const [row] = this.visiblePosts(
      store,
      await store.posts({ ids: [postId], limit: 1 }),
    );
    if (!row) throw new NotFoundException('Publicação não encontrada.');
    return row;
  }

  private async requireGroup(
    store: SocialStore,
    groupId: string,
  ): Promise<GroupRow> {
    const [row] = await store.groups({ ids: [groupId] });
    if (!row) throw new NotFoundException('Grupo não encontrado.');
    return row;
  }

  private async areFriends(
    store: SocialStore,
    otherId: string,
  ): Promise<boolean> {
    const [row] = await store.profiles([otherId]);
    return !!row && isFriend(row.myFollow === 'ACCEPTED', row.followsMe);
  }

  // --- Perfil e pessoas -----------------------------------------------------------
  me(account: Account) {
    return this.run(account, async (store) => {
      const relations = await store.relations();
      const people = await this.people(store, [
        account.id,
        ...relations.following,
        ...relations.followers,
        ...relations.requestsIn,
        ...relations.requestsOut,
      ]);
      return { meId: account.id, relations, people };
    });
  }

  async updateProfile(account: Account, body: Record<string, unknown>) {
    const validation = validateProfile(body);
    if (!validation.ok)
      return { ok: false as const, errors: validation.errors };
    let goals: { goal: string; label: string }[];
    let images: { avatarUrl?: string | null; coverUrl?: string | null };
    try {
      goals = Array.isArray(body.goals)
        ? (body.goals as unknown[])
            .filter(
              (g): g is { goal: string; label: string } =>
                typeof (g as { goal?: unknown })?.goal === 'string' &&
                typeof (g as { label?: unknown })?.label === 'string',
            )
            .slice(0, MAX_GOALS)
            .map((g) => ({
              goal: g.goal.slice(0, 40),
              label: g.label.slice(0, 120),
            }))
        : [];
      images = {
        ...('avatarUrl' in body
          ? { avatarUrl: validateImage(body.avatarUrl, 'avatar') }
          : {}),
        ...('coverUrl' in body
          ? { coverUrl: validateImage(body.coverUrl, 'cover') }
          : {}),
      };
    } catch (error) {
      badRequest(error);
    }
    await this.screenImages(account, images);
    const stored = await this.storeImages(images);
    try {
      const result = await this.run(account, async (store) => {
        const [previous] = await store.profiles([account.id]);
        await store.updateProfile({
          headline: validation.profile.headline,
          bio: validation.profile.bio,
          links: validation.profile.links,
          visibility: validation.profile.visibility,
          coverPreset: validation.profile.cover,
          goals,
          ...stored.values,
        });
        const [row] = await store.profiles([account.id]);
        return {
          response: {
            ok: true as const,
            person: this.person(account.id, row!),
          },
          previous: {
            avatarUrl: previous?.avatarUrl ?? null,
            coverUrl: previous?.coverUrl ?? null,
          },
        };
      });
      await this.removeReplacedImages(result.previous, stored.values);
      return result.response;
    } catch (error) {
      await this.removeKeys(stored.createdKeys);
      throw error;
    }
  }

  /**
   * Elo do perfil. TEMPORÁRIO: enquanto o progresso não é persistido no
   * servidor, o cliente informa o domínio; quando houver persistência, o
   * cálculo usa os dados do servidor.
   */
  updateRank(
    account: Account,
    body: { masterySum?: unknown; overdueReviews?: unknown },
  ) {
    if (
      typeof body.masterySum !== 'number' ||
      typeof body.overdueReviews !== 'number'
    ) {
      throw new BadRequestException(
        'masterySum and overdueReviews must be numbers',
      );
    }
    let rank: ReturnType<typeof computeRank>;
    try {
      rank = computeRank({
        masterySum: body.masterySum,
        overdueReviews: body.overdueReviews,
      });
    } catch (error) {
      badRequest(error);
    }
    return this.run(account, async (store) => {
      await store.updateRankPoints(rank.points);
      return rank;
    });
  }

  searchPeople(account: Account, query: { q?: string; goals?: string }) {
    const term = (query.q ?? '').trim().slice(0, 60);
    const myGoals = (query.goals ?? '')
      .split(',')
      .filter(Boolean)
      .slice(0, MAX_GOALS);
    return this.run(account, async (store) => {
      const rows = await store.searchProfiles(term, 50);
      const people = rows.map((row) => this.person(account.id, row));
      if (term) return { people, suggestions: [] as string[] };
      const relations = await store.relations();
      const excluded = new Set([
        ...relations.following,
        ...relations.requestsOut,
      ]);
      const ranked = rankSuggestions(
        people.map((p) => ({
          id: p.id,
          name: p.name,
          goals: p.goals.map((g) => g.goal),
        })),
        { viewerId: account.id, myGoals, excluded },
      );
      return { people, suggestions: ranked.map((s) => s.person.id) };
    });
  }

  personByHandle(account: Account, handle: string) {
    const parsed = parseHandle(handle);
    if (!parsed) throw new NotFoundException('Perfil não encontrado.');
    return this.run(account, async (store) => {
      const row = await store.profileByHandle(
        parsed.username,
        parsed.discriminator,
      );
      if (!row) throw new NotFoundException('Perfil não encontrado.');
      const person = this.person(account.id, row);
      const bundle = person.canSee
        ? await this.postBundle(
            store,
            await store.posts({ authorId: row.userId, limit: 50 }),
          )
        : { posts: [], acceptedAnswers: [], people: [] };
      return { person, ...bundle };
    });
  }

  connections(
    account: Account,
    userId: string,
    kind: 'followers' | 'following',
  ) {
    return this.run(account, async (store) => {
      const [owner] = await store.profiles([userId]);
      if (!owner) throw new NotFoundException('Perfil não encontrado.');
      if (!this.person(account.id, owner).canSee)
        throw new ForbiddenException('Lista fechada.');
      const ids =
        kind === 'followers'
          ? await store.followersOf(userId)
          : await store.followingOf(userId);
      return { ids, people: await this.people(store, ids) };
    });
  }

  async follow(account: Account, followeeId: string) {
    const result = await this.run(account, async (store) => {
      const [target] = await store.profiles([followeeId]);
      if (!target) throw new NotFoundException('Perfil não encontrado.');
      if (target.myFollow)
        return {
          response: {
            state: target.myFollow === 'ACCEPTED' ? 'following' : 'requested',
          },
          notified: false,
        };
      let status: ReturnType<typeof followDecision>;
      try {
        status = followDecision(account.id, followeeId, target.visibility);
      } catch (error) {
        badRequest(error);
      }
      await store.follow(followeeId, status);
      await store.notify(
        followeeId,
        status === 'ACCEPTED' ? 'follow' : 'follow_request',
      );
      return {
        response: {
          state: status === 'ACCEPTED' ? 'following' : 'requested',
        },
        notified: followeeId !== account.id,
      };
    });
    if (result.notified)
      this.publish([followeeId], 'social.notification.updated');
    return result.response;
  }

  unfollow(account: Account, followeeId: string) {
    return this.run(account, (store) => store.unfollow(followeeId));
  }

  async respondRequest(account: Account, followerId: string, accept: boolean) {
    const notified = await this.run(account, async (store) => {
      if (accept) {
        if (await store.acceptRequest(followerId)) {
          await store.notify(followerId, 'follow_accepted');
          return followerId !== account.id;
        }
      } else {
        await store.removeFollower(followerId);
      }
      return false;
    });
    if (notified) this.publish([followerId], 'social.notification.updated');
  }

  removeFollower(account: Account, followerId: string) {
    return this.run(account, (store) => store.removeFollower(followerId));
  }

  // --- Publicações ------------------------------------------------------------------
  feed(account: Account) {
    return this.run(account, async (store) => {
      const bundle = await this.postBundle(
        store,
        await store.posts({ feed: true, limit: FEED_LIMIT * 2 }),
      );
      return { ...bundle, posts: bundle.posts.slice(0, FEED_LIMIT) };
    });
  }

  /**
   * Links que a comunidade postou sobre um assunto (BR-RECO-001), só dos posts que a conta pode
   * ver: vêm antes das recomendações da busca na web.
   */
  topicLinks(account: Account, topicId: string) {
    if (!isUuid(topicId)) badRequest(new Error('topicId inválido.'));
    return this.run(account, async (store) => {
      const visible = this.visiblePosts(
        store,
        await store.posts({ topicId, feed: true, limit: 40 }),
      );
      const people = new Map(
        (
          await this.people(
            store,
            visible.map((p) => p.authorId),
          )
        ).map((person) => [person.id, person]),
      );
      const seen = new Set<string>();
      const items = visible.flatMap((post) =>
        extractLinks(post.body).flatMap((link) => {
          if (seen.has(link.url)) return [];
          seen.add(link.url);
          const author = people.get(post.authorId);
          return [
            {
              ...link,
              postId: post.id,
              author: author ? { id: author.id, name: author.name } : null,
              usefulCount: post.usefulCount,
            },
          ];
        }),
      );
      return { items: items.slice(0, 12) };
    });
  }

  saved(account: Account) {
    return this.run(account, async (store) =>
      this.postBundle(store, await store.posts({ saved: true, limit: 200 })),
    );
  }

  trendingTags(account: Account) {
    return this.run(account, (store) => store.trendingTags(20));
  }

  createPost(account: Account, body: Record<string, unknown>) {
    let post: ReturnType<typeof validatePost>;
    try {
      post = validatePost(body);
    } catch (error) {
      badRequest(error);
    }
    return this.run(account, async (store) => {
      if (post.place?.type === 'group') {
        const group = await this.requireGroup(store, post.place.id);
        if (!group.members.some((m) => m.userId === account.id)) {
          throw new ForbiddenException('Só membros publicam no grupo.');
        }
      }
      if (post.place?.type === 'community') {
        const community = (await store.communities()).find(
          (c) => c.id === post.place!.id,
        );
        if (!community?.isMember)
          throw new ForbiddenException(
            'Participe da comunidade pra publicar nela.',
          );
      }
      const id = await store.insertPost({
        kind: post.kind,
        body: post.body,
        topicId: post.topic?.id ?? null,
        topicLabel: post.topic?.label ?? null,
        tags: post.tags,
        visibility: post.visibility,
        communityId: post.place?.type === 'community' ? post.place.id : null,
        groupId: post.place?.type === 'group' ? post.place.id : null,
      });
      return this.postBundle(store, await store.posts({ ids: [id], limit: 1 }));
    });
  }

  postThread(account: Account, postId: string) {
    return this.run(account, async (store) => {
      const row = await this.requirePost(store, postId);
      const comments = await store.comments([postId]);
      const bundle = await this.postBundle(store, [row]);
      const commentPeople = await this.people(
        store,
        comments.map((c) => c.authorId),
      );
      return {
        ...bundle,
        comments: comments.map((c) => this.comment(c)),
        people: [...bundle.people, ...commentPeople],
      };
    });
  }

  deletePost(account: Account, postId: string) {
    return this.run(account, async (store) => {
      if (!(await store.deletePost(postId)))
        throw new ForbiddenException('Só quem publicou pode excluir.');
    });
  }

  setPostUseful(account: Account, postId: string, on: boolean) {
    return this.run(account, async (store) => {
      const row = await this.requirePost(store, postId);
      if (!canMarkUseful(account.id, row.authorId))
        throw new ForbiddenException('Não vale na própria publicação.');
      await store.setPostUseful(postId, on);
    });
  }

  setSaved(account: Account, postId: string, on: boolean) {
    return this.run(account, async (store) => {
      await this.requirePost(store, postId);
      await store.setSaved(postId, on);
    });
  }

  report(account: Account, postId: string) {
    return this.run(account, async (store) => {
      await this.requirePost(store, postId);
      await store.report(postId);
    });
  }

  async addComment(account: Account, postId: string, text: unknown) {
    let body: string;
    try {
      body = validateComment(text);
    } catch (error) {
      badRequest(error);
    }
    const result = await this.run(account, async (store) => {
      const post = await this.requirePost(store, postId);
      const id = await store.insertComment(postId, body);
      await store.notify(post.authorId, 'comment', { postId });
      const comment = await store.comment(id);
      return {
        response: {
          comment: this.comment(comment!),
          people: await this.people(store, [account.id]),
        },
        recipientId: post.authorId,
      };
    });
    if (result.recipientId !== account.id) {
      this.publish([result.recipientId], 'social.notification.updated');
    }
    return result.response;
  }

  deleteComment(account: Account, commentId: string) {
    return this.run(account, async (store) => {
      if (!(await store.deleteComment(commentId)))
        throw new ForbiddenException('Só quem comentou pode excluir.');
    });
  }

  setCommentUseful(account: Account, commentId: string, on: boolean) {
    return this.run(account, async (store) => {
      const comment = await store.comment(commentId);
      if (!comment) throw new NotFoundException('Comentário não encontrado.');
      await this.requirePost(store, comment.postId);
      if (!canMarkUseful(account.id, comment.authorId))
        throw new ForbiddenException('Não vale no próprio comentário.');
      await store.setCommentUseful(commentId, on);
    });
  }

  async setAcceptedAnswer(
    account: Account,
    postId: string,
    commentId: string | null,
  ) {
    const recipientId = await this.run(account, async (store) => {
      const post = await this.requirePost(store, postId);
      if (commentId === null) {
        if (post.authorId !== account.id) throw new ForbiddenException();
        await store.setAcceptedComment(postId, null);
        return null;
      }
      // Id malformado não chega ao banco (o cast para uuid viraria 500).
      const comment = UUID_PATTERN.test(commentId)
        ? await store.comment(commentId)
        : null;
      if (!comment || comment.postId !== postId)
        throw new NotFoundException('Comentário não encontrado.');
      if (
        !canAcceptAnswer({
          viewerId: account.id,
          postAuthorId: post.authorId,
          postKind: post.kind,
          commentAuthorId: comment.authorId,
        })
      ) {
        throw new ForbiddenException(
          'Só quem perguntou marca a resposta aceita.',
        );
      }
      await store.setAcceptedComment(postId, commentId);
      await store.notify(comment.authorId, 'answer_accepted', { postId });
      return comment.authorId;
    });
    if (recipientId && recipientId !== account.id) {
      this.publish([recipientId], 'social.notification.updated');
    }
  }

  // --- Comunidades --------------------------------------------------------------------
  communities(account: Account) {
    return this.run(account, async (store) => {
      const communities = await store.communities();
      return {
        communities,
        people: await this.people(
          store,
          communities.flatMap((c) => c.moderators),
        ),
      };
    });
  }

  /** BR-SOCIAL-015: qualquer aluno cria; o criador modera; limite e filtro de texto no Core. */
  createCommunity(account: Account, body: Record<string, unknown>) {
    return this.run(account, async (store) => {
      let community: ValidCommunity;
      try {
        community = validateCommunity(body, {
          createdCount: await store.createdCommunityCount(),
          limit: communityCreateLimit(account.plan ?? 'free', account.role),
        });
      } catch (error) {
        badRequest(error);
      }
      let suffix = 0;
      while (
        await store.communitySlugTaken(communitySlug(community.name, suffix))
      ) {
        suffix += 1;
        if (suffix > 50)
          throw new ConflictException(
            'Já existe uma comunidade com esse nome.',
          );
      }
      const id = await store.insertCommunity({
        ...community,
        slug: communitySlug(community.name, suffix),
      });
      const communities = await store.communities();
      return {
        community: communities.find((c) => c.id === id)!,
        communities,
        people: await this.people(
          store,
          communities.flatMap((c) => c.moderators),
        ),
      };
    });
  }

  /** BR-SOCIAL-016: denúncia de grupo/comunidade vira feedback para a equipe (painel). */
  async reportSpace(
    account: Account,
    kind: 'group' | 'community',
    id: string,
    body: { reason?: unknown; comment?: unknown },
  ): Promise<void> {
    if (!this.feedback) {
      throw new ServiceUnavailableException(
        'A denúncia exige o banco de dados.',
      );
    }
    const name = await this.run(account, async (store) => {
      if (kind === 'group') return (await this.requireGroup(store, id)).name;
      const community = (await store.communities()).find((c) => c.id === id);
      if (!community) throw new NotFoundException('Comunidade não encontrada.');
      return community.name;
    });
    let feedback: ReturnType<typeof spaceReportFeedback>;
    try {
      feedback = spaceReportFeedback({
        kind,
        id,
        name,
        reason: body.reason,
        comment: body.comment,
      });
    } catch (error) {
      badRequest(error);
    }
    await this.feedback.create(account.id, account.role, feedback, null);
  }

  setCommunityMember(account: Account, communityId: string, on: boolean) {
    return this.run(account, async (store) => {
      const community = (await store.communities()).find(
        (c) => c.id === communityId,
      );
      if (!community) throw new NotFoundException('Comunidade não encontrada.');
      if (
        on &&
        !community.isMember &&
        !communityHasRoom(community.membersCount)
      ) {
        throw new ConflictException(
          `Esta comunidade atingiu o limite de ${COMMUNITY_MEMBER_LIMIT} participantes.`,
        );
      }
      await store.setCommunityMember(communityId, on);
    });
  }

  communityPosts(account: Account, communityId: string) {
    return this.run(account, async (store) =>
      this.postBundle(
        store,
        await store.posts({ communityId, limit: FEED_LIMIT }),
      ),
    );
  }

  // --- Grupos ---------------------------------------------------------------------------
  private async groupBundle(store: SocialStore, rows: GroupRow[]) {
    const groups = rows.map((row) => this.group(store.viewerId, row));
    const people = await this.people(
      store,
      groups.flatMap((g) => [...g.members, ...g.requests]),
    );
    return { groups, people };
  }

  groups(account: Account) {
    return this.run(account, async (store) =>
      this.groupBundle(store, await store.groups({ all: true })),
    );
  }

  groupDetail(account: Account, groupId: string) {
    return this.run(account, async (store) =>
      this.groupBundle(store, [await this.requireGroup(store, groupId)]),
    );
  }

  createGroup(account: Account, body: Record<string, unknown>) {
    return this.run(account, async (store) => {
      const isCommunityMember =
        typeof body.communityId === 'string' &&
        (await store.communities()).some(
          (c) => c.id === body.communityId && c.isMember,
        );
      let group: ReturnType<typeof validateGroup>;
      try {
        group = validateGroup(body, { isCommunityMember });
      } catch (error) {
        badRequest(error);
      }
      const id = await store.insertGroup({
        ...group,
        inviteCode: inviteCodeFor(group.name, randomBytes(3).toString('hex')),
      });
      await store.addGroupMember(id, account.id, 'admin');
      await store.ensureGroupConversation(id);
      return this.groupBundle(store, [await this.requireGroup(store, id)]);
    });
  }

  async updateGroupImages(
    account: Account,
    groupId: string,
    body: Record<string, unknown>,
  ) {
    let images: { avatarUrl?: string | null; coverUrl?: string | null };
    try {
      images = {
        ...('avatarUrl' in body
          ? { avatarUrl: validateImage(body.avatarUrl, 'avatar') }
          : {}),
        ...('coverUrl' in body
          ? { coverUrl: validateImage(body.coverUrl, 'cover') }
          : {}),
      };
    } catch (error) {
      badRequest(error);
    }
    const previous = await this.run(account, async (store) => {
      const group = await this.requireGroup(store, groupId);
      if (
        !group.members.some(
          (member) => member.userId === account.id && member.role === 'admin',
        )
      ) {
        throw new ForbiddenException('Só admins alteram o grupo.');
      }
      return { avatarUrl: group.avatarUrl, coverUrl: group.coverUrl };
    });
    await this.screenImages(account, images);
    const stored = await this.storeImages(images);
    try {
      const response = await this.run(account, async (store) => {
        const group = await this.requireGroup(store, groupId);
        if (
          !group.members.some(
            (m) => m.userId === account.id && m.role === 'admin',
          )
        ) {
          throw new ForbiddenException('Só admins alteram o grupo.');
        }
        await store.updateGroupImages(groupId, stored.values);
        return this.groupBundle(store, [
          await this.requireGroup(store, groupId),
        ]);
      });
      await this.removeReplacedImages(previous, stored.values);
      return response;
    } catch (error) {
      await this.removeKeys(stored.createdKeys);
      throw error;
    }
  }

  async deleteGroup(account: Account, groupId: string) {
    const group = await this.run(account, async (store) => {
      const [row] = await store.groups({ ids: [groupId] });
      if (!(await store.deleteGroup(groupId)))
        throw new ForbiddenException('Só admins excluem o grupo.');
      return row;
    });
    this.publishGroup(group?.members.map((m) => m.userId) ?? [], groupId);
    await this.removeKeys(
      [
        mediaStorageKey(group?.avatarUrl),
        mediaStorageKey(group?.coverUrl),
      ].filter((key): key is string => key !== null),
    );
  }

  async joinGroup(account: Account, groupId: string) {
    const result = await this.run(account, async (store) => {
      const group = await this.requireGroup(store, groupId);
      const members = group.members.map((m) => m.userId);
      if (members.includes(account.id))
        return { response: { role: 'member' as const }, notified: [] };
      if (joinDecision(group.privacy) === 'member') {
        assertGroupRoom(group.members.length);
        await store.addGroupMember(groupId, account.id, 'member');
        return {
          response: { role: 'member' as const },
          notified: [],
          joined: members,
        };
      }
      const notified: string[] = [];
      if (!group.requests.includes(account.id)) {
        await store.addGroupRequest(groupId);
        for (const admin of group.members.filter((m) => m.role === 'admin')) {
          await store.notify(admin.userId, 'group_request', { groupId });
          if (admin.userId !== account.id) notified.push(admin.userId);
        }
      }
      return { response: { role: 'requested' as const }, notified };
    });
    this.publish(result.notified, 'social.notification.updated');
    if ('joined' in result && result.joined)
      this.publishGroup([...result.joined, account.id], groupId);
    return result.response;
  }

  cancelGroupRequest(account: Account, groupId: string) {
    return this.run(account, (store) =>
      store.removeGroupRequest(groupId, account.id),
    );
  }

  async leaveGroup(account: Account, groupId: string) {
    const members = await this.run(account, async (store) => {
      const group = await this.requireGroup(store, groupId);
      const role =
        group.members.find((m) => m.userId === account.id)?.role ?? null;
      const admins = group.members.filter((m) => m.role === 'admin').length;
      if (!canLeaveGroup(role, admins)) {
        throw new BadRequestException(
          'Você é o único admin: exclua o grupo ou passe a admin pra alguém antes.',
        );
      }
      await store.removeGroupMember(groupId, account.id);
      return group.members.map((m) => m.userId);
    });
    this.publishGroup(members, groupId);
  }

  inviteInfo(account: Account, code: string) {
    return this.run(account, async (store) => {
      const [row] = await store.groups({ inviteCode: code });
      if (!row) throw new NotFoundException('Convite inválido.');
      return this.groupBundle(store, [row]);
    });
  }

  /** Link de convite entra direto, mesmo em grupo fechado. */
  async joinByInvite(account: Account, code: string) {
    let members: string[] = [];
    const bundle = await this.run(account, async (store) => {
      const [row] = await store.groups({ inviteCode: code });
      if (!row) throw new NotFoundException('Convite inválido.');
      const already = row.members.some((m) => m.userId === account.id);
      if (!already) assertGroupRoom(row.members.length);
      await store.addGroupMember(row.id, account.id, 'member');
      await store.removeGroupRequest(row.id, account.id);
      members = row.members.map((m) => m.userId);
      return this.groupBundle(store, [await this.requireGroup(store, row.id)]);
    });
    this.publishGroup([...members, account.id], bundle.groups[0]?.id ?? '');
    return bundle;
  }

  async respondGroupRequest(
    account: Account,
    groupId: string,
    userId: string,
    approve: boolean,
  ) {
    let members: string[] = [];
    const notified = await this.run(account, async (store) => {
      const group = await this.requireGroup(store, groupId);
      members = group.members.map((m) => m.userId);
      if (
        !group.members.some(
          (m) => m.userId === account.id && m.role === 'admin',
        )
      ) {
        throw new ForbiddenException('Só admins respondem pedidos.');
      }
      if (!group.requests.includes(userId))
        throw new NotFoundException('Pedido não encontrado.');
      if (approve) {
        assertGroupRoom(group.members.length);
        await store.addGroupMember(groupId, userId, 'member');
        await store.notify(userId, 'group_approved', { groupId });
      }
      await store.removeGroupRequest(groupId, userId);
      return approve && userId !== account.id;
    });
    if (notified) this.publish([userId], 'social.notification.updated');
    if (approve) this.publishGroup([...members, userId], groupId);
  }

  async removeGroupMember(account: Account, groupId: string, userId: string) {
    const members = await this.run(account, async (store) => {
      const group = await this.requireGroup(store, groupId);
      if (userId === account.id)
        throw new BadRequestException('Use "sair do grupo".');
      if (
        !group.members.some(
          (m) => m.userId === account.id && m.role === 'admin',
        )
      ) {
        throw new ForbiddenException('Só admins removem membros.');
      }
      await store.removeGroupMember(groupId, userId);
      return group.members.map((m) => m.userId);
    });
    // Inclui quem saiu: o chat dele fecha na hora, sem recarregar a página.
    this.publishGroup(members, groupId);
  }

  groupPosts(account: Account, groupId: string) {
    return this.run(account, async (store) =>
      this.postBundle(store, await store.posts({ groupId, limit: FEED_LIMIT })),
    );
  }

  // --- Mensagens ---------------------------------------------------------------------
  private async conversationBundle(
    store: SocialStore,
    rows: ConversationRow[],
  ) {
    const conversations = rows.map((row) => this.conversation(row));
    const groupIds = rows
      .map((r) => r.groupId)
      .filter((id): id is string => !!id);
    const groups = groupIds.length ? await store.groups({ ids: groupIds }) : [];
    const people = await this.people(store, [
      ...rows
        .flatMap((r) => [r.userA, r.userB])
        .filter((id): id is string => !!id),
      ...rows.flatMap((r) => r.messages.map((m) => m.senderId)),
    ]);
    return {
      conversations,
      groups: groups.map((g) => this.group(store.viewerId, g)),
      people,
    };
  }

  conversations(account: Account) {
    return this.run(account, async (store) => {
      // Chat de todo grupo em que a pessoa está aparece, mesmo vazio.
      const myGroups = (await store.groups({ all: true })).filter((g) =>
        g.members.some((m) => m.userId === account.id),
      );
      let all = await store.conversations({});
      const missing = myGroups.filter(
        (g) => !all.some((c) => c.groupId === g.id),
      );
      if (missing.length) {
        for (const group of missing)
          await store.ensureGroupConversation(group.id);
        all = await store.conversations({});
      }
      const rows = all.filter(
        // Conversa direta apagada (sem mensagem nova) some da lista.
        (row) =>
          row.kind === 'group' || row.messages.length > 0 || !row.clearedAt,
      );
      return this.conversationBundle(store, rows);
    });
  }

  openDirect(account: Account, otherId: string) {
    return this.run(account, async (store) => {
      const existing = await store.findDirect(otherId);
      if (existing)
        return this.conversationBundle(
          store,
          await store.conversations({ ids: [existing] }),
        );
      if (
        !canSendDirect({
          senderId: account.id,
          recipientId: otherId,
          areFriends: await this.areFriends(store, otherId),
        })
      ) {
        throw new ForbiddenException(
          'Só amigos (vocês se seguem) trocam mensagens.',
        );
      }
      const id = await store.insertDirect(otherId);
      return this.conversationBundle(
        store,
        await store.conversations({ ids: [id] }),
      );
    });
  }

  async sendMessage(account: Account, conversationId: string, text: unknown) {
    let body: string;
    try {
      body = validateMessage(text);
    } catch (error) {
      badRequest(error);
    }
    const analysis = analyzeMessage(body);
    const result = await this.run(account, async (store) => {
      const [row] = await store.conversations({ ids: [conversationId] });
      if (!row) throw new NotFoundException('Conversa não encontrada.');
      const direct = row.kind !== 'group';
      if (!direct) {
        const group = await this.requireGroup(store, row.groupId!);
        if (
          !canUseGroupChat(group.members.some((m) => m.userId === account.id))
        ) {
          throw new ForbiddenException('Só membros escrevem aqui.');
        }
      } else {
        const otherId = row.userA === account.id ? row.userB! : row.userA!;
        if (
          !canSendDirect({
            senderId: account.id,
            recipientId: otherId,
            areFriends: await this.areFriends(store, otherId),
          })
        ) {
          throw new ForbiddenException(
            'Só amigos (vocês se seguem) trocam mensagens.',
          );
        }
      }

      const level = suspicionLevel(await store.safetyEvents(), new Date());
      if (direct && !canSendDirectMessages(level)) {
        throw new ForbiddenException({
          code: 'MESSAGING_RESTRICTED',
          message:
            'Suas mensagens diretas estão temporariamente limitadas por sinais de risco na conta. Elas voltam sozinhas com o tempo; se acha que é um engano, fale com o suporte.',
        });
      }

      if (analysis.verdict === 'block') {
        // A mensagem não é guardada nem entregue; só a ocorrência fica registrada.
        // Lançar aqui desfaria a transação e perderia a ocorrência: devolve o sinal.
        await store.recordSafetyEvent({
          kind: safetyEventFor('SEXUAL_CONTENT'),
          conversationId,
        });
        return { blocked: true as const };
      }

      const messageId = await store.insertMessage(conversationId, body, {
        flags: analysis.flags,
        level,
      });
      if (analysis.flags.includes('CONTACT_EXCHANGE')) {
        await store.recordSafetyEvent({
          kind: safetyEventFor('CONTACT_EXCHANGE'),
          conversationId,
          messageId,
        });
      }
      const recipientIds =
        row.kind === 'group'
          ? (await this.requireGroup(store, row.groupId!)).members.map(
              (member) => member.userId,
            )
          : [row.userA!, row.userB!];
      return {
        blocked: false as const,
        messageId,
        bundle: await this.conversationBundle(
          store,
          await store.conversations({ ids: [conversationId] }),
        ),
        recipientIds,
        warnings: analysis.flags,
      };
    });
    if (result.blocked) {
      throw new UnprocessableEntityException({
        code: 'MESSAGE_BLOCKED',
        message:
          'Esta mensagem não foi enviada: conteúdo sexual não é permitido no Apex Student. Repetir isso limita sua conta.',
      });
    }
    // Streaming: a mensagem vai junto, e quem já tem a conversa aberta acrescenta sem recarregar.
    const message = result.bundle.conversations
      .find((c) => c.id === conversationId)
      ?.messages.find((m) => m.id === result.messageId);
    this.publish(
      result.recipientIds,
      message ? 'social.message.created' : 'social.conversation.updated',
      message ? { conversationId, message } : {},
    );
    return {
      ...result.bundle,
      ...(result.warnings.length > 0
        ? { safetyNotice: safetyNotice(result.warnings) }
        : {}),
    };
  }

  /** Denúncia de mensagem: some para quem denunciou e soma ao grau de suspeita do autor. */
  async reportMessage(
    account: Account,
    conversationId: string,
    messageId: string,
    reason: unknown,
  ) {
    const text = typeof reason === 'string' ? reason.trim().slice(0, 300) : '';
    await this.run(account, async (store) => {
      const [row] = await store.conversations({ ids: [conversationId] });
      const message = row?.messages.find((m) => m.id === messageId);
      if (!row || !message)
        throw new NotFoundException('Mensagem não encontrada.');
      const report = await store.reportMessage(messageId, text);
      if (!report) {
        throw new BadRequestException(
          'Você não pode denunciar a própria mensagem.',
        );
      }
      if (report.created) {
        await store.recordSafetyEvent({
          kind: 'REPORTED_BY_OTHER',
          userId: report.authorId,
          conversationId,
          messageId,
        });
      }
    });
  }

  async markConversation(
    account: Account,
    conversationId: string,
    state: { read?: boolean; muted?: unknown; clear?: boolean },
  ) {
    const now = new Date().toISOString();
    const others = await this.run(account, async (store) => {
      const [row] = await store.conversations({ ids: [conversationId] });
      if (!row) throw new NotFoundException('Conversa não encontrada.');
      await store.setConversationState(conversationId, {
        ...(state.read ? { lastReadAt: now } : {}),
        ...(typeof state.muted === 'boolean' ? { muted: state.muted } : {}),
        ...(state.clear ? { clearedAt: now, lastReadAt: now } : {}),
      });
      if (!state.read && !state.clear) return [];
      const participants =
        row.kind === 'group'
          ? (await this.requireGroup(store, row.groupId!)).members.map(
              (member) => member.userId,
            )
          : [row.userA!, row.userB!];
      return participants.filter((id) => id !== account.id);
    });
    this.publish([account.id], 'social.conversation.updated');
    // "Visto" ao vivo (BR-SOCIAL-014): os outros participantes sabem até onde esta conta leu.
    if (others.length) {
      this.publish(others, 'social.conversation.read', {
        conversationId,
        userId: account.id,
        lastReadAt: now,
      });
    }
  }

  // --- Notificações -------------------------------------------------------------------
  notifications(account: Account) {
    return this.run(account, async (store) => {
      const items = await store.notifications(50);
      const people = await this.people(
        store,
        items.map((n) => n.actorId).filter((id): id is string => !!id),
      );
      return { notifications: items, people };
    });
  }

  async markNotification(account: Account, id: string | 'all') {
    await this.run(account, (store) => store.markNotificationRead(id));
    this.publish([account.id], 'social.notification.updated');
  }

  async deleteNotification(account: Account, id: string) {
    await this.run(account, (store) => store.deleteNotification(id));
    this.publish([account.id], 'social.notification.updated');
  }
}

function assertGroupRoom(memberCount: number): void {
  if (!groupHasRoom(memberCount)) {
    throw new ConflictException(
      `Este grupo atingiu o limite de ${GROUP_MEMBER_LIMIT} membros.`,
    );
  }
}

function safetyNotice(flags: SafetyFlag[]) {
  return {
    flags,
    message:
      'Mensagem enviada com um aviso: não compartilhe telefone, redes sociais ou e-mail com quem você não conhece bem. Cada ocorrência é registrada e repetir isso limita a conta.',
  };
}

/** Moderação de imagem e sanção de conta, injetadas no serviço social. */
export interface ImageModeration {
  moderator: ImageModerator;
  thresholds: ModerationThresholds;
  suspendAccount(userId: string, reason: string): Promise<void>;
}
