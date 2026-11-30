import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { ApiPerson, ApiPost } from '@/lib/socialApi'

// Cada função da API simulada: aceita qualquer argumento e devolve uma Promise.
type ApiFn = (...args: unknown[]) => Promise<unknown>

const api = vi.hoisted(() => ({
  me: vi.fn<ApiFn>(),
  feed: vi.fn<ApiFn>(),
  trending: vi.fn<ApiFn>(),
  people: vi.fn<ApiFn>(),
  updateProfile: vi.fn<ApiFn>(),
  setUseful: vi.fn<ApiFn>(),
  setSaved: vi.fn<ApiFn>(),
  createPost: vi.fn<ApiFn>(),
  deletePost: vi.fn<ApiFn>(),
  setAccepted: vi.fn<ApiFn>(),
  follow: vi.fn<ApiFn>(),
  conversations: vi.fn<ApiFn>(),
  sendMessage: vi.fn<ApiFn>(),
  reportMessage: vi.fn<ApiFn>(),
  openDirect: vi.fn<ApiFn>(),
  markRead: vi.fn<ApiFn>(),
  notifications: vi.fn<ApiFn>(),
  markNotificationRead: vi.fn<ApiFn>(),
  communities: vi.fn<ApiFn>(),
  groups: vi.fn<ApiFn>(),
  setCommunityMember: vi.fn<ApiFn>(),
  createGroup: vi.fn<ApiFn>(),
  createCommunity: vi.fn<ApiFn>(),
}))
vi.mock('@/lib/socialApi', () => ({ socialApi: api }))

import { ApiError } from '@/lib/api'
import { useSocialStore } from '../social'
import { useMessagesStore } from '../messages'
import { describe as describeNotification, useNotificationsStore } from '../notifications'
import { useGroupsStore } from '../groups'

function person(id: string, extra: Partial<ApiPerson> = {}): ApiPerson {
  return {
    id,
    name: `Pessoa ${id}`,
    handle: `p${id}-0001`,
    headline: '',
    avatarUrl: null,
    coverUrl: null,
    bio: '',
    goals: [],
    visibility: 'public',
    rank: {
      tier: 'IRON',
      division: 'IV',
      label: 'Ferro IV',
      points: 0,
      floor: 0,
      nextAt: 50,
      nextLabel: 'Ferro III',
      progress: 0,
    },
    presence: { status: 'offline', minutesAgo: null },
    ...extra,
  }
}

function post(id: string, authorId: string, extra: Partial<ApiPost> = {}): ApiPost {
  return {
    id,
    authorId,
    kind: 'duvida',
    body: `post ${id}`,
    topic: null,
    tags: [],
    visibility: 'public',
    place: null,
    createdAt: `2026-10-15T12:00:0${id.length}.000Z`,
    usefulCount: 0,
    commentCount: 0,
    useful: false,
    saved: false,
    acceptedCommentId: null,
    ...extra,
  }
}

// Mesmo stub de auth.spec.ts: o localStorage global do Node conflita com o jsdom.
function createMemoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() {
      return data.size
    },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage())
  setActivePinia(createPinia())
  for (const fn of Object.values(api)) fn.mockReset()
})

