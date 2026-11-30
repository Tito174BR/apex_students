// Cliente da rede social (/api/v1/social). Toda resposta passa por
// `normalize`: o seu id real vira "me", assim a tela reconhece o que é seu
// (posts, mensagens, membros) sem depender do id da conta.
import { apiRequest } from '@/lib/api'
import type { Community, PostDraft, PostPlace, PostTopic, SocialPerson } from '@/types/social'
import type { UserRank } from '@/types/api'

let myId: string | null = null

/** Troca o id da conta por "me" em qualquer lugar da resposta. */
export function normalize<T>(value: T, meId: string | null = myId): T {
  if (!meId) return value
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return v === meId ? 'me' : v
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    }
    return v
  }
  return walk(value) as T
}

export function setMyId(id: string | null): void {
  myId = id
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  return normalize(await apiRequest<T>(`/social${path}`, init))
}
const body = (data: unknown): RequestInit => ({ body: JSON.stringify(data) })
const put = (data?: unknown): RequestInit => ({ method: 'PUT', ...(data ? body(data) : {}) })
const post = (data?: unknown): RequestInit => ({ method: 'POST', ...(data ? body(data) : {}) })
const del: RequestInit = { method: 'DELETE' }

// --- Formas devolvidas pela API -------------------------------------------------
export type ApiPerson = SocialPerson & { coverUrl: string | null }

export interface ApiPost {
  id: string
  authorId: string
  kind: PostDraft['kind']
  body: string
  topic: PostTopic | null
  tags: string[]
  visibility: PostDraft['visibility']
  place: PostPlace | null
  createdAt: string
  usefulCount: number
  commentCount: number
  useful: boolean
  saved: boolean
  acceptedCommentId: string | null
}

export interface ApiComment {
  id: string
  postId: string
  authorId: string
  body: string
  createdAt: string
  usefulCount: number
  useful: boolean
}

export interface PostBundle {
  posts: ApiPost[]
  acceptedAnswers: ApiComment[]
  people: ApiPerson[]
}

export interface Relations {
  following: string[]
  followers: string[]
  requestsIn: string[]
  requestsOut: string[]
}

export interface ApiGroup {
  id: string
  name: string
  description: string
  privacy: 'open' | 'closed'
  topic: string
  communityId: string | null
  avatarUrl: string | null
  coverUrl: string | null
  createdAt: string
  members: string[]
  admins: string[]
  requests: string[]
  inviteCode: string
}

export interface GroupBundle {
  groups: ApiGroup[]
  people: ApiPerson[]
}

