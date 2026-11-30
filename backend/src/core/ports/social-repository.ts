import type {
  SafetyEvent,
  SafetyEventKind,
  SafetyFlag,
  SuspicionLevel,
} from '../social/message-safety.js';
// Porta da camada social. O adaptador (Postgres) executa cada operação numa
// transação com o contexto RLS do usuário; as regras ficam em core/social.
import type { FollowStatus } from '../social/relationships.js';
import type { GroupPrivacy, GroupRole } from '../social/groups.js';
import type { PostKind, PostVisibility } from '../social/content.js';
import type {
  ProfileCover,
  ProfileLink,
  ProfileVisibility,
} from '../social/public-profile.js';

export const SOCIAL_REPOSITORY = Symbol('SOCIAL_REPOSITORY');

export interface ProfileRow {
  userId: string;
  name: string;
  username: string;
  discriminator: string;
  headline: string;
  bio: string;
  links: ProfileLink[];
  visibility: ProfileVisibility;
  coverPreset: ProfileCover;
  avatarUrl: string | null;
  coverUrl: string | null;
  goals: { goal: string; label: string }[];
  rankPoints: number;
  lastSeenAt: string | null;
  /** Relação do leitor com essa pessoa. */
  myFollow: FollowStatus | null;
  followsMe: boolean;
  followersCount: number;
  followingCount: number;
  /** Participou do programa beta (selo no perfil). */
  isBeta: boolean;
  /** Equipe fundadora (selo "Fundador" no lugar do Beta). */
  isFounder: boolean;
  /** Grau de suspeita da conta (só médio e alto aparecem para os outros). */
  riskLevel: SuspicionLevel;
}

export interface PostRow {
  id: string;
  authorId: string;
  kind: PostKind;
  body: string;
  topicId: string | null;
  topicLabel: string | null;
  tags: string[];
  visibility: PostVisibility;
  communityId: string | null;
  groupId: string | null;
  acceptedCommentId: string | null;
  createdAt: string;
  usefulCount: number;
  commentCount: number;
  useful: boolean;
  saved: boolean;
  /** Fatos pra regra de visibilidade (canViewPost). */
  followsAuthor: boolean;
  isGroupMember: boolean;
  authorVisibility: ProfileVisibility;
}

export interface CommentRow {
  id: string;
  postId: string;
  authorId: string;
  body: string;
  createdAt: string;
  usefulCount: number;
  useful: boolean;
}

export interface CommunityRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  goals: string[];
  rules: string[];
  membersCount: number;
  isMember: boolean;
  moderators: string[];
}

export interface GroupRow {
  id: string;
  name: string;
  description: string;
  privacy: GroupPrivacy;
  topic: string;
  communityId: string | null;
  inviteCode: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  createdAt: string;
  members: { userId: string; role: GroupRole }[];
  requests: string[];
}

export interface ConversationRow {
  id: string;
  kind: 'direct' | 'group';
  userA: string | null;
  userB: string | null;
  groupId: string | null;
  lastReadAt: string;
  /** Até onde os OUTROS participantes leram (BR-SOCIAL-014, "visto"). */
  readBy: { userId: string; lastReadAt: string }[];
  muted: boolean;
  clearedAt: string | null;
  messages: {
    id: string;
    senderId: string;
    body: string;
    createdAt: string;
    safetyFlags: SafetyFlag[];
    safetyLevel: SuspicionLevel;
  }[];
}

export type NotificationType =
  | 'follow'
  | 'follow_request'
  | 'follow_accepted'
  | 'comment'
  | 'answer_accepted'
  | 'group_request'
  | 'group_approved';

