import type { UserRank } from '@/types/api'

// Camada social (comunidade). Formas usadas pela tela; os dados vêm da API
// /api/v1/social (lib/socialApi.ts). O seu próprio id aparece como "me".

/**
 * Tipo de publicação. "Dúvida" pode ter uma resposta aceita pelo autor;
 * "material" é resumo/mapa/lista; "discussão" é conversa aberta.
 */
export type PostKind = 'duvida' | 'material' | 'discussao'

export type PostVisibility = 'public' | 'followers'

export interface SocialAuthor {
  id: string
  name: string
  /** "usuario-1234" — mesmo formato do link /u/:handle. */
  handle: string
  headline: string
  avatarUrl?: string | null
}

export interface PostTopic {
  /** Id do assunto ("disciplina:assunto") quando vem da trilha. */
  id?: string
  label: string
}

export interface SocialComment {
  id: string
  postId: string
  author: SocialAuthor
  body: string
  createdAt: string
  usefulCount: number
  /** O usuário atual marcou como útil. */
  useful: boolean
}

/** Onde a publicação foi feita: feed geral (null), comunidade ou grupo. */
export type PostPlace = { type: 'community'; id: string } | { type: 'group'; id: string }

export interface SocialPost {
  id: string
  author: SocialAuthor
  kind: PostKind
  body: string
  topic: PostTopic | null
  /** Chaves das hashtags do texto (sem "#", sem acento, minúsculas). */
  tags: string[]
  visibility: PostVisibility
  createdAt: string
  usefulCount: number
  commentCount: number
  useful: boolean
  saved: boolean
  /** Dúvida: comentário marcado como resposta pelo autor do post. */
  acceptedCommentId: string | null
  /** Ausente/null = feed geral. Post de grupo só aparece dentro do grupo. */
  place?: PostPlace | null
}

export interface PostDraft {
  kind: PostKind
  body: string
  topic: PostTopic | null
  visibility: PostVisibility
  place: PostPlace | null
}

export type PersonVisibility = 'public' | 'followers' | 'private'

/** Perfil de outra pessoa como aparece pra quem vê. */
export interface SocialPerson extends SocialAuthor {
  bio: string
  /** Objetivos públicos: tipo (ENEM, técnico…) e nome do foco. */
  goals: { goal: string; label: string }[]
  visibility: PersonVisibility
  /** Elo calculado pelo backend (core/social/rank.ts). */
  rank: UserRank
  coverUrl?: string | null
  coverPreset?: string
  links?: { label: string; url: string }[]
  /** Relação de quem vê com essa pessoa (calculada pelo backend). */
  followState?: FollowState
  followsMe?: boolean
  followersCount?: number
  followingCount?: number
  /** Participou do programa beta (selo no perfil). */
  beta?: boolean
  /** Equipe fundadora: o selo Fundador substitui o Beta (só o servidor define). */
  founder?: boolean
  /** Conta com sinais de risco (grau médio ou alto de suspeita); só o servidor define. */
  risk?: 'MEDIUM' | 'HIGH' | null
  /** Perfil fechado mostra só o cabeçalho pra quem não pode ver. */
  canSee?: boolean
  presence?: { status: 'online' | 'away' | 'offline'; minutesAgo: number | null }
}

/** Relação do usuário atual com outra pessoa. */
export type FollowState = 'none' | 'following' | 'requested'

/**
 * Comunidade: pública, por curso/concurso/tema (como um fórum). Os posts
 * dela também aparecem no feed geral.
 */
export interface Community {
  id: string
  slug: string
  name: string
  description: string
  icon: string
  /** Tipos de objetivo pra quem ela é sugerida (enem, tecnico…). */
  goals: string[]
  rules: string[]
  membersCount: number
  moderators: string[]
  /** Você participa (calculado pelo backend). */
  isMember?: boolean
}

export type GroupPrivacy = 'open' | 'closed'

/**
 * Grupo de estudo: pequeno, entra por convite ou pedido (fechado). Os posts
 * ficam só dentro do grupo.
 */
export interface StudyGroup {
  id: string
  name: string
  description: string
  privacy: GroupPrivacy
  topic: string
  /** Ids dos membros (pessoas de exemplo e "me"). */
  members: string[]
  admins: string[]
  /** Pedidos pra entrar (grupo fechado). */
  requests: string[]
  inviteCode: string
  createdAt: string
  /** Comunidade a que o grupo pertence (opcional). */
  communityId?: string | null
  /** Foto e capa enviadas pelo admin (data URL no mock; storage no backend). */
  avatarUrl?: string | null
  coverUrl?: string | null
}
