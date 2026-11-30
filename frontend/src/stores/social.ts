import { defineStore } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { useOnboardingStore } from '@/stores/onboarding'
import { ApiError, isModerationError } from '@/lib/api'
import type { PublicProfile } from '@/types/api'
import {
  socialApi,
  type ApiComment,
  type ApiPerson,
  type ApiPost,
  type PostBundle,
  type Relations,
} from '@/lib/socialApi'
import type {
  FollowState,
  PostDraft,
  PostKind,
  PostPlace,
  SocialAuthor,
  SocialComment,
  SocialPerson,
  SocialPost,
} from '@/types/social'

// Rede social (feed, publicações, comentários, salvos, seguir). Os dados vêm
// do backend (/api/v1/social — regras em core/social); este store é só o
// cache da tela, com atualização otimista nas ações rápidas (útil, salvar).
// Só o rascunho do post fica no navegador.

const DRAFT_KEY = 'apex-student-post-draft'
/** Dados fictícios de versões antigas (mock): apagados ao carregar. */
const LEGACY_KEYS = [
  'apex-student-social',
  'apex-student-groups',
  'apex-student-messages',
  'apex-student-notifications',
]

export const ME_ID = 'me'
export const POST_MAX = 2000
export const COMMENT_MAX = 1000

export type FeedFilter = 'all' | 'following' | PostKind | 'unanswered'

export type PeopleTab = 'amigos' | 'seguindo' | 'seguidores' | 'pedidos' | 'sugestoes'

/** Lista de pessoas de um perfil; `me` = você também está nela. */
export interface PeopleList {
  people: SocialPerson[]
  me: boolean
}

const placeKey = (place: PostPlace) => `${place.type}:${place.id}`

interface SocialState {
  peopleById: Record<string, SocialPerson>
  posts: SocialPost[]
  comments: Record<string, SocialComment[]>
  feedIds: string[]
  savedIds: string[]
  authorPostIds: Record<string, string[]>
  placePostIds: Record<string, string[]>
  connections: Record<string, { followers?: string[]; following?: string[] }>
  trending: { tag: string; count: number }[]
  suggestionIds: string[]
  following: string[]
  followers: string[]
  requestsIn: string[]
  requestsOut: string[]
  draft: PostDraft | null
  composerOpen: boolean
  peopleModal: { ownerId: string; tab: PeopleTab } | null
  loaded: boolean
  /** Primeira carga concluída por recurso ('feed', 'saved', 'place:…'…) — a tela mostra skeleton até lá. */
  ready: Record<string, boolean>
  /** Recursos cuja última carga falhou — a tela mostra o aviso com "Tentar de novo". */
  failed: Record<string, boolean>
}

function emptyDraft(): PostDraft {
  return { kind: 'duvida', body: '', topic: null, visibility: 'public', place: null }
}

const byNewest = (a: SocialPost, b: SocialPost) => b.createdAt.localeCompare(a.createdAt)
const isPerson = (p: SocialPerson | undefined): p is SocialPerson => !!p
const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

