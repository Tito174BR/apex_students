import {
  canSeeProfile,
  followDecision,
  isFriend,
  presenceFrom,
  rankSuggestions,
} from './relationships.js';

describe('seguir e ver perfil', () => {
  it('público segue direto; fechado vira pedido; não segue a si mesmo', () => {
    expect(followDecision('a', 'b', 'public')).toBe('ACCEPTED');
    expect(followDecision('a', 'b', 'followers')).toBe('PENDING');
    expect(followDecision('a', 'b', 'private')).toBe('PENDING');
    expect(() => followDecision('a', 'a', 'public')).toThrow();
  });

  it('perfil fechado só pra quem segue; privado só pro dono', () => {
    const base = { viewerId: 'v', ownerId: 'o', viewerFollowsOwner: false };
    expect(canSeeProfile({ ...base, visibility: 'public' })).toBe(true);
    expect(canSeeProfile({ ...base, visibility: 'followers' })).toBe(false);
    expect(
      canSeeProfile({
        ...base,
        visibility: 'followers',
        viewerFollowsOwner: true,
      }),
    ).toBe(true);
    expect(
      canSeeProfile({
        ...base,
        visibility: 'private',
        viewerFollowsOwner: true,
      }),
    ).toBe(false);
    expect(
      canSeeProfile({ ...base, viewerId: 'o', visibility: 'private' }),
    ).toBe(true);
  });

  it('amigos se seguem mutuamente', () => {
    expect(isFriend(true, true)).toBe(true);
    expect(isFriend(true, false)).toBe(false);
  });
});

describe('sugestões', () => {
  it('sem você nem excluídos; mesmo objetivo primeiro', () => {
    const people = [
      { id: 'me', name: 'Eu', goals: ['enem'] },
      { id: 'a', name: 'Ana', goals: ['enem'] },
      { id: 'b', name: 'Bruno', goals: ['tecnico'] },
      { id: 'c', name: 'Carla', goals: ['enem', 'tecnico'] },
    ];
    const list = rankSuggestions(people, {
      viewerId: 'me',
      myGoals: ['tecnico'],
      excluded: new Set(['c']),
    });
    expect(list.map((s) => s.person.id)).toEqual(['b', 'a']);
  });
});

describe('presença', () => {
  const now = new Date('2026-10-15T12:00:00Z');
  it('online até 5 min, ausente até 30, depois offline', () => {
    expect(presenceFrom('2026-10-15T11:57:00Z', now)).toEqual({
      status: 'online',
      minutesAgo: 3,
    });
    expect(presenceFrom('2026-10-15T11:40:00Z', now).status).toBe('away');
    expect(presenceFrom('2026-10-15T10:00:00Z', now)).toEqual({
      status: 'offline',
      minutesAgo: 120,
    });
    expect(presenceFrom(null, now)).toEqual({
      status: 'offline',
      minutesAgo: null,
    });
  });
});
