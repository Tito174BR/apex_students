import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type {
  ConversationRow,
  GroupRow,
  PostRow,
  ProfileRow,
  SocialRepository,
  SocialStore,
} from '../../core/ports/social-repository.js';
import { SocialService } from './social.service.js';

const ME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const account = {
  id: ME,
  role: 'STUDENT',
  name: 'Eu',
  username: 'eu',
  discriminator: '0001',
} as never;

function profile(extra: Partial<ProfileRow> = {}): ProfileRow {
  return {
    userId: OTHER,
    name: 'Outra',
    username: 'outra',
    discriminator: '0002',
    headline: '',
    bio: 'segredo',
    links: [],
    visibility: 'public',
    coverPreset: 'theme',
    avatarUrl: null,
    coverUrl: null,
    goals: [],
    rankPoints: 0,
    lastSeenAt: null,
    myFollow: null,
    followsMe: false,
    followersCount: 0,
    followingCount: 0,
    isBeta: false,
    isFounder: false,
    riskLevel: 'NONE',
    ...extra,
  };
}

function postRow(extra: Partial<PostRow> = {}): PostRow {
  return {
    id: 'p1',
    authorId: OTHER,
    kind: 'duvida',
    body: 'oi',
    topicId: null,
    topicLabel: null,
    tags: [],
    visibility: 'public',
    communityId: null,
    groupId: null,
    acceptedCommentId: null,
    createdAt: '2026-10-15T12:00:00.000Z',
    usefulCount: 0,
    commentCount: 0,
    useful: false,
    saved: false,
    followsAuthor: false,
    isGroupMember: false,
    authorVisibility: 'public',
    ...extra,
  };
}

/** Repositório falso: cada teste define só o que usa. */
function service(store: Partial<SocialStore>) {
  const notify = vi.fn(async () => undefined);
  const publishToUser = vi.fn();
  const full = {
    viewerId: ME,
    upsertProfile: async () => undefined,
    notify,
    profiles: async () => [],
    comments: async () => [],
    safetyEvents: async () => [],
    recordSafetyEvent: async () => undefined,
    ...store,
  } as unknown as SocialStore;
  const repository: SocialRepository = {
    run: (_account, operation) => operation(full),
  };
  return {
    social: new SocialService(repository, { publishToUser }),
    notify,
    publishToUser,
  };
}

