import { defineStore } from 'pinia'
import { ApiError } from '@/lib/api'
import { socialApi, type ApiConversation, type ConversationBundle } from '@/lib/socialApi'
import { useGroupsStore } from '@/stores/groups'
import { ME_ID, useSocialStore } from '@/stores/social'

// Mensagens diretas (1:1) e chats de grupo. Dados do backend
// (/api/v1/social — regras em core/social/messaging: direta só entre amigos,
// grupo só membros). O WebSocket invalida a lista e a rota autenticada traz o
// estado atual; assim o evento não precisa carregar mensagens ou permissões.

export const MESSAGE_MAX = 2000

export interface DirectMessage {
  id: string
  from: string
  body: string
  sentAt: string
  /** Marca do servidor: a mensagem pede contato externo (BR-SOCIAL-008). */
  safety?: { flags: string[]; level: 'NONE' | 'LOW' | 'MEDIUM' | 'HIGH' }
  /** Já denunciada por esta pessoa nesta sessão. */
  reported?: boolean
}

/** Aviso mostrado junto ao campo de escrever (envio com marca, bloqueio ou denúncia). */
export interface SafetyNotice {
  tone: 'warning' | 'error' | 'info'
  text: string
}

export interface Conversation {
  id: string
  /** Conversa direta: com quem. */
  personId?: string
  /** Chat de grupo: qual grupo (só membros veem). */
  groupId?: string
  messages: DirectMessage[]
  /** Até quando você leu (mensagens recebidas depois disso são não lidas). */
  lastReadAt: string
  /** Até onde cada outro participante leu: o "visto" das suas mensagens (BR-SOCIAL-014). */
  readBy: Record<string, string>
  muted: boolean
}

/** Caixa de conversa presa no canto da tela (só no feed, estilo freelancer.com). */
export interface DockedChat {
  personId: string
  minimized: boolean
}

export const MAX_DOCKED = 3

interface MessagesState {
  conversations: Conversation[]
  /** Caixas abertas no feed. Só em memória: some ao recarregar a página. */
  dock: DockedChat[]
  /** Lista de conversas novas aberta (botão de mensagens do header). */
  inboxOpen: boolean
  loaded: boolean
  /** Última carga da lista falhou (a tela avisa). */
  failed: boolean
  notice: SafetyNotice | null
}

/** Última mensagem (sem Array.at: o lib do projeto é anterior ao ES2022). */
export function lastMessage(conv: Conversation): DirectMessage | null {
  return conv.messages[conv.messages.length - 1] ?? null
}

function toConversation(raw: ApiConversation): Conversation {
  return {
    id: raw.id,
    ...(raw.kind === 'group' && raw.groupId
      ? { groupId: raw.groupId }
      : { personId: raw.userA === ME_ID ? (raw.userB ?? undefined) : (raw.userA ?? undefined) }),
    messages: raw.messages.map((m) => ({ ...m })),
    lastReadAt: raw.lastReadAt,
    readBy: Object.fromEntries((raw.readBy ?? []).map((r) => [r.userId, r.lastReadAt])),
    muted: raw.muted,
  }
}

