import { defineStore } from 'pinia'
import { socialApi, type ApiNotification, type ApiNotificationType } from '@/lib/socialApi'
import { useSocialStore } from '@/stores/social'

// Notificações (sino do header). Geradas pelo backend quando alguém segue,
// comenta, aceita resposta ou pede pra entrar num grupo seu. Aqui só se monta
// o texto e o destino de cada tipo. O WebSocket apenas invalida a lista; os
// dados completos continuam vindo da rota autenticada.

export type NotificationTarget =
  | { kind: 'path'; path: string }
  | { kind: 'people'; tab: 'pedidos' | 'seguidores' }
  | { kind: 'post'; postId: string }

export interface AppNotification {
  id: string
  type: ApiNotificationType
  actorId: string | null
  groupId?: string
  text: string
  target: NotificationTarget
  createdAt: string
  read: boolean
}

interface NotificationsState {
  items: AppNotification[]
  open: boolean
  /** Primeira carga concluída (antes disso a lista mostra skeleton). */
  loaded: boolean
  /** Última carga falhou (a lista avisa). */
  failed: boolean
}

/** Texto (sem o nome de quem agiu, que a tela mostra em negrito) e destino. */
export function describe(
  n: ApiNotification,
  actorHandle = '',
): Pick<AppNotification, 'text' | 'target'> {
  const group = n.groupName ?? 'o grupo'
  switch (n.type) {
    case 'follow':
      return { text: 'começou a seguir você.', target: { kind: 'people', tab: 'seguidores' } }
    case 'follow_request':
      return { text: 'pediu pra seguir você.', target: { kind: 'people', tab: 'pedidos' } }
    case 'follow_accepted':
      return {
        text: 'aceitou seu pedido pra seguir.',
        target: { kind: 'path', path: actorHandle ? `/u/${actorHandle}` : '/feed' },
      }
    case 'comment':
      return {
        text: 'comentou na sua publicação.',
        target: { kind: 'post', postId: n.postId ?? '' },
      }
    case 'answer_accepted':
      return {
        text: 'marcou sua resposta como aceita.',
        target: { kind: 'post', postId: n.postId ?? '' },
      }
    case 'group_request':
      return {
        text: `pediu pra entrar em ${group}.`,
        target: { kind: 'path', path: `/grupos/${n.groupId}?aba=membros` },
      }
    case 'group_approved':
      return {
        text: `aprovou sua entrada em ${group}.`,
        target: { kind: 'path', path: `/grupos/${n.groupId}` },
      }
  }
}

export const useNotificationsStore = defineStore('notifications', {
  state: (): NotificationsState => ({ items: [], open: false, loaded: false, failed: false }),

  getters: {
    sorted: (state) => [...state.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    unreadCount: (state) => state.items.filter((n) => !n.read).length,
  },

  actions: {
    async hydrate(): Promise<void> {
      await this.load()
    },

    /** Recarrega na abertura e quando o canal realtime sinaliza mudança. */
    async load(): Promise<void> {
      try {
        const data = await socialApi.notifications()
        const social = useSocialStore()
        social.mergePeople(data.people)
        this.items = data.notifications.map((n) => ({
          id: n.id,
          type: n.type,
          actorId: n.actorId,
          ...(n.groupId ? { groupId: n.groupId } : {}),
          ...describe(n, n.actorId ? (social.personById(n.actorId)?.handle ?? '') : ''),
          createdAt: n.createdAt,
          read: !!n.readAt,
        }))
        this.failed = false
      } catch {
        this.failed = true
      } finally {
        this.loaded = true
      }
    },

    markRead(id: string): void {
      const item = this.items.find((n) => n.id === id)
      if (!item || item.read) return
      item.read = true
      void socialApi.markNotificationRead(id).catch(() => undefined)
    },

    markAllRead(): void {
      for (const item of this.items) item.read = true
      void socialApi.markAllNotificationsRead().catch(() => undefined)
    },

    remove(id: string): void {
      this.items = this.items.filter((n) => n.id !== id)
      void socialApi.deleteNotification(id).catch(() => undefined)
    },
  },
})