export interface ApiConversation {
  id: string
  kind: 'direct' | 'group'
  groupId: string | null
  userA: string | null
  userB: string | null
  lastReadAt: string
  /** Até onde os outros participantes leram ("visto", BR-SOCIAL-014). */
  readBy?: { userId: string; lastReadAt: string }[]
  muted: boolean
  messages: {
    id: string
    from: string
    body: string
    sentAt: string
    /** Presente quando o servidor marcou a mensagem (troca de contato). */
    safety?: { flags: string[]; level: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' }
  }[]
}

export interface ConversationBundle {
  /** Aviso ao autor quando a mensagem foi entregue com marca de segurança. */
  safetyNotice?: { flags: string[]; message: string }
  conversations: ApiConversation[]
  groups: ApiGroup[]
  people: ApiPerson[]
}

export type ApiNotificationType =
  | 'follow'
  | 'follow_request'
  | 'follow_accepted'
  | 'comment'
  | 'answer_accepted'
  | 'group_request'
  | 'group_approved'

export interface ApiNotification {
  id: string
  type: ApiNotificationType
  actorId: string | null
  postId: string | null
  groupId: string | null
  groupName: string | null
  createdAt: string
  readAt: string | null
}

export const socialApi = {
  // Perfil e pessoas
  me: async () => {
    // O id real chega aqui: guarda pra normalizar o resto.
    const data = await apiRequest<{ meId: string; relations: Relations; people: ApiPerson[] }>(
      '/social/me',
    )
    setMyId(data.meId)
    return normalize(data)
  },
  updateProfile: (data: Record<string, unknown>) =>
    call<{ ok: true; person: ApiPerson } | { ok: false; errors: Record<string, string> }>(
      '/me/profile',
      put(data),
    ),
  updateRank: (data: { masterySum: number; overdueReviews: number }) =>
    call<UserRank>('/me/rank', put(data)),
  people: (q: string, goals: string[] = []) =>
    call<{ people: ApiPerson[]; suggestions: string[] }>(
      `/people?q=${encodeURIComponent(q)}&goals=${encodeURIComponent(goals.join(','))}`,
    ),
  personByHandle: (handle: string) =>
    call<PostBundle & { person: ApiPerson }>(`/people/by-handle/${encodeURIComponent(handle)}`),
  connections: (userId: string, kind: 'followers' | 'following') =>
    call<{ ids: string[]; people: ApiPerson[] }>(`/people/${userId}/${kind}`),
  follow: (userId: string) =>
    call<{ state: 'following' | 'requested' }>(`/follows/${userId}`, put()),
  unfollow: (userId: string) => call<void>(`/follows/${userId}`, del),
  acceptRequest: (userId: string) => call<void>(`/requests/${userId}/accept`, post()),
  declineRequest: (userId: string) => call<void>(`/requests/${userId}/decline`, post()),
  removeFollower: (userId: string) => call<void>(`/followers/${userId}`, del),

  // Publicações
  feed: () => call<PostBundle>('/feed'),
  saved: () => call<PostBundle>('/saved'),
  trending: () => call<{ tag: string; count: number }[]>('/tags/trending'),
  createPost: (draft: PostDraft) => call<PostBundle>('/posts', post(draft)),
  post: (id: string) => call<PostBundle & { comments: ApiComment[] }>(`/posts/${id}`),
  deletePost: (id: string) => call<void>(`/posts/${id}`, del),
  setUseful: (id: string, on: boolean) => call<void>(`/posts/${id}/useful`, on ? put() : del),
  setSaved: (id: string, on: boolean) => call<void>(`/posts/${id}/saved`, on ? put() : del),
  report: (id: string) => call<void>(`/posts/${id}/report`, post()),
  setAccepted: (id: string, commentId: string | null) =>
    call<void>(`/posts/${id}/accepted`, put({ commentId })),
  addComment: (id: string, text: string) =>
    call<{ comment: ApiComment; people: ApiPerson[] }>(
      `/posts/${id}/comments`,
      post({ body: text }),
    ),
  deleteComment: (id: string) => call<void>(`/comments/${id}`, del),
  setCommentUseful: (id: string, on: boolean) =>
    call<void>(`/comments/${id}/useful`, on ? put() : del),

  // Comunidades
  communities: () => call<{ communities: Community[]; people: ApiPerson[] }>('/communities'),
  reportGroup: (id: string, data: { reason: string; comment?: string }) =>
    call<void>(`/groups/${id}/report`, post(data)),
  reportCommunity: (id: string, data: { reason: string; comment?: string }) =>
    call<void>(`/communities/${id}/report`, post(data)),
  createCommunity: (data: {
    name: string
    description: string
    icon: string
    goals: string[]
    rules: string[]
  }) =>
    call<{ community: Community; communities: Community[]; people: ApiPerson[] }>(
      '/communities',
      post(data),
    ),
  setCommunityMember: (id: string, on: boolean) =>
    call<void>(`/communities/${id}/membership`, on ? put() : del),
  communityPosts: (id: string) => call<PostBundle>(`/communities/${id}/posts`),

  // Grupos
  groups: () => call<GroupBundle>('/groups'),
  group: (id: string) => call<GroupBundle>(`/groups/${id}`),
  createGroup: (data: Record<string, unknown>) => call<GroupBundle>('/groups', post(data)),
  updateGroupImages: (id: string, data: { avatarUrl?: string | null; coverUrl?: string | null }) =>
    call<GroupBundle>(`/groups/${id}/images`, { method: 'PATCH', ...body(data) }),
  deleteGroup: (id: string) => call<void>(`/groups/${id}`, del),
  joinGroup: (id: string) => call<{ role: 'member' | 'requested' }>(`/groups/${id}/join`, post()),
  cancelGroupRequest: (id: string) => call<void>(`/groups/${id}/request`, del),
  leaveGroup: (id: string) => call<void>(`/groups/${id}/leave`, post()),
  respondGroupRequest: (id: string, userId: string, approve: boolean) =>
    call<void>(`/groups/${id}/requests/${userId}/${approve ? 'approve' : 'decline'}`, post()),
  removeGroupMember: (id: string, userId: string) =>
    call<void>(`/groups/${id}/members/${userId}`, del),
  groupPosts: (id: string) => call<PostBundle>(`/groups/${id}/posts`),
  invite: (code: string) => call<GroupBundle>(`/invites/${encodeURIComponent(code)}`),
  joinByInvite: (code: string) => call<GroupBundle>(`/invites/${encodeURIComponent(code)}`, post()),

  // Mensagens
  conversations: () => call<ConversationBundle>('/conversations'),
  openDirect: (userId: string) =>
    call<ConversationBundle>(`/conversations/direct/${userId}`, post()),
  sendMessage: (id: string, text: string) =>
    call<ConversationBundle>(`/conversations/${id}/messages`, post({ body: text })),
  reportMessage: (conversationId: string, messageId: string, reason = '') =>
    call<void>(`/conversations/${conversationId}/messages/${messageId}/report`, post({ reason })),
  markRead: (id: string) => call<void>(`/conversations/${id}/read`, post()),
  setMuted: (id: string, muted: boolean) =>
    call<void>(`/conversations/${id}/muted`, put({ muted })),
  clearConversation: (id: string) => call<void>(`/conversations/${id}`, del),

  // Notificações
  notifications: () =>
    call<{ notifications: ApiNotification[]; people: ApiPerson[] }>('/notifications'),
  markNotificationRead: (id: string) => call<void>(`/notifications/${id}/read`, post()),
  markAllNotificationsRead: () => call<void>('/notifications/read-all', post()),
  deleteNotification: (id: string) => call<void>(`/notifications/${id}`, del),
}