export const useMessagesStore = defineStore('messages', {
  state: (): MessagesState => ({
    conversations: [],
    dock: [],
    inboxOpen: false,
    loaded: false,
    failed: false,
    notice: null,
  }),

  getters: {
    byId: (state) => (id: string) => state.conversations.find((c) => c.id === id) ?? null,
    withPerson: (state) => (personId: string) =>
      state.conversations.find((c) => !c.groupId && c.personId === personId) ?? null,
    withGroup: (state) => (groupId: string) =>
      state.conversations.find((c) => c.groupId === groupId) ?? null,
    /** O backend só devolve o que você pode ver (diretas e grupos em que está). */
    visible: (state) => state.conversations,
    /** Mais recentes primeiro. */
    sorted(): Conversation[] {
      return [...this.visible].sort((a, b) =>
        (lastMessage(b)?.sentAt ?? '').localeCompare(lastMessage(a)?.sentAt ?? ''),
      )
    },
    unreadIn: () => (conv: Conversation) =>
      conv.messages.filter((m) => m.from !== ME_ID && m.sentAt > conv.lastReadAt).length,
    /** Conversas com mensagem não lida (silenciadas não contam no header). */
    unreadConversations(): number {
      return this.visible.filter((c) => !c.muted && this.unreadIn(c) > 0).length
    },
    /** Conversas com mensagem nova (não silenciadas), mais recentes primeiro. */
    unreadList(): Conversation[] {
      return this.sorted.filter((c) => !c.muted && this.unreadIn(c) > 0)
    },
    /** Direta só entre amigos (o backend aplica a mesma regra). */
    canMessage: () => (personId: string) => useSocialStore().friends.some((p) => p.id === personId),
    /** Pode escrever nessa conversa? Direta: só amigos. Grupo: só membros. */
    canSendIn(): (conv: Conversation) => boolean {
      return (conv) => {
        if (conv.groupId) {
          const group = useGroupsStore().groupById(conv.groupId)
          return !!group && group.members.includes(ME_ID)
        }
        return !!conv.personId && this.canMessage(conv.personId)
      }
    },
  },

  actions: {
    applyBundle(bundle: ConversationBundle): Conversation[] {
      useSocialStore().mergePeople(bundle.people)
      const groups = useGroupsStore()
      for (const group of bundle.groups) {
        if (!groups.groupById(group.id)) groups.groups.push(group)
      }
      return bundle.conversations.map((raw) => {
        const conv = toConversation(raw)
        const index = this.conversations.findIndex((c) => c.id === conv.id)
        if (index >= 0) {
          // Mantém a leitura local mais recente (marcada antes do servidor confirmar).
          const local = this.conversations[index]!
          if (local.lastReadAt > conv.lastReadAt) conv.lastReadAt = local.lastReadAt
          // Leitura que chegou pelo realtime antes do recarregamento também vale.
          for (const [userId, at] of Object.entries(local.readBy)) {
            if (at > (conv.readBy[userId] ?? '')) conv.readBy[userId] = at
          }
          this.conversations[index] = conv
        } else this.conversations.push(conv)
        return conv
      })
    },

    async hydrate(): Promise<void> {
      await this.load()
    },

    /** Recarrega a lista na abertura e quando o canal realtime sinaliza mudança. */
    async load(): Promise<void> {
      try {
        const bundle = await socialApi.conversations()
        const ids = new Set(bundle.conversations.map((c) => c.id))
        // Saiu do grupo / conversa apagada: some da lista.
        this.conversations = this.conversations.filter((c) => ids.has(c.id))
        this.applyBundle(bundle)
        this.failed = false
      } catch {
        this.failed = true
      } finally {
        this.loaded = true
      }
    },

    /** Conversa existente ou nova (só com amigos — o backend confere). */
    async openWith(personId: string): Promise<Conversation | null> {
      const existing = this.withPerson(personId)
      if (existing) return existing
      if (!this.canMessage(personId)) return null
      try {
        return this.applyBundle(await socialApi.openDirect(personId))[0] ?? null
      } catch {
        return null
      }
    },

    /** Chat do grupo (o backend cria ao listar as conversas). */
    async ensureGroupChat(groupId: string): Promise<Conversation | null> {
      const existing = this.withGroup(groupId)
      if (existing) return existing
      await this.load()
      return this.withGroup(groupId)
    },

    async send(conversationId: string, text: string): Promise<DirectMessage | null> {
      const conv = this.byId(conversationId)
      const body = text.trim()
      if (!conv || !body || body.length > MESSAGE_MAX || !this.canSendIn(conv)) return null
      this.notice = null
      try {
        const bundle = await socialApi.sendMessage(conversationId, body)
        const [updated] = this.applyBundle(bundle)
        if (bundle.safetyNotice)
          this.notice = { tone: 'warning', text: bundle.safetyNotice.message }
        return updated ? lastMessage(updated) : null
      } catch (error) {
        const known =
          error instanceof ApiError &&
          ['EMAIL_NOT_VERIFIED', 'MESSAGE_BLOCKED', 'MESSAGING_RESTRICTED'].includes(
            error.code ?? '',
          )
        this.notice = {
          tone: 'error',
          text: known ? error.message : 'Não foi possível enviar a mensagem agora.',
        }
        return null
      }
    },

    /** Denuncia a mensagem de outra pessoa; some do alerta e soma ao grau de suspeita do autor. */
    async reportMessage(conversationId: string, messageId: string): Promise<boolean> {
      try {
        await socialApi.reportMessage(conversationId, messageId)
      } catch {
        this.notice = { tone: 'error', text: 'Não foi possível enviar a denúncia agora.' }
        return false
      }
      const message = this.byId(conversationId)?.messages.find((m) => m.id === messageId)
      if (message) message.reported = true
      this.notice = {
        tone: 'info',
        text: 'Denúncia enviada. Obrigado por avisar. Se se sentir em risco, bloqueie a pessoa e fale com um adulto de confiança.',
      }
      return true
    },

    clearNotice(): void {
      this.notice = null
    },

    /** Envia por pessoa (cria a conversa com amigo se ainda não existir). */
    async sendTo(personId: string, text: string): Promise<DirectMessage | null> {
      const conv = await this.openWith(personId)
      return conv ? this.send(conv.id, text) : null
    },

    /**
     * Streaming: mensagem nova pelo realtime. Conversa já carregada recebe a mensagem no lugar;
     * conversa nova (ou fora da lista) recarrega pelas rotas autenticadas.
     */
    receiveMessage(conversationId: string, message: DirectMessage): void {
      const conv = this.byId(conversationId)
      if (!conv) {
        void this.load()
        return
      }
      if (conv.messages.some((m) => m.id === message.id)) return
      conv.messages.push({ ...message })
      conv.messages.sort((a, b) => (a.sentAt < b.sentAt ? -1 : a.sentAt > b.sentAt ? 1 : 0))
    },

    /** "Visto" ao vivo: outro participante leu até `lastReadAt`. */
    receiveRead(conversationId: string, userId: string, lastReadAt: string): void {
      const conv = this.byId(conversationId)
      if (conv && lastReadAt > (conv.readBy[userId] ?? '')) conv.readBy[userId] = lastReadAt
    },

    markRead(conversationId: string): void {
      // Aba escondida não leu nada: marcar daria "visto" falso para quem enviou.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      const conv = this.byId(conversationId)
      // Horário mais recente (sem depender da ordem da lista).
      const latest = conv?.messages.reduce((max, m) => (m.sentAt > max ? m.sentAt : max), '')
      if (!conv || !latest || conv.lastReadAt >= latest) return
      conv.lastReadAt = latest
      void socialApi.markRead(conversationId).catch(() => undefined)
    },

    async toggleMute(conversationId: string): Promise<void> {
      const conv = this.byId(conversationId)
      if (!conv) return
      conv.muted = !conv.muted
      try {
        await socialApi.setMuted(conversationId, conv.muted)
      } catch {
        conv.muted = !conv.muted
      }
    },

    /** Apaga a conversa só pra você. */
    async remove(conversationId: string): Promise<void> {
      this.conversations = this.conversations.filter((c) => c.id !== conversationId)
      try {
        await socialApi.clearConversation(conversationId)
      } catch {
        void this.load()
      }
    },

    /** Abre (ou traz pra frente e expande) a caixa de alguém; no máximo 3. */
    openDock(personId: string): void {
      this.dock = [
        { personId, minimized: false },
        ...this.dock.filter((d) => d.personId !== personId),
      ].slice(0, MAX_DOCKED)
    },

    toggleDockMinimized(personId: string): void {
      const chat = this.dock.find((d) => d.personId === personId)
      if (chat) chat.minimized = !chat.minimized
    },

    closeDock(personId: string): void {
      this.dock = this.dock.filter((d) => d.personId !== personId)
    },
  },
})