export interface NotificationRow {
  id: string;
  type: NotificationType;
  actorId: string | null;
  postId: string | null;
  groupId: string | null;
  groupName: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ProfileSeed {
  name: string;
  username: string;
  discriminator: string;
}

export interface ProfileUpdate {
  headline: string;
  bio: string;
  links: ProfileLink[];
  visibility: ProfileVisibility;
  coverPreset: ProfileCover;
  goals: { goal: string; label: string }[];
  avatarUrl?: string | null;
  coverUrl?: string | null;
}

/** Operações disponíveis dentro de uma transação de um usuário. */
export interface SocialStore {
  readonly viewerId: string;
  // Perfis
  upsertProfile(seed: ProfileSeed): Promise<void>;
  touchPresence(): Promise<void>;
  updateProfile(update: ProfileUpdate): Promise<void>;
  updateRankPoints(points: number): Promise<void>;
  profiles(ids: string[]): Promise<ProfileRow[]>;
  profileByHandle(
    username: string,
    discriminator: string,
  ): Promise<ProfileRow | null>;
  searchProfiles(term: string, limit: number): Promise<ProfileRow[]>;
  // Seguir
  relations(): Promise<{
    following: string[];
    followers: string[];
    requestsIn: string[];
    requestsOut: string[];
  }>;
  followersOf(userId: string): Promise<string[]>;
  followingOf(userId: string): Promise<string[]>;
  follow(followeeId: string, status: FollowStatus): Promise<void>;
  unfollow(followeeId: string): Promise<void>;
  acceptRequest(followerId: string): Promise<boolean>;
  removeFollower(followerId: string): Promise<boolean>;
  // Publicações
  insertPost(post: {
    kind: PostKind;
    body: string;
    topicId: string | null;
    topicLabel: string | null;
    tags: string[];
    visibility: PostVisibility;
    communityId: string | null;
    groupId: string | null;
  }): Promise<string>;
  posts(filter: {
    ids?: string[];
    authorId?: string;
    communityId?: string;
    groupId?: string;
    /** Posts marcados com o assunto (id do catálogo no fim do `topic_id` do post). */
    topicId?: string;
    feed?: boolean;
    saved?: boolean;
    limit: number;
  }): Promise<PostRow[]>;
  deletePost(postId: string): Promise<boolean>;
  setPostUseful(postId: string, on: boolean): Promise<void>;
  setSaved(postId: string, on: boolean): Promise<void>;
  report(postId: string): Promise<void>;
  setAcceptedComment(postId: string, commentId: string | null): Promise<void>;
  trendingTags(limit: number): Promise<{ tag: string; count: number }[]>;
  insertComment(postId: string, body: string): Promise<string>;
  comments(postIds: string[]): Promise<CommentRow[]>;
  comment(commentId: string): Promise<CommentRow | null>;
  deleteComment(commentId: string): Promise<boolean>;
  setCommentUseful(commentId: string, on: boolean): Promise<void>;
  // Comunidades
  communities(): Promise<CommunityRow[]>;
  setCommunityMember(communityId: string, on: boolean): Promise<void>;
  /** Comunidades criadas pela conta (BR-SOCIAL-015, limite por conta). */
  createdCommunityCount(): Promise<number>;
  communitySlugTaken(slug: string): Promise<boolean>;
  /** Cria em nome da conta e a coloca como moderadora; devolve o id. */
  insertCommunity(input: {
    slug: string;
    name: string;
    description: string;
    icon: string;
    goals: string[];
    rules: string[];
  }): Promise<string>;
  // Grupos
  insertGroup(group: {
    name: string;
    description: string;
    privacy: GroupPrivacy;
    topic: string;
    communityId: string | null;
    inviteCode: string;
  }): Promise<string>;
  groups(filter: {
    ids?: string[];
    all?: boolean;
    inviteCode?: string;
    communityId?: string;
  }): Promise<GroupRow[]>;
  updateGroupImages(
    groupId: string,
    images: { avatarUrl?: string | null; coverUrl?: string | null },
  ): Promise<void>;
  deleteGroup(groupId: string): Promise<boolean>;
  addGroupMember(
    groupId: string,
    userId: string,
    role: GroupRole,
  ): Promise<void>;
  removeGroupMember(groupId: string, userId: string): Promise<void>;
  addGroupRequest(groupId: string): Promise<void>;
  removeGroupRequest(groupId: string, userId: string): Promise<void>;
  // Mensagens
  conversations(filter: { ids?: string[] }): Promise<ConversationRow[]>;
  findDirect(otherId: string): Promise<string | null>;
  insertDirect(otherId: string): Promise<string>;
  ensureGroupConversation(groupId: string): Promise<string>;
  insertMessage(
    conversationId: string,
    body: string,
    safety?: { flags: SafetyFlag[]; level: SuspicionLevel },
  ): Promise<string>;
  /** Ocorrências de segurança do próprio usuário nos últimos 30 dias. */
  safetyEvents(): Promise<SafetyEvent[]>;
  recordSafetyEvent(input: {
    kind: SafetyEventKind;
    userId?: string;
    conversationId?: string | null;
    messageId?: string | null;
  }): Promise<void>;
  /** Retira pontos de rank da própria conta (penalidade); nunca abaixo de zero. */
  deductRankPoints(points: number): Promise<void>;
  /** Registra a denúncia; devolve o autor e se ela é nova, ou null se a mensagem não é denunciável. */
  reportMessage(
    messageId: string,
    reason: string,
  ): Promise<{ authorId: string; created: boolean } | null>;
  setConversationState(
    conversationId: string,
    state: { lastReadAt?: string; muted?: boolean; clearedAt?: string },
  ): Promise<void>;
  // Notificações
  notify(
    recipientId: string,
    type: NotificationType,
    refs?: { postId?: string; groupId?: string },
  ): Promise<void>;
  notifications(limit: number): Promise<NotificationRow[]>;
  markNotificationRead(id: string | 'all'): Promise<void>;
  deleteNotification(id: string): Promise<void>;
}

export interface SocialRepository {
  run<T>(
    account: { id: string; role: string },
    operation: (store: SocialStore) => Promise<T>,
  ): Promise<T>;
}