describe('social store', () => {
  it('carrega relações e monta amigos (seguem um ao outro)', async () => {
    api.me.mockResolvedValue({
      meId: 'u0',
      relations: { following: ['a', 'b'], followers: ['a'], requestsIn: ['c'], requestsOut: [] },
      people: [person('a'), person('b'), person('c')],
    })
    const social = useSocialStore()
    await social.loadMe()
    expect(social.friends.map((p) => p.id)).toEqual(['a'])
    expect(social.requestPeople.map((p) => p.id)).toEqual(['c'])
    expect(social.followState('b')).toBe('following')
  })

  it('trocar a capa não reenvia a foto já salva no storage (servidor só aceita data URL)', async () => {
    const saved = '/api/v1/social/media/foto.jpeg'
    api.me.mockResolvedValue({
      meId: 'me',
      relations: { following: [], followers: [], requestsIn: [], requestsOut: [] },
      people: [person('me', { avatarUrl: saved })],
    })
    api.updateProfile.mockResolvedValue({ ok: true, person: person('me', { avatarUrl: saved }) })
    const social = useSocialStore()
    await social.loadMe()
    const cover = 'data:image/jpeg;base64,AAAA'
    const result = await social.saveMyProfile({ coverUrl: cover })
    expect(result).toEqual({ ok: true })
    const body = api.updateProfile.mock.calls[0]![0] as Record<string, unknown>
    expect(body.coverUrl).toBe(cover)
    expect('avatarUrl' in body).toBe(false)
  })

  it('feed filtra por tipo, "seguindo" e tag sobre o que veio do backend', async () => {
    api.feed.mockResolvedValue({
      posts: [
        post('1', 'a', { tags: ['enem'] }),
        post('22', 'x', { kind: 'material' }),
        post('333', 'me'),
      ],
      acceptedAnswers: [],
      people: [person('a'), person('x')],
    })
    const social = useSocialStore()
    social.following = ['a']
    await social.loadFeed()
    expect(social.feed('all')).toHaveLength(3)
    expect(social.feed('material').map((p) => p.id)).toEqual(['22'])
    expect(
      social
        .feed('following')
        .map((p) => p.id)
        .sort(),
    ).toEqual(['1', '333'])
    expect(social.feed('all', null, 'enem').map((p) => p.id)).toEqual(['1'])
    expect(social.myPosts.map((p) => p.id)).toEqual(['333'])
  })

  it('útil é otimista e desfaz se o backend recusar; nunca no próprio post', async () => {
    api.feed.mockResolvedValue({
      posts: [post('1', 'a'), post('22', 'me')],
      acceptedAnswers: [],
      people: [person('a')],
    })
    const social = useSocialStore()
    await social.loadFeed()
    api.setUseful.mockRejectedValueOnce(new Error('403'))
    await social.toggleUseful('1')
    expect(social.postById('1')).toMatchObject({ useful: false, usefulCount: 0 })
    api.setUseful.mockResolvedValueOnce(undefined)
    await social.toggleUseful('1')
    expect(social.postById('1')).toMatchObject({ useful: true, usefulCount: 1 })
    await social.toggleUseful('22')
    expect(api.setUseful).toHaveBeenCalledTimes(2)
  })

  it('publicar põe no feed (post de grupo fica fora) e limpa o rascunho', async () => {
    const social = useSocialStore()
    api.createPost.mockResolvedValueOnce({
      posts: [post('9', 'me')],
      acceptedAnswers: [],
      people: [],
    })
    api.trending.mockResolvedValue([])
    social.openComposer('duvida')
    social.draft!.body = 'Por que?'
    expect((await social.publish())?.id).toBe('9')
    expect(social.feedIds[0]).toBe('9')
    expect(social.draft).toBeNull()

    api.createPost.mockResolvedValueOnce({
      posts: [post('10', 'me', { place: { type: 'group', id: 'g1' } })],
      acceptedAnswers: [],
      people: [],
    })
    social.openComposer('discussao', { type: 'group', id: 'g1' })
    social.draft!.body = 'cronograma'
    await social.publish()
    expect(social.feedIds).not.toContain('10')
    expect(social.postsIn({ type: 'group', id: 'g1' }).map((p) => p.id)).toEqual(['10'])
  })

  it('só remove post de comunidade depois da confirmação do backend', async () => {
    api.feed.mockResolvedValue({
      posts: [post('9', 'me', { place: { type: 'community', id: 'c1' } })],
      acceptedAnswers: [],
      people: [],
    })
    const social = useSocialStore()
    await social.loadFeed()
    social.placePostIds['community:c1'] = ['9']

    api.deletePost.mockRejectedValueOnce(new Error('500'))
    await expect(social.deletePost('9')).resolves.toBe(false)
    expect(social.postById('9')).toBeDefined()
    expect(social.postsIn({ type: 'community', id: 'c1' }).map((item) => item.id)).toEqual(['9'])

    api.deletePost.mockResolvedValueOnce(undefined)
    await expect(social.deletePost('9')).resolves.toBe(true)
    expect(social.postById('9')).toBeNull()
    expect(social.postsIn({ type: 'community', id: 'c1' })).toEqual([])
  })

  it('resposta aceita alterna e só vale na própria dúvida', async () => {
    api.feed.mockResolvedValue({
      posts: [post('1', 'me'), post('22', 'a')],
      acceptedAnswers: [],
      people: [person('a')],
    })
    const social = useSocialStore()
    await social.loadFeed()
    await social.acceptAnswer('1', 'c1')
    expect(api.setAccepted).toHaveBeenLastCalledWith('1', 'c1')
    await social.acceptAnswer('1', 'c1')
    expect(api.setAccepted).toHaveBeenLastCalledWith('1', null)
    await social.acceptAnswer('22', 'c2')
    expect(api.setAccepted).toHaveBeenCalledTimes(2)
  })
})

