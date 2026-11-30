import { adminOverageCrossed } from '@/lib/adminOverage'
import { useUiStore } from '@/stores/ui'
import { defineStore } from 'pinia'
import {
  ApiError,
  api,
  getActiveOrganizationId,
  isEmailNotVerified,
  type AiModelOption,
  type AiQuotaStatus,
  type TutorAttachment,
  type TutorConversationMessage,
  type TutorConversationSummary,
} from '@/lib/api'

// Chat com o tutor de IA (drawer à direita). As conversas e mensagens ficam
// na conta (/users/me/conversations, PostgreSQL com RLS); o servidor monta a
// janela de histórico enviada ao provider (core/tutor/conversation-window.ts).
// Sem resposta do backend o histórico mostra o aviso de "não foi possível
// carregar" — nada é guardado no navegador.

const TITLE_LENGTH = 60
/** Chave do anexo da conversa que ainda não foi criada no servidor. */
const NEW_CONVERSATION = ''

export interface ChatMessage extends TutorConversationMessage {
  error?: boolean
  /** Falha passageira: o balão de erro oferece "Tentar de novo" com o mesmo pedido. */
  retry?: { text: string; selection?: string; page?: string }
  /** Parte da tela que foi junto como contexto (só nesta sessão; o servidor não guarda). */
  selection?: string
}

export interface ConversationContext {
  topicId: string
  topic: string
  discipline: string
}

export interface Conversation {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
  context?: ConversationContext
  archived?: boolean
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** ADMIN sem limite: avisa ao passar de 100%, 150%, 200%... da cota do Apex. */
function alertAdminOverage(before: AiQuotaStatus | null, after: AiQuotaStatus): void {
  if (!after.unlimited) return
  const crossed = adminOverageCrossed(before?.tokens.percent ?? 0, after.tokens.percent)
  if (crossed !== null)
    useUiStore().toast(`Alerta ADMIN: passamos de ${crossed}% da cota mensal do Apex.`)
}

function quotaMessage(usage: AiQuotaStatus | null): string {
  return usage?.blockedReason === 'DAILY_QUESTIONS'
    ? 'Você atingiu o limite de perguntas de hoje. Volte amanhã ou conheça o plano Pro, sem limite diário.'
    : 'Você usou todos os tokens de IA deste mês. Eles renovam no início do próximo mês; o plano Pro tem 3× mais.'
}

function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > TITLE_LENGTH ? `${clean.slice(0, TITLE_LENGTH - 1)}…` : clean
}

function toConversation(
  summary: TutorConversationSummary,
  messages: ChatMessage[] = [],
): Conversation {
  return {
    id: summary.id,
    title: summary.title,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    messages,
    ...(summary.context ? { context: summary.context as ConversationContext } : {}),
    ...(summary.archived ? { archived: true } : {}),
  }
}