describe('SocialService', () => {
  it('links da comunidade sobre um assunto: só de posts visíveis, sem repetir (BR-RECO-001)', async () => {
    const topicId = '00000000-0000-4000-8000-0000000000b1';
    const posts = vi.fn(async () => [
      postRow({
        id: 'p1',
        body: 'Ótima aula https://youtu.be/a e http://inseguro.com',
      }),
      postRow({
        id: 'p2',
        body: 'Repetindo https://youtu.be/a e https://x.org/l.pdf',
      }),
      // Perfil fechado sem seguir: o link não pode vazar (BR-SOCIAL-002).
      postRow({
        id: 'p3',
        body: 'https://segredo.com/x',
        authorVisibility: 'followers',
      }),
    ]);
    const { social } = service({
      posts,
      profiles: async () => [profile()],
    });
    const result = await social.topicLinks(account, topicId);
    expect(posts).toHaveBeenCalledWith(
      expect.objectContaining({ topicId, feed: true }),
    );
    expect(result.items.map((i) => [i.url, i.postId])).toEqual([
      ['https://youtu.be/a', 'p1'],
      ['https://x.org/l.pdf', 'p2'],
    ]);
    expect(result.items[0]!.author).toEqual({ id: OTHER, name: 'Outra' });
    expect(() => social.topicLinks(account, 'nao-uuid')).toThrow(
      BadRequestException,
    );
  });

  it('seguir perfil público notifica "follow"; fechado vira pedido', async () => {
    const follow = vi.fn(async () => undefined);
    const open = service({ profiles: async () => [profile()], follow });
    expect(await open.social.follow(account, OTHER)).toEqual({
      state: 'following',
    });
    expect(follow).toHaveBeenCalledWith(OTHER, 'ACCEPTED');
    expect(open.notify).toHaveBeenCalledWith(OTHER, 'follow');
    expect(open.publishToUser).toHaveBeenCalledWith(
      OTHER,
      expect.objectContaining({ type: 'social.notification.updated' }),
    );

    const closed = service({
      profiles: async () => [profile({ visibility: 'followers' })],
      follow,
    });
    expect(await closed.social.follow(account, OTHER)).toEqual({
      state: 'requested',
    });
    expect(closed.notify).toHaveBeenCalledWith(OTHER, 'follow_request');
  });

  it('perfil fechado esconde bio e objetivos de quem não segue', async () => {
    const { social } = service({
      profileByHandle: async () =>
        profile({
          visibility: 'followers',
          goals: [{ goal: 'enem', label: 'ENEM' }],
        }),
      posts: async () => [],
    });
    const result = await social.personByHandle(account, 'outra-0002');
    expect(result.person).toMatchObject({ canSee: false, bio: '', goals: [] });
    expect(result.posts).toEqual([]);
  });

  it('comentar notifica o autor do post', async () => {
    const { social, notify } = service({
      posts: async () => [postRow()],
      insertComment: async () => 'c1',
      comment: async () => ({
        id: 'c1',
        postId: 'p1',
        authorId: ME,
        body: 'x',
        createdAt: '',
        usefulCount: 0,
        useful: false,
      }),
    });
    await social.addComment(account, 'p1', 'Porque sim');
    expect(notify).toHaveBeenCalledWith(OTHER, 'comment', { postId: 'p1' });
  });

  it('resposta aceita com id de comentário malformado vira 404 sem ir ao banco', async () => {
    const comment = vi.fn(async () => null);
    const { social } = service({
      posts: async () => [postRow({ authorId: ME })],
      comment,
    });
    await expect(social.setAcceptedAnswer(account, 'p1', '')).rejects.toThrow(
      'Comentário não encontrado.',
    );
    expect(comment).not.toHaveBeenCalled();
  });

  it('não deixa marcar útil na própria publicação', async () => {
    const { social } = service({
      posts: async () => [postRow({ authorId: ME })],
    });
    await expect(
      social.setPostUseful(account, 'p1', true),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('post "só seguidores" de quem você não segue não aparece', async () => {
    const { social } = service({
      posts: async () => [postRow({ visibility: 'followers' })],
    });
    const feed = await social.feed(account);
    expect(feed.posts).toEqual([]);
  });

  it('conversa direta só entre amigos', async () => {
    const { social } = service({
      findDirect: async () => null,
      profiles: async () => [
        profile({ myFollow: 'ACCEPTED', followsMe: false }),
      ],
    });
    await expect(social.openDirect(account, OTHER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('único admin não sai do grupo', async () => {
    const group: GroupRow = {
      id: 'g1',
      name: 'G',
      description: '',
      privacy: 'closed',
      topic: '',
      communityId: null,
      inviteCode: 'g-1234',
      avatarUrl: null,
      coverUrl: null,
      createdAt: '',
      members: [{ userId: ME, role: 'admin' }],
      requests: [],
    };
    const { social } = service({ groups: async () => [group] });
    await expect(social.leaveGroup(account, 'g1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('grupo cheio (40) não aceita entrada direta, por convite nem aprovação', async () => {
    const members = Array.from({ length: 40 }, (_, i) => ({
      userId: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
      role: i === 0 ? ('admin' as const) : ('member' as const),
    }));
    const group: GroupRow = {
      id: 'g1',
      name: 'G',
      description: '',
      privacy: 'open',
      topic: '',
      communityId: null,
      inviteCode: 'g-1234',
      avatarUrl: null,
      coverUrl: null,
      createdAt: '',
      members,
      requests: [OTHER],
    };
    const addGroupMember = vi.fn(async () => undefined);
    const { social } = service({
      groups: async () => [group],
      addGroupMember,
    });

    await expect(social.joinGroup(account, 'g1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(social.joinByInvite(account, 'g-1234')).rejects.toBeInstanceOf(
      ConflictException,
    );
    const admin = {
      id: members[0]!.userId,
      role: 'STUDENT',
      name: 'Admin',
      username: 'admin',
      discriminator: '0002',
    } as never;
    await expect(
      social.respondGroupRequest(admin, 'g1', OTHER, true),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(addGroupMember).not.toHaveBeenCalled();
  });

  it('comunidade com 500 participantes não aceita novos, mas quem já é membro sai', async () => {
    const community = {
      id: 'c1',
      slug: 'c',
      name: 'C',
      description: '',
      icon: '',
      goals: [],
      rules: [],
      membersCount: 500,
      isMember: false,
      moderators: [],
    };
    const setCommunityMember = vi.fn(async () => undefined);
    const { social } = service({
      communities: async () => [community],
      setCommunityMember,
    });
    await expect(
      social.setCommunityMember(account, 'c1', true),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(setCommunityMember).not.toHaveBeenCalled();

    const member = service({
      communities: async () => [{ ...community, isMember: true }],
      setCommunityMember,
    });
    await member.social.setCommunityMember(account, 'c1', false);
    expect(setCommunityMember).toHaveBeenCalledWith('c1', false);
  });

  it('pedido em grupo fechado notifica os admins', async () => {
    const group: GroupRow = {
      id: 'g1',
      name: 'G',
      description: '',
      privacy: 'closed',
      topic: '',
      communityId: null,
      inviteCode: 'g-1234',
      avatarUrl: null,
      coverUrl: null,
      createdAt: '',
      members: [{ userId: OTHER, role: 'admin' }],
      requests: [],
    };
    const addGroupRequest = vi.fn(async () => undefined);
    const { social, notify, publishToUser } = service({
      groups: async () => [group],
      addGroupRequest,
    });
    expect(await social.joinGroup(account, 'g1')).toEqual({
      role: 'requested',
    });
    expect(addGroupRequest).toHaveBeenCalledWith('g1');
    expect(notify).toHaveBeenCalledWith(OTHER, 'group_request', {
      groupId: 'g1',
    });
    expect(publishToUser).toHaveBeenCalledWith(
      OTHER,
      expect.objectContaining({ type: 'social.notification.updated' }),
    );
  });

  it('publica atualização da conversa para os participantes após salvar', async () => {
    const row: ConversationRow = {
      id: 'c1',
      kind: 'direct',
      groupId: null,
      userA: ME,
      userB: OTHER,
      lastReadAt: '2026-10-21T12:00:00.000Z',
      readBy: [],
      muted: false,
      clearedAt: null,
      messages: [],
    };
    const insertMessage = vi.fn(async () => 'm1');
    const { social, publishToUser } = service({
      conversations: async () => [row],
      profiles: async () => [
        profile({ myFollow: 'ACCEPTED', followsMe: true }),
      ],
      groups: async () => [],
      insertMessage,
    });

    await social.sendMessage(account, 'c1', 'Olá');

    expect(insertMessage).toHaveBeenCalledWith('c1', 'Olá', {
      flags: [],
      level: 'NONE',
    });
    expect(publishToUser).toHaveBeenCalledWith(
      ME,
      expect.objectContaining({ type: 'social.conversation.updated' }),
    );
    expect(publishToUser).toHaveBeenCalledWith(
      OTHER,
      expect.objectContaining({ type: 'social.conversation.updated' }),
    );
  });

  it('streaming: a mensagem nova vai no evento, e ler avisa os outros ("visto")', async () => {
    const base: ConversationRow = {
      id: 'c1',
      kind: 'direct',
      groupId: null,
      userA: ME,
      userB: OTHER,
      lastReadAt: '2026-10-21T12:00:00.000Z',
      readBy: [{ userId: OTHER, lastReadAt: '2026-10-21T11:00:00.000Z' }],
      muted: false,
      clearedAt: null,
      messages: [],
    };
    let saved = false;
    const { social, publishToUser } = service({
      conversations: async () => [
        saved
          ? {
              ...base,
              messages: [
                {
                  id: 'm1',
                  senderId: ME,
                  body: 'Olá',
                  createdAt: '2026-10-21T12:01:00.000Z',
                  safetyFlags: [],
                  safetyLevel: 'NONE' as const,
                },
              ],
            }
          : base,
      ],
      profiles: async () => [
        profile({ myFollow: 'ACCEPTED', followsMe: true }),
      ],
      groups: async () => [],
      insertMessage: vi.fn(async () => {
        saved = true;
        return 'm1';
      }),
      setConversationState: vi.fn(async () => undefined),
    });

    const bundle = await social.sendMessage(account, 'c1', 'Olá');
    expect(bundle.conversations[0]?.readBy).toEqual(base.readBy);
    expect(publishToUser).toHaveBeenCalledWith(OTHER, {
      type: 'social.message.created',
      occurredAt: expect.any(String),
      data: {
        conversationId: 'c1',
        message: expect.objectContaining({ id: 'm1', from: ME, body: 'Olá' }),
      },
    });

    publishToUser.mockClear();
    await social.markConversation(account, 'c1', { read: true });
    expect(publishToUser).toHaveBeenCalledWith(
      OTHER,
      expect.objectContaining({
        type: 'social.conversation.read',
        data: {
          conversationId: 'c1',
          userId: ME,
          lastReadAt: expect.any(String),
        },
      }),
    );
    // Silenciar não é leitura: não avisa ninguém.
    publishToUser.mockClear();
    await social.markConversation(account, 'c1', { muted: true });
    expect(publishToUser).not.toHaveBeenCalledWith(
      OTHER,
      expect.objectContaining({ type: 'social.conversation.read' }),
    );
  });

  it('aluno cria comunidade: desempata o endereço e respeita o limite (BR-SOCIAL-015)', async () => {
    const insertCommunity = vi.fn(async () => 'cm1');
    const community = {
      id: 'cm1',
      slug: 'banco-do-brasil-2',
      name: 'Banco do Brasil',
      description: 'Estudo para o concurso do BB.',
      icon: 'bi-bank',
      goals: ['concurso'],
      rules: [],
      membersCount: 1,
      isMember: true,
      moderators: [ME],
    };
    const { social } = service({
      createdCommunityCount: async () => 0,
      communitySlugTaken: async (slug: string) => slug === 'banco-do-brasil',
      insertCommunity,
      communities: async () => [community],
      profiles: async () => [],
    });
    const result = await social.createCommunity(account, {
      name: 'Banco do Brasil',
      description: 'Estudo para o concurso do BB.',
      icon: 'bi-bank',
      goals: ['concurso'],
    });
    expect(insertCommunity).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'banco-do-brasil-2',
        name: 'Banco do Brasil',
      }),
    );
    expect(result.community).toEqual(community);

    const limited = service({ createdCommunityCount: async () => 3 });
    await expect(
      limited.social.createCommunity(account, {
        name: 'Outra comunidade',
        description: 'Mais uma comunidade de estudo.',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('denunciar grupo ou comunidade grava feedback com o nome do servidor (BR-SOCIAL-016)', async () => {
    const create = vi.fn(async (..._args: unknown[]) => ({
      id: 'f1',
      createdAt: 'x',
    }));
    const { social: base } = service({
      groups: async () => [{ id: 'g1', name: 'Revisão BB' }] as never,
      communities: async () => [{ id: 'cm1', name: 'ENEM' }] as never,
    });
    const repository = (base as unknown as { repository: SocialRepository })
      .repository;
    const social = new SocialService(repository, null, null, null, true, {
      create,
    });
    await social.reportSpace(account, 'group', 'g1', {
      reason: 'SPAM',
      comment: 'vendem curso',
    });
    await social.reportSpace(account, 'community', 'cm1', { reason: 'ABUSE' });
    expect(create).toHaveBeenNthCalledWith(
      1,
      ME,
      'STUDENT',
      expect.objectContaining({
        category: 'outro',
        page: '/grupos/g1',
        message: expect.stringContaining('Grupo: Revisão BB'),
      }),
      null,
    );
    expect(create.mock.calls[1]![2]).toMatchObject({ page: '/c/cm1' });
    await expect(
      social.reportSpace(account, 'group', 'g1', { reason: 'X' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      social.reportSpace(account, 'community', 'nope', { reason: 'SPAM' }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('remover, sair ou entrar no grupo avisa membros e a pessoa afetada na hora (BR-SOCIAL-017)', async () => {
    const group = {
      id: 'g1',
      name: 'Grupo',
      privacy: 'open',
      members: [
        { userId: ME, role: 'admin' },
        { userId: OTHER, role: 'member' },
      ],
      requests: [],
    };
    const { social, publishToUser } = service({
      groups: async () => [group] as never,
      removeGroupMember: vi.fn(async () => undefined),
    });
    await social.removeGroupMember(account, 'g1', OTHER);
    for (const who of [ME, OTHER]) {
      expect(publishToUser).toHaveBeenCalledWith(who, {
        type: 'social.group.updated',
        occurredAt: expect.any(String),
        data: { groupId: 'g1' },
      });
    }
  });

  describe('segurança das mensagens', () => {
    const directRow = (): ConversationRow => ({
      id: 'c1',
      kind: 'direct',
      groupId: null,
      userA: ME,
      userB: OTHER,
      lastReadAt: '2026-10-21T12:00:00.000Z',
      readBy: [],
      muted: false,
      clearedAt: null,
      messages: [],
    });
    const friends = () => [profile({ myFollow: 'ACCEPTED', followsMe: true })];

    it('bloqueia conteúdo sexual, não guarda a mensagem e registra a ocorrência', async () => {
      const insertMessage = vi.fn(async () => 'm1');
      const recordSafetyEvent = vi.fn(async () => undefined);
      const { social, publishToUser } = service({
        conversations: async () => [directRow()],
        profiles: async () => friends(),
        groups: async () => [],
        insertMessage,
        recordSafetyEvent,
      });

      await expect(
        social.sendMessage(account, 'c1', 'manda nudes'),
      ).rejects.toMatchObject({ response: { code: 'MESSAGE_BLOCKED' } });
      expect(insertMessage).not.toHaveBeenCalled();
      expect(recordSafetyEvent).toHaveBeenCalledWith({
        kind: 'SEXUAL_BLOCKED',
        conversationId: 'c1',
      });
      expect(publishToUser).not.toHaveBeenCalled();
    });

    it('entrega troca de contatos com aviso, marca a mensagem e registra a ocorrência', async () => {
      const insertMessage = vi.fn(async () => 'm1');
      const recordSafetyEvent = vi.fn(async () => undefined);
      const { social } = service({
        conversations: async () => [directRow()],
        profiles: async () => friends(),
        groups: async () => [],
        insertMessage,
        recordSafetyEvent,
      });

      const result = await social.sendMessage(
        account,
        'c1',
        'me chama no zap 91 98888-7777',
      );

      expect(insertMessage).toHaveBeenCalledWith(
        'c1',
        'me chama no zap 91 98888-7777',
        { flags: ['CONTACT_EXCHANGE'], level: 'NONE' },
      );
      expect(recordSafetyEvent).toHaveBeenCalledWith({
        kind: 'CONTACT_EXCHANGE',
        conversationId: 'c1',
        messageId: 'm1',
      });
      expect(result.safetyNotice?.flags).toEqual(['CONTACT_EXCHANGE']);
    });

    it('conta em grau alto não envia mensagem direta', async () => {
      const insertMessage = vi.fn();
      const recent = new Date().toISOString();
      const { social } = service({
        conversations: async () => [directRow()],
        profiles: async () => friends(),
        groups: async () => [],
        insertMessage,
        safetyEvents: async () => [
          { kind: 'SEXUAL_BLOCKED', createdAt: recent },
          { kind: 'SEXUAL_BLOCKED', createdAt: recent },
          { kind: 'REPORTED_BY_OTHER', createdAt: recent },
          { kind: 'CONTACT_EXCHANGE', createdAt: recent },
        ],
      });
      await expect(
        social.sendMessage(account, 'c1', 'Oi, tudo bem?'),
      ).rejects.toMatchObject({ response: { code: 'MESSAGING_RESTRICTED' } });
      expect(insertMessage).not.toHaveBeenCalled();
    });

    it('denúncia registra a ocorrência contra o autor uma única vez', async () => {
      const row = directRow();
      row.messages = [
        {
          id: 'm9',
          senderId: OTHER,
          body: 'me chama no zap',
          createdAt: '2026-10-24T10:00:00.000Z',
          safetyFlags: ['CONTACT_EXCHANGE'],
          safetyLevel: 'NONE',
        },
      ];
      const recordSafetyEvent = vi.fn(async () => undefined);
      const reportMessage = vi
        .fn()
        .mockResolvedValueOnce({ authorId: OTHER, created: true })
        .mockResolvedValueOnce({ authorId: OTHER, created: false });
      const { social } = service({
        conversations: async () => [row],
        reportMessage,
        recordSafetyEvent,
      });

      await social.reportMessage(account, 'c1', 'm9', 'quer meu contato');
      await social.reportMessage(account, 'c1', 'm9', 'quer meu contato');

      expect(reportMessage).toHaveBeenCalledWith('m9', 'quer meu contato');
      expect(recordSafetyEvent).toHaveBeenCalledTimes(1);
      expect(recordSafetyEvent).toHaveBeenCalledWith({
        kind: 'REPORTED_BY_OTHER',
        userId: OTHER,
        conversationId: 'c1',
        messageId: 'm9',
      });
    });

    it('não permite denunciar a própria mensagem nem mensagem inexistente', async () => {
      const row = directRow();
      row.messages = [
        {
          id: 'm1',
          senderId: ME,
          body: 'oi',
          createdAt: '2026-10-24T10:00:00.000Z',
          safetyFlags: [],
          safetyLevel: 'NONE',
        },
      ];
      const { social } = service({
        conversations: async () => [row],
        reportMessage: async () => null,
      });
      await expect(
        social.reportMessage(account, 'c1', 'm1', ''),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        social.reportMessage(account, 'c1', 'nao-existe', ''),
      ).rejects.toThrow('Mensagem não encontrada.');
    });
  });

  it('rejeita post inválido antes de tocar no banco', async () => {
    const insertPost = vi.fn();
    const { social } = service({ insertPost });
    // Valida antes de abrir a transação (erro síncrono; o Nest trata igual).
    expect(() =>
      social.createPost(account, { kind: 'duvida', body: '   ' }),
    ).toThrow(BadRequestException);
    expect(insertPost).not.toHaveBeenCalled();
  });
});