describe('messages store', () => {
  const bundle = {
    conversations: [
      {
        id: 'c1',
        kind: 'direct' as const,
        groupId: null,
        userA: 'a',
        userB: 'me',
        lastReadAt: '2026-10-15T10:00:00.000Z',
        muted: false,
        messages: [
          { id: 'm1', from: 'a', body: 'oi', sentAt: '2026-10-15T11:00:00.000Z' },
          { id: 'm2', from: 'me', body: 'olá', sentAt: '2026-10-15T09:00:00.000Z' },
        ],
      },
    ],
    groups: [],
    people: [person('a')],
  }

  it('conversa direta aponta pra outra pessoa e conta não lidas', async () => {
    api.conversations.mockResolvedValue(bundle)
    api.markRead.mockResolvedValue(undefined)
    const messages = useMessagesStore()
    await messages.load()
    const conv = messages.withPerson('a')!
    expect(conv.id).toBe('c1')
    expect(messages.unreadIn(conv)).toBe(1)
    expect(messages.unreadConversations).toBe(1)
    messages.markRead('c1')
    expect(messages.unreadIn(conv)).toBe(0)
    expect(api.markRead).toHaveBeenCalledWith('c1')
  })

  it('streaming e "visto": recebe mensagem no lugar, sem duplicar, e leitura dos outros', async () => {
    api.conversations.mockResolvedValue({
      ...bundle,
      conversations: [
        {
          ...bundle.conversations[0]!,
          readBy: [{ userId: 'a', lastReadAt: '2026-10-15T08:00:00.000Z' }],
        },
      ],
    })
    const messages = useMessagesStore()
    await messages.load()
    expect(messages.byId('c1')!.readBy).toEqual({ a: '2026-10-15T08:00:00.000Z' })
    const novo = { id: 'm3', from: 'a', body: 'tudo bem?', sentAt: '2026-10-15T12:00:00.000Z' }
    messages.receiveMessage('c1', novo)
    messages.receiveMessage('c1', novo)
    expect(messages.byId('c1')!.messages.filter((m) => m.id === 'm3')).toHaveLength(1)
    expect(api.conversations).toHaveBeenCalledTimes(1)
    messages.receiveRead('c1', 'a', '2026-10-15T12:30:00.000Z')
    messages.receiveRead('c1', 'a', '2026-10-15T09:00:00.000Z') // mais antiga não volta atrás
    expect(messages.byId('c1')!.readBy.a).toBe('2026-10-15T12:30:00.000Z')
    // Conversa desconhecida: recarrega pelas rotas autenticadas.
    messages.receiveMessage('c9', { ...novo, id: 'm9' })
    expect(api.conversations).toHaveBeenCalledTimes(2)
  })

  it('aba escondida não marca como lida (evita "visto" falso)', async () => {
    api.conversations.mockResolvedValue(bundle)
    api.markRead.mockResolvedValue(undefined)
    const messages = useMessagesStore()
    await messages.load()
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    messages.markRead('c1')
    expect(api.markRead).not.toHaveBeenCalled()
    visibility.mockRestore()
  })

  describe('segurança das mensagens', () => {
    async function friendConversation() {
      const social = useSocialStore()
      social.mergePeople([person('a')])
      social.following = ['a']
      social.followers = ['a']
      api.conversations.mockResolvedValue(bundle)
      const messages = useMessagesStore()
      await messages.load()
      return messages
    }

    it('mostra o aviso do servidor quando a mensagem sai com marca de contato', async () => {
      const messages = await friendConversation()
      api.sendMessage.mockResolvedValue({
        ...bundle,
        safetyNotice: { flags: ['CONTACT_EXCHANGE'], message: 'Enviada com um aviso.' },
      })
      await messages.send('c1', 'me chama no zap 91 98888-7777')
      expect(messages.notice).toEqual({ tone: 'warning', text: 'Enviada com um aviso.' })
    })

    it('explica o bloqueio de conteúdo sexual e devolve nulo', async () => {
      const messages = await friendConversation()
      api.sendMessage.mockRejectedValue(
        new ApiError(422, 'MESSAGE_BLOCKED', 'Esta mensagem não foi enviada.'),
      )
      expect(await messages.send('c1', 'manda nudes')).toBeNull()
      expect(messages.notice).toEqual({ tone: 'error', text: 'Esta mensagem não foi enviada.' })
    })

    it('explica a restrição temporária de mensagens diretas', async () => {
      const messages = await friendConversation()
      api.sendMessage.mockRejectedValue(
        new ApiError(403, 'MESSAGING_RESTRICTED', 'Suas mensagens estão limitadas.'),
      )
      await messages.send('c1', 'oi')
      expect(messages.notice?.text).toBe('Suas mensagens estão limitadas.')
    })

    it('erro genérico não vaza detalhe do servidor', async () => {
      const messages = await friendConversation()
      api.sendMessage.mockRejectedValue(new ApiError(500, undefined, 'stack interna'))
      await messages.send('c1', 'oi')
      expect(messages.notice?.text).toBe('Não foi possível enviar a mensagem agora.')
    })

    it('denunciar marca a mensagem e orienta a vítima', async () => {
      const messages = await friendConversation()
      api.reportMessage.mockResolvedValue(undefined)
      expect(await messages.reportMessage('c1', 'm1')).toBe(true)
      expect(api.reportMessage).toHaveBeenCalledWith('c1', 'm1')
      expect(messages.byId('c1')!.messages.find((m) => m.id === 'm1')!.reported).toBe(true)
      expect(messages.notice?.tone).toBe('info')
      expect(messages.notice?.text).toContain('bloqueie a pessoa')
    })

    it('falha ao denunciar avisa sem marcar como denunciada', async () => {
      const messages = await friendConversation()
      api.reportMessage.mockRejectedValue(new Error('offline'))
      expect(await messages.reportMessage('c1', 'm1')).toBe(false)
      expect(messages.byId('c1')!.messages.find((m) => m.id === 'm1')!.reported).toBeUndefined()
      expect(messages.notice?.tone).toBe('error')
    })
  })

  it('só amigos abrem conversa nova', async () => {
    const messages = useMessagesStore()
    expect(await messages.openWith('x')).toBeNull()
    expect(api.openDirect).not.toHaveBeenCalled()
    const social = useSocialStore()
    social.mergePeople([person('x')])
    social.following = ['x']
    social.followers = ['x']
    api.openDirect.mockResolvedValue({
      ...bundle,
      conversations: [
        { ...bundle.conversations[0]!, id: 'c9', userA: 'me', userB: 'x', messages: [] },
      ],
    })
    expect((await messages.openWith('x'))?.id).toBe('c9')
  })
})