export const useTutorStore = defineStore('tutor', {
  state: () => ({
    open: false,
    sending: false,
    loading: false,
    error: null as string | null,
    /** Primeira pergunta que falhou antes de a conversa existir; liga o "Tentar de novo" do aviso. */
    startRetry: null as ChatMessage['retry'] | null,
    /** Texto do campo do chat — fica no store pra outras telas deixarem uma pergunta começada. */
    draft: '',
    view: 'chat' as 'chat' | 'history',
    conversations: [] as Conversation[],
    activeId: null as string | null,
    /** Contexto pra próxima conversa nova (ex.: aberta da página de estudo). */
    pendingContext: null as ConversationContext | null,
    /** Carga do histórico da conta. */
    historyStatus: 'idle' as 'idle' | 'loading' | 'ready' | 'error',
    /** Cota de IA da conta (tokens do mês e perguntas do dia); null até o servidor responder. */
    usage: null as AiQuotaStatus | null,
    /** Modelos do plano no ar agora; vazio esconde o seletor. */
    models: [] as AiModelOption[],
    /** 'auto' deixa o servidor escolher. */
    model: 'auto',
    /** Anexo por conversa (só em memória; o servidor não guarda o arquivo nem o texto). */
    attachments: {} as Record<string, TutorAttachment>,
    attaching: false,
  }),

  getters: {
    active: (state) => state.conversations.find((c) => c.id === state.activeId) ?? null,
    messages(): ChatMessage[] {
      return this.active?.messages ?? []
    },
    attachment: (state): TutorAttachment | null =>
      state.attachments[state.activeId ?? NEW_CONVERSATION] ?? null,
    /** Mais recentes primeiro (inclui arquivadas — a busca usa). */
    sortedConversations: (state) =>
      [...state.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    activeConversations(): Conversation[] {
      return this.sortedConversations.filter((c) => !c.archived)
    },
    archivedConversations(): Conversation[] {
      return this.sortedConversations.filter((c) => c.archived)
    },
  },

  actions: {
    /** Carrega o histórico persistido da conta autenticada. */
    hydrate(): Promise<void> {
      return this.loadConversations()
    },

    load(): Promise<void> {
      return this.loadConversations()
    },

    /** Quanto do orçamento mensal de tokens a conta já usou. Falha em silêncio: a barra só não aparece. */
    async loadUsage(): Promise<void> {
      try {
        this.usage = await api.getAiUsage()
      } catch {
        // Sem a cota, o chat continua; o servidor ainda aplica o limite. Não mostra número velho.
        this.usage = null
      }
    },

    async loadModels(): Promise<void> {
      try {
        this.models = (await api.getAiModels()).models
        if (this.model !== 'auto' && !this.models.some((m) => m.id === this.model)) {
          this.model = 'auto'
        }
      } catch {
        // Sem a lista, o seletor some e o servidor usa o automático.
        this.models = []
        this.model = 'auto'
      }
    },

    async loadConversations(): Promise<void> {
      void this.loadUsage()
      void this.loadModels()
      if (this.loading) return
      this.loading = true
      this.historyStatus = 'loading'
      this.error = null
      try {
        const { items } = await api.listMyConversations()
        const cachedMessages = new Map(this.conversations.map((item) => [item.id, item.messages]))
        this.conversations = items.map((item) =>
          toConversation(item, cachedMessages.get(item.id) ?? []),
        )
        if (this.activeId && !this.conversations.some((item) => item.id === this.activeId)) {
          this.activeId = null
        }
        this.historyStatus = 'ready'
      } catch {
        this.historyStatus = 'error'
        this.error = 'Não foi possível carregar o histórico do tutor.'
      } finally {
        this.loading = false
      }
    },

    /** Troca de conta: descarta o histórico em memória. */
    reset(): void {
      this.$reset()
    },

    openChat(question?: string): void {
      this.open = true
      this.view = 'chat'
      if (question?.trim()) void this.send(question)
    },

    /** Abre o chat com o campo pré-preenchido, sem enviar. Com contexto, começa uma conversa nova. */
    openWithDraft(text: string, context?: ConversationContext): void {
      if (context && this.active?.context?.topicId !== context.topicId) {
        this.newConversation(context)
      }
      this.draft = text
      this.open = true
      this.view = 'chat'
    },

    close(): void {
      this.open = false
    },

    /** Volta pra tela vazia; a conversa é persistida na primeira mensagem. */
    newConversation(context?: ConversationContext): void {
      this.activeId = null
      this.pendingContext = context ?? null
      delete this.attachments[NEW_CONVERSATION]
      this.draft = ''
      this.error = null
      this.view = 'chat'
    },

    select(id: string): void {
      const conversation = this.conversations.find((item) => item.id === id)
      if (!conversation) return
      this.activeId = id
      this.pendingContext = null
      this.view = 'chat'
      if (!conversation.messages.length) void this.loadMessages(id)
    },

    async loadMessages(id: string): Promise<void> {
      try {
        const { items } = await api.getMyConversationMessages(id)
        const conversation = this.conversations.find((item) => item.id === id)
        if (conversation && !conversation.messages.length) conversation.messages = items
      } catch {
        this.error = 'Não foi possível carregar as mensagens desta conversa.'
      }
    },

    rename(id: string, title: string): void {
      const conversation = this.conversations.find((item) => item.id === id)
      const clean = title.trim()
      if (!conversation || !clean) return
      const previous = conversation.title
      conversation.title = titleFrom(clean)
      void api.updateMyConversation(id, { title: conversation.title }).catch(() => {
        conversation.title = previous
        this.error = 'Não foi possível renomear a conversa.'
      })
    },

    archive(id: string, archived = true): void {
      const conversation = this.conversations.find((item) => item.id === id)
      if (!conversation) return
      const previous = conversation.archived
      conversation.archived = archived
      if (archived && this.activeId === id) this.activeId = null
      void api.updateMyConversation(id, { archived }).catch(() => {
        conversation.archived = previous
        this.error = 'Não foi possível alterar o arquivamento da conversa.'
      })
    },

    remove(id: string): void {
      const index = this.conversations.findIndex((item) => item.id === id)
      if (index < 0) return
      const [removed] = this.conversations.splice(index, 1)
      const wasActive = this.activeId === id
      if (wasActive) this.activeId = null
      void api.deleteMyConversation(id).catch(() => {
        if (removed) this.conversations.splice(index, 0, removed)
        if (wasActive) this.activeId = id
        this.error = 'Não foi possível excluir a conversa.'
      })
    },

    /** Lê o arquivo no servidor e prende o texto à conversa aberta. */
    async attach(file: File): Promise<boolean> {
      if (this.attaching) return false
      const key = this.activeId ?? NEW_CONVERSATION
      this.attaching = true
      this.error = null
      try {
        this.attachments[key] = await api.uploadTutorAttachment(file)
        // Foto é lida por IA e conta na cota; atualiza a barra.
        void this.loadUsage()
        return true
      } catch (error) {
        if (error instanceof ApiError && error.code === 'AI_QUOTA_EXCEEDED') {
          await this.loadUsage()
          this.error = quotaMessage(this.usage)
        } else {
          // 4xx explica o motivo (tipo, tamanho, sem texto); o resto é genérico.
          this.error =
            error instanceof ApiError && error.status < 500
              ? error.message
              : 'Não foi possível ler o arquivo agora — tente de novo em instantes.'
        }
        return false
      } finally {
        this.attaching = false
      }
    },

    removeAttachment(): void {
      delete this.attachments[this.activeId ?? NEW_CONVERSATION]
    },

    /** Compatibilidade: "limpar" agora é começar uma conversa nova. */
    clear(): void {
      this.newConversation()
    },

    /** Reenvia a pergunta que falhou: tira o balão de erro e a pergunta não salva, e manda de novo. */
    async retry(errorId: string): Promise<boolean> {
      const messages = this.active?.messages
      const index = messages?.findIndex((item) => item.id === errorId) ?? -1
      const failed = index >= 0 ? messages![index] : undefined
      if (!messages || !failed?.retry || this.sending) return false
      const previous = messages[index - 1]
      const unsaved = previous?.role === 'user' && previous.id.startsWith('pending-')
      messages.splice(unsaved ? index - 1 : index, unsaved ? 2 : 1)
      return this.send(failed.retry.text, failed.retry.selection, failed.retry.page)
    },

    /** Reenvia a primeira pergunta quando a conversa nem chegou a ser criada. */
    async retryStart(): Promise<boolean> {
      const pending = this.startRetry
      if (!pending || this.sending) return false
      return this.send(pending.text, pending.selection, pending.page)
    },

    async send(text: string, selection?: string, page?: string): Promise<boolean> {
      const message = text.trim()
      if (!message || this.sending) return false
      if (!getActiveOrganizationId()) {
        this.draft = message
        this.error = 'Aguarde o carregamento da sua organização antes de usar o tutor.'
        return false
      }

      this.sending = true
      this.error = null
      this.startRetry = null
      let conversation = this.active
      try {
        if (!conversation) {
          const created = await api.createMyConversation({
            title: titleFrom(message),
            ...(this.pendingContext ? { context: this.pendingContext } : {}),
          })
          conversation = toConversation(created)
          this.conversations.push(conversation)
          this.activeId = conversation.id
          this.pendingContext = null
          const pending = this.attachments[NEW_CONVERSATION]
          if (pending) {
            this.attachments[conversation.id] = pending
            delete this.attachments[NEW_CONVERSATION]
          }
        }

        conversation.archived = false
        const pendingId = `pending-${newId()}`
        conversation.messages.push({
          id: pendingId,
          role: 'user',
          content: message,
          createdAt: new Date().toISOString(),
          ...(selection ? { selection } : {}),
        })
        conversation.updatedAt = new Date().toISOString()

        try {
          const response = await api.sendMyConversationMessage(conversation.id, {
            message,
            ...(this.model !== 'auto' ? { model: this.model } : {}),
            // topicId incluso: num assunto pessoal, o servidor junta o material da web.
            ...(conversation.context ? { context: conversation.context } : {}),
            ...(selection ? { selection } : {}),
            ...(page ? { page } : {}),
            ...(this.attachment
              ? { attachment: { name: this.attachment.name, text: this.attachment.text } }
              : {}),
          })
          const pendingIndex = conversation.messages.findIndex((item) => item.id === pendingId)
          if (pendingIndex >= 0)
            conversation.messages[pendingIndex] = {
              ...response.messages.user,
              ...(selection ? { selection } : {}),
            }
          conversation.messages.push(response.messages.assistant)
          conversation.updatedAt = response.messages.assistant.createdAt
          if (response.quota) {
            alertAdminOverage(this.usage, response.quota)
            this.usage = response.quota
          }
        } catch (error) {
          const quotaBlocked = error instanceof ApiError && error.code === 'AI_QUOTA_EXCEEDED'
          const unverified = isEmailNotVerified(error)
          // Outra chamada de IA da conta ainda corre (ex.: um cartão de estudo): nada foi enviado.
          const inProgress = error instanceof ApiError && error.code === 'AI_CALL_IN_PROGRESS'
          // Uso indevido barrado pelo servidor (BR-AI-012): nada foi cobrado; mostra o motivo.
          const inputBlocked = error instanceof ApiError && error.code === 'AI_INPUT_BLOCKED'
          if (unverified || inProgress || inputBlocked) {
            const pendingIndex = conversation.messages.findIndex((item) => item.id === pendingId)
            if (pendingIndex >= 0) conversation.messages.splice(pendingIndex, 1)
            this.draft = message
          }
          // Cota barrou mas a conta ainda pode perguntar: foi o anexo que passou do saldo.
          let attachmentBlocked = false
          if (quotaBlocked) {
            await this.loadUsage()
            attachmentBlocked = this.usage?.allowed === true
            const pendingIndex = conversation.messages.findIndex((item) => item.id === pendingId)
            if (pendingIndex >= 0) conversation.messages.splice(pendingIndex, 1)
            this.draft = message
          }
          conversation.messages.push({
            id: `error-${newId()}`,
            role: 'assistant',
            content:
              unverified || inputBlocked || attachmentBlocked
                ? (error as ApiError).message
                : inProgress
                  ? 'Já há uma resposta de IA sendo gerada. Espere terminar e envie de novo.'
                  : quotaBlocked
                    ? quotaMessage(this.usage)
                    : 'O tutor não respondeu agora — tente de novo em instantes.',
            createdAt: new Date().toISOString(),
            error: true,
            // O servidor só grava a troca quando a IA responde e devolve a cota na falha: reenviar
            // não duplica a pergunta nem cobra duas vezes.
            ...(unverified || inProgress || inputBlocked || quotaBlocked
              ? {}
              : {
                  retry: {
                    text: message,
                    ...(selection ? { selection } : {}),
                    ...(page ? { page } : {}),
                  },
                }),
          })
          return false
        }
      } catch (error) {
        // O servidor explica o limite de conversas do plano; os demais erros são genéricos.
        const explained =
          isEmailNotVerified(error) ||
          (error instanceof ApiError && error.code === 'CONVERSATION_LIMIT_REACHED')
        this.error = explained
          ? (error as ApiError).message
          : 'Não foi possível iniciar a conversa com o tutor.'
        // Nada foi criado nem cobrado: reenviar é seguro. Limite e e-mail pedem ação da pessoa.
        if (!explained)
          this.startRetry = {
            text: message,
            ...(selection ? { selection } : {}),
            ...(page ? { page } : {}),
          }
        return false
      } finally {
        this.sending = false
      }
      return true
    },
  },
})
