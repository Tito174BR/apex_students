import { realtime, type RealtimeEvent } from '@/lib/realtime'
import { normalize } from '@/lib/socialApi'
import type { DirectMessage } from '@/stores/messages'

type RealtimeSubscription = {
  subscribe(listener: (event: RealtimeEvent) => void): () => void
}

interface SocialRealtimeTargets {
  reloadConversations(): void
  reloadNotifications(): void
  /** Alguém entrou, saiu ou foi removido de um grupo: o grupo e o chat dele mudam na hora. */
  reloadGroups?(): void
  /** Streaming: mensagem nova numa conversa. */
  receiveMessage?(conversationId: string, message: DirectMessage): void
  /** "Visto": outro participante leu a conversa até `lastReadAt`. */
  receiveRead?(conversationId: string, userId: string, lastReadAt: string): void
}

/**
 * Eventos sociais chegam ao dono da sessão. Mensagem nova e leitura trazem o mínimo para
 * atualizar a tela no lugar (o servidor só os envia a quem participa da conversa); o resto é
 * sinal de invalidação, e os dados vêm das rotas autenticadas, com RLS. Ao reconectar,
 * `realtime.ready` resincroniza o que pode ter mudado durante a queda.
 */
export function bindSocialRealtime(
  targets: SocialRealtimeTargets,
  client: RealtimeSubscription = realtime,
): () => void {
  return client.subscribe((event) => {
    if (event.type === 'realtime.ready') {
      targets.reloadConversations()
      targets.reloadNotifications()
      return
    }
    if (event.type === 'social.message.created') {
      // O id da conta vira "me", como nas respostas da API.
      const data = normalize(event.data) as {
        conversationId?: unknown
        message?: DirectMessage
      }
      if (typeof data.conversationId === 'string' && data.message && targets.receiveMessage) {
        targets.receiveMessage(data.conversationId, data.message)
      } else targets.reloadConversations()
      return
    }
    if (event.type === 'social.conversation.read') {
      const data = event.data as {
        conversationId?: unknown
        userId?: unknown
        lastReadAt?: unknown
      }
      if (
        typeof data.conversationId === 'string' &&
        typeof data.userId === 'string' &&
        typeof data.lastReadAt === 'string'
      ) {
        targets.receiveRead?.(data.conversationId, data.userId, data.lastReadAt)
      }
      return
    }
    if (event.type === 'social.group.updated') {
      targets.reloadGroups?.()
      targets.reloadConversations()
      return
    }
    if (event.type === 'social.conversation.updated') {
      targets.reloadConversations()
      return
    }
    if (event.type === 'social.notification.updated') {
      targets.reloadNotifications()
    }
  })
}