describe('notifications', () => {
  it('texto e destino por tipo', () => {
    const base = {
      id: 'n',
      actorId: 'a',
      postId: 'p1',
      groupId: 'g1',
      groupName: 'Revisão',
      createdAt: '',
      readAt: null,
    }
    expect(describeNotification({ ...base, type: 'follow_request' })).toEqual({
      text: 'pediu pra seguir você.',
      target: { kind: 'people', tab: 'pedidos' },
    })
    expect(describeNotification({ ...base, type: 'comment' }).target).toEqual({
      kind: 'post',
      postId: 'p1',
    })
    expect(describeNotification({ ...base, type: 'group_request' })).toEqual({
      text: 'pediu pra entrar em Revisão.',
      target: { kind: 'path', path: '/grupos/g1?aba=membros' },
    })
    expect(describeNotification({ ...base, type: 'follow_accepted' }, 'ana-1234').target).toEqual({
      kind: 'path',
      path: '/u/ana-1234',
    })
  })

  it('carrega e marca como lida', async () => {
    api.notifications.mockResolvedValue({
      notifications: [
        {
          id: 'n1',
          type: 'follow',
          actorId: 'a',
          postId: null,
          groupId: null,
          groupName: null,
          createdAt: '2026-10-15T12:00:00.000Z',
          readAt: null,
        },
      ],
      people: [person('a')],
    })
    api.markNotificationRead.mockResolvedValue(undefined)
    const notifications = useNotificationsStore()
    await notifications.load()
    expect(notifications.unreadCount).toBe(1)
    notifications.markRead('n1')
    expect(notifications.unreadCount).toBe(0)
  })
})

