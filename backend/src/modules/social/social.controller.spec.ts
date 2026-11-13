import { SocialController } from './social.controller.js';

describe('SocialController', () => {
  it('lists the public social feed', async () => {
    const social = {
      available: true,
      listFeed: vi.fn().mockResolvedValue([{ id: 'post-1' }]),
    };
    const controller = new SocialController(social as never, {} as never);

    await expect(controller.feed()).resolves.toEqual([{ id: 'post-1' }]);
    expect(social.listFeed).toHaveBeenCalledOnce();
  });

  it('creates a post for the authenticated student', async () => {
    const social = {
      available: true,
      findMine: vi.fn().mockResolvedValue({ username: 'ana_1' }),
      createPost: vi.fn().mockResolvedValue({ id: 'post-1' }),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const controller = new SocialController(social as never, auth as never);

    await expect(
      controller.createPost({ body: 'Minha primeira sessão.' }, {
        headers: { cookie: 'apex_session=session-token' },
      } as never),
    ).resolves.toEqual({ id: 'post-1' });
    expect(social.findMine).toHaveBeenCalledWith('student-1');
    expect(social.createPost).toHaveBeenCalledWith(
      'student-1',
      'Minha primeira sessão.',
      undefined,
    );
  });

  it('validates and saves an authenticated social profile', async () => {
    const social = {
      available: true,
      save: vi.fn().mockResolvedValue({ username: 'ana_1' }),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const controller = new SocialController(social as never, auth as never);

    await expect(
      controller.save(
        {
          username: 'Ana_1',
          bio: 'Estudando todos os dias',
          visibility: 'PUBLIC',
        },
        { headers: { cookie: 'apex_session=session-token' } } as never,
      ),
    ).resolves.toEqual({ username: 'ana_1' });
    expect(social.save).toHaveBeenCalledWith('student-1', {
      username: 'ana_1',
      bio: 'Estudando todos os dias',
      visibility: 'PUBLIC',
    });
  });

  it('rejects invalid usernames before touching the repository', async () => {
    const social = { available: true, save: vi.fn() };
    const auth = { available: true };
    const controller = new SocialController(social as never, auth as never);

    await expect(
      controller.save(
        { username: 'Nome Inválido', visibility: 'PUBLIC' },
        {} as never,
      ),
    ).rejects.toThrow('username');
    expect(social.save).not.toHaveBeenCalled();
  });

  it('rejects posts when the student has no social profile', async () => {
    const social = {
      available: true,
      findMine: vi.fn().mockResolvedValue(null),
      createPost: vi.fn(),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const controller = new SocialController(social as never, auth as never);

    await expect(
      controller.createPost({ body: 'Sem perfil' }, {
        headers: { cookie: 'apex_session=session-token' },
      } as never),
    ).rejects.toThrow('social profile is required');
    expect(social.createPost).not.toHaveBeenCalled();
  });

  it('deletes only a valid post owned by the authenticated student', async () => {
    const social = {
      available: true,
      deletePost: vi.fn().mockResolvedValue(true),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const controller = new SocialController(social as never, auth as never);
    const postId = '11111111-1111-4111-8111-111111111111';

    await expect(
      controller.deletePost(postId, {
        headers: { cookie: 'apex_session=session-token' },
      } as never),
    ).resolves.toEqual({ deleted: true });
    expect(social.deletePost).toHaveBeenCalledWith('student-1', postId);
  });

  it('records a report with a bounded reason', async () => {
    const social = {
      available: true,
      reportPost: vi.fn().mockResolvedValue(undefined),
    };
    const auth = {
      available: true,
      findByToken: vi.fn().mockResolvedValue({ user: { id: 'student-1' } }),
    };
    const controller = new SocialController(social as never, auth as never);
    const postId = '22222222-2222-4222-8222-222222222222';

    await expect(
      controller.reportPost(postId, { reason: 'Conteúdo inadequado' }, {
        headers: { cookie: 'apex_session=session-token' },
      } as never),
    ).resolves.toEqual({ reported: true });
    expect(social.reportPost).toHaveBeenCalledWith(
      'student-1',
      postId,
      'Conteúdo inadequado',
    );
  });
});
