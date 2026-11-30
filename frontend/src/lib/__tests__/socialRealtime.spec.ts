import { describe, expect, it, vi } from 'vitest'
import type { RealtimeEvent } from '@/lib/realtime'
import { bindSocialRealtime } from '@/lib/socialRealtime'

describe('bindSocialRealtime', () => {
  it('atualiza somente a coleção invalidada e resincroniza ambas no reconnect', () => {
    let listener: ((event: RealtimeEvent) => void) | undefined
    const unsubscribe = vi.fn<() => void>()
    const client = {
      subscribe: vi.fn<(next: (event: RealtimeEvent) => void) => () => void>((next) => {
        listener = next
        return unsubscribe
      }),
    }
    const reloadConversations = vi.fn<() => void>()
    const reloadNotifications = vi.fn<() => void>()
    const stop = bindSocialRealtime({ reloadConversations, reloadNotifications }, client)
    const event = (type: string): RealtimeEvent => ({
      type,
      occurredAt: '2026-10-21T12:00:00.000Z',
      data: {},
    })

    listener?.(event('social.conversation.updated'))
    expect(reloadConversations).toHaveBeenCalledTimes(1)
    expect(reloadNotifications).not.toHaveBeenCalled()

    listener?.(event('social.notification.updated'))
    expect(reloadNotifications).toHaveBeenCalledTimes(1)

    listener?.(event('realtime.ready'))
    expect(reloadConversations).toHaveBeenCalledTimes(2)
    expect(reloadNotifications).toHaveBeenCalledTimes(2)

    stop()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('mensagem nova e leitura atualizam no lugar; o id da conta vira "me"', async () => {
    const { setMyId } = await import('@/lib/socialApi')
    setMyId('u-me')
    let listener: ((event: RealtimeEvent) => void) | undefined
    const client = {
      subscribe: (next: (event: RealtimeEvent) => void) => {
        listener = next
        return () => undefined
      },
    }
    const targets = {
      reloadConversations: vi.fn<() => void>(),
      reloadNotifications: vi.fn<() => void>(),
      receiveMessage: vi.fn<(id: string, message: unknown) => void>(),
      receiveRead: vi.fn<(id: string, userId: string, at: string) => void>(),
    }
    bindSocialRealtime(targets, client)
    const message = { id: 'm1', from: 'u-me', body: 'oi', sentAt: '2026-10-21T12:00:00.000Z' }
    listener?.({
      type: 'social.message.created',
      occurredAt: '2026-10-21T12:00:00.000Z',
      data: { conversationId: 'c1', message },
    })
    expect(targets.receiveMessage).toHaveBeenCalledWith('c1', { ...message, from: 'me' })
    listener?.({
      type: 'social.conversation.read',
      occurredAt: '2026-10-21T12:00:00.000Z',
      data: { conversationId: 'c1', userId: 'u-a', lastReadAt: '2026-10-21T12:01:00.000Z' },
    })
    expect(targets.receiveRead).toHaveBeenCalledWith('c1', 'u-a', '2026-10-21T12:01:00.000Z')
    expect(targets.reloadConversations).not.toHaveBeenCalled()
    // Entrar, sair ou ser removido do grupo recarrega o grupo e o chat, sem F5.
    const reloadGroups = vi.fn<() => void>()
    bindSocialRealtime({ ...targets, reloadGroups }, client)
    listener?.({
      type: 'social.group.updated',
      occurredAt: '2026-10-21T12:00:00.000Z',
      data: { groupId: 'g1' },
    })
    expect(reloadGroups).toHaveBeenCalledTimes(1)
    expect(targets.reloadConversations).toHaveBeenCalledTimes(1)
    setMyId(null)
  })
})