describe('groups store', () => {
  it('cria comunidade e devolve o erro do servidor (BR-SOCIAL-015)', async () => {
    const community = {
      id: 'cm1',
      slug: 'banco-do-brasil',
      name: 'Banco do Brasil',
      description: 'Estudo para o BB.',
      icon: 'bi-bank',
      goals: ['concurso'],
      rules: [],
      membersCount: 1,
      isMember: true,
      moderators: ['me'],
    }
    api.createCommunity.mockResolvedValue({ community, communities: [community], people: [] })
    const groups = useGroupsStore()
    const input = {
      name: 'Banco do Brasil',
      description: 'Estudo para o BB.',
      icon: 'bi-bank',
      goals: ['concurso'],
      rules: [],
    }
    await expect(groups.createCommunity(input)).resolves.toEqual({ ok: true, community })
    expect(groups.myCommunities.map((c) => c.id)).toEqual(['cm1'])
    api.createCommunity.mockRejectedValue(
      new ApiError(400, 'BAD_REQUEST', 'Cada conta pode criar até 3 comunidades.'),
    )
    await expect(groups.createCommunity(input)).resolves.toEqual({
      ok: false,
      error: 'Cada conta pode criar até 3 comunidades.',
    })
  })

  it('participar de comunidade é otimista e desfaz em erro', async () => {
    api.communities.mockResolvedValue({
      communities: [
        {
          id: 'c1',
          slug: 'enem',
          name: 'ENEM',
          description: '',
          icon: '',
          goals: ['enem'],
          rules: [],
          membersCount: 3,
          moderators: [],
          isMember: false,
        },
      ],
      people: [],
    })
    const groups = useGroupsStore()
    await groups.loadCommunities()
    expect(groups.suggestedCommunities(['enem']).map((c) => c.id)).toEqual(['c1'])
    api.setCommunityMember.mockRejectedValueOnce(new Error('500'))
    await groups.joinCommunity('c1')
    expect(groups.isCommunityMember('c1')).toBe(false)
    api.setCommunityMember.mockResolvedValueOnce(undefined)
    await groups.joinCommunity('c1')
    expect(groups.myCommunities.map((c) => c.id)).toEqual(['c1'])
    expect(groups.communityById('c1')!.membersCount).toBe(4)
  })

  it('erro de validação do backend vira mensagem pra tela', async () => {
    api.createGroup.mockRejectedValue(
      new ApiError(400, undefined, 'O nome precisa ter de 3 a 60 caracteres.'),
    )
    const groups = useGroupsStore()
    expect(
      await groups.createGroup({ name: 'a', description: '', privacy: 'open', topic: '' }),
    ).toEqual({
      ok: false,
      error: 'O nome precisa ter de 3 a 60 caracteres.',
    })
  })

  it('papel no grupo pelo "me"', () => {
    const groups = useGroupsStore()
    const base = {
      id: 'g',
      name: 'G',
      description: '',
      privacy: 'closed' as const,
      topic: '',
      createdAt: '',
      inviteCode: '',
      members: ['a'],
      admins: ['a'],
      requests: [] as string[],
    }
    expect(groups.roleIn({ ...base, members: ['me'], admins: ['me'] })).toBe('admin')
    expect(groups.roleIn({ ...base, members: ['a', 'me'] })).toBe('member')
    expect(groups.roleIn({ ...base, requests: ['me'] })).toBe('requested')
    expect(groups.roleIn(base)).toBe('none')
  })
})