export const useSocialStore = defineStore('social', {
  state: (): SocialState => ({
    peopleById: {},
    posts: [],
    comments: {},
    feedIds: [],
    savedIds: [],
    authorPostIds: {},
    placePostIds: {},
    connections: {},
    trending: [],
    suggestionIds: [],
    following: [],
    followers: [],
    requestsIn: [],
    requestsOut: [],
    draft: null,
    composerOpen: false,
    peopleModal: null,
    loaded: false,
    ready: {},
    failed: {},
  }),

  getters: {
    me(state): SocialAuthor {
      const user = useAuthStore().user
      const mine = state.peopleById[ME_ID]
      return {
        id: ME_ID,
        name: user?.name || mine?.name || useOnboardingStore().answers.name || 'Estudante',
        handle: user ? `${user.username}-${user.discriminator}` : (mine?.handle ?? ''),
        headline: mine?.headline ?? '',
        avatarUrl: user?.avatarUrl ?? mine?.avatarUrl ?? null,
      }
    },
    /** Seu perfil público como está no backend (null até carregar). */
    myProfile(state): PublicProfile | null {
      const mine = state.peopleById[ME_ID]
      if (!mine) return null
      return {
        headline: mine.headline ?? '',
        bio: mine.bio ?? '',
        links: mine.links ?? [],
        visibility: mine.visibility,
        cover: (mine.coverPreset as PublicProfile['cover']) ?? 'theme',
      }
    },
    postById: (state) => (id: string) => state.posts.find((p) => p.id === id) ?? null,
    /** Resposta aceita primeiro; o resto em ordem de chegada. */
    commentsFor: (state) => (postId: string) => {
      const post = state.posts.find((p) => p.id === postId)
      const list = [...(state.comments[postId] ?? [])].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      )
      const accepted = list.findIndex((c) => c.id === post?.acceptedCommentId)
      if (accepted > 0) list.unshift(...list.splice(accepted, 1))
      return list
    },
    /** Filtro de tela sobre o feed que o backend já devolveu visível pra você. */
    feed:
      (state) =>
      (filter: FeedFilter, topicLabel: string | null = null, tag: string | null = null) =>
        state.feedIds
          .map((id) => state.posts.find((p) => p.id === id))
          .filter((p): p is SocialPost => !!p)
          .filter((p) =>
            filter === 'all'
              ? true
              : filter === 'following'
                ? p.author.id === ME_ID || state.following.includes(p.author.id)
                : filter === 'unanswered'
                  ? p.kind === 'duvida' && !p.acceptedCommentId
                  : p.kind === filter,
          )
          .filter((p) => !topicLabel || p.topic?.label === topicLabel)
          .filter((p) => !tag || p.tags.includes(tag))
          .sort(byNewest),
    savedPosts: (state) =>
      state.savedIds
        .map((id) => state.posts.find((p) => p.id === id))
        .filter((p): p is SocialPost => !!p && p.saved)
        .sort(byNewest),
    myPosts: (state) =>
      state.posts.filter((p) => p.author.id === ME_ID && p.place?.type !== 'group').sort(byNewest),
    postsBy: (state) => (authorId: string) =>
      (state.authorPostIds[authorId] ?? [])
        .map((id) => state.posts.find((p) => p.id === id))
        .filter((p): p is SocialPost => !!p)
        .sort(byNewest),
    /** Publicações de uma comunidade ou grupo (carregadas por `loadPlacePosts`). */
    postsIn:
      (state) =>
      (place: PostPlace, filter: FeedFilter = 'all') =>
        (state.placePostIds[placeKey(place)] ?? [])
          .map((id) => state.posts.find((p) => p.id === id))
          .filter((p): p is SocialPost => !!p)
          .filter((p) =>
            filter === 'all' || filter === 'following'
              ? true
              : filter === 'unanswered'
                ? p.kind === 'duvida' && !p.acceptedCommentId
                : p.kind === filter,
          )
          .sort(byNewest),
    trendingTags:
      (state) =>
      (limit = 8) =>
        state.trending.slice(0, limit),

    // --- Pessoas ----------------------------------------------------------------
    people: (state): SocialPerson[] =>
      Object.values(state.peopleById).filter((p) => p.id !== ME_ID),
    personById: (state) => (id: string) => state.peopleById[id] ?? null,
    personByHandle: (state) => (handle: string) =>
      Object.values(state.peopleById).find((p) => p.handle === handle && p.id !== ME_ID) ?? null,
    followState:
      (state) =>
      (id: string): FollowState =>
        state.following.includes(id)
          ? 'following'
          : state.requestsOut.includes(id)
            ? 'requested'
            : 'none',
    followsMe: (state) => (id: string) => state.followers.includes(id),
    /** Quem segue a pessoa (carregado por `loadConnections`); `me` = você segue. */
    followersListOf:
      (state) =>
      (personId: string): PeopleList => {
        const ids = state.connections[personId]?.followers ?? []
        return {
          people: ids
            .filter((id) => id !== ME_ID)
            .map((id) => state.peopleById[id])
            .filter(isPerson),
          me: ids.includes(ME_ID),
        }
      },
    followingListOf:
      (state) =>
      (personId: string): PeopleList => {
        const ids = state.connections[personId]?.following ?? []
        return {
          people: ids
            .filter((id) => id !== ME_ID)
            .map((id) => state.peopleById[id])
            .filter(isPerson),
          me: ids.includes(ME_ID),
        }
      },
    /** Calculado pelo backend (core/social: perfil fechado só pra quem segue). */
    canSeeProfile: () => (person: SocialPerson) => person.canSee ?? person.visibility === 'public',
    /** Presença pela última atividade (calculada pelo backend). */
    presenceOf: (state) => (id: string) => {
      const presence = state.peopleById[id]?.presence
      return {
        status: presence?.status ?? ('offline' as const),
        minutesAgo: presence?.minutesAgo ?? undefined,
        activity: undefined as string | undefined,
      }
    },
    /** Quem você segue, com presença: online, ausente e offline (nessa ordem). */
    connectionsPresence(state): {
      person: SocialPerson
      status: 'online' | 'away' | 'offline'
      minutesAgo?: number
      activity?: string
    }[] {
      const ORDER = { online: 0, away: 1, offline: 2 }
      return state.following
        .map((id) => state.peopleById[id])
        .filter(isPerson)
        .map((person) => ({
          person,
          status: person.presence?.status ?? ('offline' as const),
          minutesAgo: person.presence?.minutesAgo ?? undefined,
        }))
        .sort(
          (a, b) =>
            ORDER[a.status] - ORDER[b.status] ||
            (a.minutesAgo ?? 1e9) - (b.minutesAgo ?? 1e9) ||
            a.person.name.localeCompare(b.person.name),
        )
    },
    friends(state): SocialPerson[] {
      return state.following
        .filter((id) => state.followers.includes(id))
        .map((id) => state.peopleById[id])
        .filter(isPerson)
    },
    followingPeople(state): SocialPerson[] {
      return state.following.map((id) => state.peopleById[id]).filter(isPerson)
    },
    followerPeople(state): SocialPerson[] {
      return state.followers.map((id) => state.peopleById[id]).filter(isPerson)
    },
    requestPeople(state): SocialPerson[] {
      return state.requestsIn.map((id) => state.peopleById[id]).filter(isPerson)
    },
    /** Sugestões já ordenadas pelo backend (mesmo tipo de objetivo primeiro). */
    suggestions: (state) => (myGoals: string[]) =>
      state.suggestionIds
        .filter((id) => !state.following.includes(id) && !state.requestsOut.includes(id))
        .map((id) => state.peopleById[id])
        .filter(isPerson)
        .map((person) => ({
          person,
          shared: person.goals.filter((g) => myGoals.includes(g.goal)).length,
        })),
    /** Assuntos com publicações no feed, pra filtrar. */
    topics: (state) => [
      ...new Set(
        state.feedIds
          .map((id) => state.posts.find((p) => p.id === id)?.topic?.label)
          .filter((l): l is string => !!l),
      ),
    ],
  },

  actions: {
    // --- Cache -------------------------------------------------------------------
    mergePeople(people: ApiPerson[]): void {
      for (const person of people) {
        this.peopleById[person.id] = { ...this.peopleById[person.id], ...person }
      }
    },

    toAuthor(id: string): SocialAuthor {
      if (id === ME_ID) return this.me
      const p = this.peopleById[id]
      return {
        id,
        name: p?.name ?? 'Alguém',
        handle: p?.handle ?? '',
        headline: p?.headline ?? '',
        avatarUrl: p?.avatarUrl ?? null,
      }
    },

    upsertPost(raw: ApiPost): SocialPost {
      const post: SocialPost = {
        id: raw.id,
        author: this.toAuthor(raw.authorId),
        kind: raw.kind,
        body: raw.body,
        topic: raw.topic,
        tags: raw.tags,
        visibility: raw.visibility,
        createdAt: raw.createdAt,
        usefulCount: raw.usefulCount,
        commentCount: raw.commentCount,
        useful: raw.useful,
        saved: raw.saved,
        acceptedCommentId: raw.acceptedCommentId,
        place: raw.place,
      }
      const index = this.posts.findIndex((p) => p.id === post.id)
      if (index >= 0) this.posts[index] = post
      else this.posts.push(post)
      return post
    },

    toComment(raw: ApiComment): SocialComment {
      return {
        id: raw.id,
        postId: raw.postId,
        author: this.toAuthor(raw.authorId),
        body: raw.body,
        createdAt: raw.createdAt,
        usefulCount: raw.usefulCount,
        useful: raw.useful,
      }
    },

    applyBundle(bundle: PostBundle): SocialPost[] {
      this.mergePeople(bundle.people)
      const posts = bundle.posts.map((p) => this.upsertPost(p))
      // Resposta aceita entra no cache de comentários (prévia no card).
      for (const answer of bundle.acceptedAnswers) {
        const list = this.comments[answer.postId] ?? []
        if (!list.some((c) => c.id === answer.id)) {
          this.comments[answer.postId] = [...list, this.toComment(answer)]
        }
      }
      return posts
    },

    // --- Carregamento ------------------------------------------------------------
    /** Ao entrar no app: apaga dados fictícios antigos e carrega o essencial. */
    async hydrate(): Promise<void> {
      try {
        for (const key of LEGACY_KEYS) localStorage.removeItem(key)
        this.draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as PostDraft | null
      } catch {
        // localStorage indisponível
      }
      await this.loadMe()
      this.loaded = true
      void this.loadFeed()
      void this.loadTrending()
      void this.loadSuggestions()
      void this.syncMyProfile()
    },

    async loadMe(): Promise<void> {
      try {
        const data = await socialApi.me()
        this.mergePeople(data.people)
        this.applyRelations(data.relations)
        const mine = this.peopleById[ME_ID]
        if (mine) useAuthStore().setImages(mine.avatarUrl ?? null, mine.coverUrl ?? null)
        this.failed.me = false
      } catch {
        this.failed.me = true
      } finally {
        this.ready.me = true
      }
    },

    applyRelations(relations: Relations): void {
      this.following = relations.following
      this.followers = relations.followers
      this.requestsIn = relations.requestsIn
      this.requestsOut = relations.requestsOut
    },

    async loadFeed(): Promise<void> {
      try {
        this.feedIds = this.applyBundle(await socialApi.feed()).map((p) => p.id)
        this.failed.feed = false
      } catch {
        // mantém o que já havia
        this.failed.feed = true
      } finally {
        this.ready.feed = true
      }
    },

    async loadSaved(): Promise<void> {
      try {
        this.savedIds = this.applyBundle(await socialApi.saved()).map((p) => p.id)
        this.failed.saved = false
      } catch {
        // mantém o que já havia
        this.failed.saved = true
      } finally {
        this.ready.saved = true
      }
    },

    async loadTrending(): Promise<void> {
      try {
        this.trending = await socialApi.trending()
      } catch {
        this.trending = []
        this.failed.trending = true
      } finally {
        this.ready.trending = true
      }
    },

    async loadSuggestions(): Promise<void> {
      try {
        const goals = useOnboardingStore().objectives.map((o) => o.goal as string)
        const data = await socialApi.people('', goals)
        this.mergePeople(data.people)
        this.suggestionIds = data.suggestions
      } catch {
        this.suggestionIds = []
        this.failed.suggestions = true
      } finally {
        this.ready.suggestions = true
      }
    },

    /** Busca de pessoas (header). */
    async searchPeople(term: string): Promise<SocialPerson[]> {
      try {
        const data = await socialApi.people(term)
        this.mergePeople(data.people)
        return data.people
      } catch {
        return []
      }
    },

    /** Perfil de outra pessoa por @handle (com as publicações que você pode ver). */
    async loadPerson(handle: string): Promise<SocialPerson | null> {
      try {
        const data = await socialApi.personByHandle(handle)
        this.mergePeople([data.person])
        const posts = this.applyBundle(data)
        this.authorPostIds[data.person.id] = posts.map((p) => p.id)
        this.failed[`person:${handle}`] = false
        return this.peopleById[data.person.id] ?? null
      } catch (error) {
        // 404 = não existe (ou não está visível); o resto é falha de carga.
        this.failed[`person:${handle}`] = !isNotFound(error)
        return null
      }
    },

    async loadConnections(personId: string): Promise<void> {
      if (personId === ME_ID) return
      try {
        const [followers, following] = await Promise.all([
          socialApi.connections(personId, 'followers'),
          socialApi.connections(personId, 'following'),
        ])
        this.mergePeople([...followers.people, ...following.people])
        this.connections[personId] = { followers: followers.ids, following: following.ids }
        this.failed[`connections:${personId}`] = false
      } catch {
        this.connections[personId] = { followers: [], following: [] }
        this.failed[`connections:${personId}`] = true
      } finally {
        this.ready[`connections:${personId}`] = true
      }
    },

    /** Publicação + comentários (modal e /p/:id). */
    async loadPost(id: string): Promise<SocialPost | null> {
      try {
        const data = await socialApi.post(id)
        this.mergePeople(data.people)
        const [post] = this.applyBundle(data)
        this.comments[id] = data.comments.map((c) => this.toComment(c))
        this.failed[`post:${id}`] = false
        return post ?? null
      } catch (error) {
        this.failed[`post:${id}`] = !isNotFound(error)
        return null
      }
    },

    async loadPlacePosts(place: PostPlace): Promise<void> {
      try {
        const bundle =
          place.type === 'community'
            ? await socialApi.communityPosts(place.id)
            : await socialApi.groupPosts(place.id)
        this.placePostIds[placeKey(place)] = this.applyBundle(bundle).map((p) => p.id)
        this.failed[`place:${placeKey(place)}`] = false
      } catch {
        this.placePostIds[placeKey(place)] = []
        this.failed[`place:${placeKey(place)}`] = true
      } finally {
        this.ready[`place:${placeKey(place)}`] = true
      }
    },

    // --- Perfil ------------------------------------------------------------------
    /** Publica seu perfil (título, bio, links, objetivos, foto e capa) pra outras pessoas. */
    /**
     * Salva o perfil público (título, bio, links, visibilidade, capa, foto)
     * junto com os objetivos. Parte do que está no backend — sem perfil
     * carregado não envia nada, pra não apagar o que já existe.
     */
    async saveMyProfile(
      changes: Partial<PublicProfile> & {
        avatarUrl?: string | null
        coverUrl?: string | null
      } = {},
    ): Promise<{ ok: true } | { ok: false; error: string }> {
      const current = this.myProfile
      const mine = this.peopleById[ME_ID]
      if (!current || !mine) {
        return { ok: false, error: 'Não foi possível carregar seu perfil agora. Tente de novo.' }
      }
      const onboarding = useOnboardingStore()
      const { avatarUrl, coverUrl, ...profile } = changes
      try {
        const result = await socialApi.updateProfile({
          ...current,
          ...profile,
          goals: onboarding.objectives.map((o) => ({
            goal: o.goal,
            label: onboarding.objectiveLabel(o),
          })),
          // Só a imagem que mudou: a já salva é URL do storage, e o servidor
          // aceita apenas data URL nova ou null (remover).
          ...(avatarUrl !== undefined && avatarUrl !== (mine.avatarUrl ?? null)
            ? { avatarUrl }
            : {}),
          ...(coverUrl !== undefined && coverUrl !== (mine.coverUrl ?? null) ? { coverUrl } : {}),
        })
        if (!result.ok) {
          return { ok: false, error: Object.values(result.errors)[0] ?? 'Confira os campos.' }
        }
        this.mergePeople([result.person])
        useAuthStore().setImages(result.person.avatarUrl ?? null, result.person.coverUrl ?? null)
        return { ok: true }
      } catch (error) {
        // Moderação de imagem (BR-SOCIAL-011 a 013): o servidor explica o motivo e a penalidade.
        return {
          ok: false,
          error: isModerationError(error)
            ? error.message
            : 'Não foi possível salvar seu perfil agora. Tente de novo.',
        }
      }
    },

    /** Objetivos públicos acompanham o plano (só com o perfil já carregado). */
    async syncMyProfile(): Promise<void> {
      if (this.myProfile) await this.saveMyProfile()
    },

    async syncRank(input: { masterySum: number; overdueReviews: number }): Promise<void> {
      try {
        await socialApi.updateRank(input)
      } catch {
        // o elo do perfil público atualiza na próxima vez
      }
    },

    // --- Rascunho (local) --------------------------------------------------------
    persistDraft(): void {
      try {
        if (this.draft?.body.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify(this.draft))
        else localStorage.removeItem(DRAFT_KEY)
      } catch {
        // localStorage indisponível
      }
    },

    /** `place` pré-seleciona onde publicar (aberto de uma comunidade/grupo). */
    openComposer(kind?: PostKind, place?: PostPlace | null): void {
      if (!this.draft) this.draft = emptyDraft()
      this.draft.place ??= null
      if (kind && !this.draft.body.trim()) this.draft.kind = kind
      if (place !== undefined) this.draft.place = place
      this.composerOpen = true
    },

    closeComposer(): void {
      this.composerOpen = false
      if (this.draft && !this.draft.body.trim()) this.draft = null
      this.persistDraft()
    },

    discardDraft(): void {
      this.draft = null
      this.composerOpen = false
      this.persistDraft()
    },

    /** Grupo excluído: tira as publicações dele do cache. */
    removePostsIn(place: PostPlace): void {
      const gone = new Set(this.placePostIds[placeKey(place)] ?? [])
      this.posts = this.posts.filter((p) => !gone.has(p.id))
      delete this.placePostIds[placeKey(place)]
    },

    // --- Publicações -------------------------------------------------------------
    async publish(): Promise<SocialPost | null> {
      const draft = this.draft
      if (!draft?.body.trim() || draft.body.trim().length > POST_MAX) return null
      try {
        const [post] = this.applyBundle(await socialApi.createPost(draft))
        if (!post) return null
        if (post.place) {
          const key = placeKey(post.place)
          this.placePostIds[key] = [post.id, ...(this.placePostIds[key] ?? [])]
        }
        if (post.place?.type !== 'group') this.feedIds = [post.id, ...this.feedIds]
        this.comments[post.id] = []
        this.draft = null
        this.composerOpen = false
        this.persistDraft()
        void this.loadTrending()
        return post
      } catch {
        return null
      }
    },

    /** Atualização otimista; desfaz se o backend recusar. */
    async toggleUseful(postId: string): Promise<void> {
      const post = this.postById(postId)
      if (!post || post.author.id === ME_ID) return
      const on = !post.useful
      post.useful = on
      post.usefulCount += on ? 1 : -1
      try {
        await socialApi.setUseful(postId, on)
      } catch {
        post.useful = !on
        post.usefulCount += on ? -1 : 1
      }
    },

    async toggleSave(postId: string): Promise<void> {
      const post = this.postById(postId)
      if (!post) return
      const on = !post.saved
      post.saved = on
      if (on && !this.savedIds.includes(postId)) this.savedIds = [postId, ...this.savedIds]
      try {
        await socialApi.setSaved(postId, on)
      } catch {
        post.saved = !on
      }
    },

    async addComment(postId: string, text: string): Promise<SocialComment | null> {
      const post = this.postById(postId)
      const body = text.trim()
      if (!post || !body || body.length > COMMENT_MAX) return null
      try {
        const data = await socialApi.addComment(postId, body)
        this.mergePeople(data.people)
        const comment = this.toComment(data.comment)
        this.comments[postId] = [...(this.comments[postId] ?? []), comment]
        post.commentCount += 1
        return comment
      } catch {
        return null
      }
    },

    async toggleCommentUseful(postId: string, commentId: string): Promise<void> {
      const comment = this.comments[postId]?.find((c) => c.id === commentId)
      if (!comment || comment.author.id === ME_ID) return
      const on = !comment.useful
      comment.useful = on
      comment.usefulCount += on ? 1 : -1
      try {
        await socialApi.setCommentUseful(commentId, on)
      } catch {
        comment.useful = !on
        comment.usefulCount += on ? -1 : 1
      }
    },

    /** Só o autor de uma dúvida marca (ou desmarca) a resposta aceita. */
    async acceptAnswer(postId: string, commentId: string): Promise<void> {
      const post = this.postById(postId)
      if (!post || post.author.id !== ME_ID || post.kind !== 'duvida') return
      const next = post.acceptedCommentId === commentId ? null : commentId
      const previous = post.acceptedCommentId
      post.acceptedCommentId = next
      try {
        await socialApi.setAccepted(postId, next)
      } catch {
        post.acceptedCommentId = previous
      }
    },

    async deletePost(postId: string): Promise<boolean> {
      try {
        await socialApi.deletePost(postId)
        this.posts = this.posts.filter((p) => p.id !== postId)
        this.feedIds = this.feedIds.filter((id) => id !== postId)
        for (const ids of Object.values(this.placePostIds)) {
          const index = ids.indexOf(postId)
          if (index >= 0) ids.splice(index, 1)
        }
        delete this.comments[postId]
        return true
      } catch {
        return false
      }
    },

    async deleteComment(postId: string, commentId: string): Promise<void> {
      try {
        await socialApi.deleteComment(commentId)
        this.comments[postId] = (this.comments[postId] ?? []).filter((c) => c.id !== commentId)
        const post = this.postById(postId)
        if (post) {
          post.commentCount = Math.max(0, post.commentCount - 1)
          if (post.acceptedCommentId === commentId) post.acceptedCommentId = null
        }
      } catch {
        // continua na tela se o backend recusar
      }
    },

    async report(postId: string): Promise<void> {
      try {
        await socialApi.report(postId)
      } catch {
        // some da tela mesmo assim; o backend registra na próxima tentativa
      }
      // Some do feed de quem denunciou.
      this.feedIds = this.feedIds.filter((id) => id !== postId)
      this.posts = this.posts.filter((p) => p.id !== postId)
    },

    // --- Seguir ------------------------------------------------------------------
    async follow(id: string): Promise<void> {
      try {
        const { state } = await socialApi.follow(id)
        if (state === 'following') this.following = [...new Set([...this.following, id])]
        else this.requestsOut = [...new Set([...this.requestsOut, id])]
      } catch {
        // sem mudança
      }
      void this.loadMe()
    },

    async unfollow(id: string): Promise<void> {
      this.following = this.following.filter((x) => x !== id)
      this.requestsOut = this.requestsOut.filter((x) => x !== id)
      try {
        await socialApi.unfollow(id)
      } catch {
        // recarrega abaixo
      }
      void this.loadMe()
    },

    async acceptRequest(id: string): Promise<void> {
      this.requestsIn = this.requestsIn.filter((x) => x !== id)
      try {
        await socialApi.acceptRequest(id)
      } catch {
        // recarrega abaixo
      }
      void this.loadMe()
    },

    async declineRequest(id: string): Promise<void> {
      this.requestsIn = this.requestsIn.filter((x) => x !== id)
      try {
        await socialApi.declineRequest(id)
      } catch {
        // recarrega abaixo
      }
      void this.loadMe()
    },

    async removeFollower(id: string): Promise<void> {
      this.followers = this.followers.filter((x) => x !== id)
      try {
        await socialApi.removeFollower(id)
      } catch {
        // recarrega abaixo
      }
      void this.loadMe()
    },

    openPeople(ownerId: string = ME_ID, tab: PeopleTab = 'amigos'): void {
      this.peopleModal = { ownerId, tab }
      if (ownerId !== ME_ID) void this.loadConnections(ownerId)
      else void this.loadSuggestions()
    },

    closePeople(): void {
      this.peopleModal = null
    },
  },
})
