import {
  COMMUNITY_MEMBER_LIMIT,
  GROUP_MEMBER_LIMIT,
  canLeaveGroup,
  communityHasRoom,
  groupHasRoom,
  inviteCodeFor,
  joinDecision,
  validateGroup,
} from './groups.js';

describe('grupos', () => {
  it('valida nome, descrição, privacidade e comunidade', () => {
    expect(
      validateGroup(
        { name: '  Revisão   de Bio ', privacy: 'closed', communityId: 'c1' },
        { isCommunityMember: true },
      ),
    ).toEqual({
      name: 'Revisão de Bio',
      description: '',
      privacy: 'closed',
      topic: '',
      communityId: 'c1',
    });
    expect(() =>
      validateGroup(
        { name: 'a', privacy: 'open' },
        { isCommunityMember: false },
      ),
    ).toThrow();
    expect(() =>
      validateGroup(
        { name: 'Grupo', privacy: 'x' },
        { isCommunityMember: false },
      ),
    ).toThrow();
    expect(() =>
      validateGroup(
        { name: 'Grupo', privacy: 'open', communityId: 'c1' },
        { isCommunityMember: false },
      ),
    ).toThrow(/Participe/);
  });

  it('aberto entra direto; fechado vira pedido', () => {
    expect(joinDecision('open')).toBe('member');
    expect(joinDecision('closed')).toBe('request');
  });

  it('único admin não sai', () => {
    expect(canLeaveGroup('admin', 1)).toBe(false);
    expect(canLeaveGroup('admin', 2)).toBe(true);
    expect(canLeaveGroup('member', 1)).toBe(true);
    expect(canLeaveGroup(null, 1)).toBe(false);
  });

  it('código de convite legível', () => {
    expect(inviteCodeFor('Revisão de Bio!', 'x2c4')).toBe(
      'revisao-de-bio-x2c4',
    );
    expect(inviteCodeFor('!!!', 'ab12')).toBe('grupo-ab12');
  });
});

describe('limites de pessoas', () => {
  it('grupo comporta 40 pessoas e comunidade 500', () => {
    expect(GROUP_MEMBER_LIMIT).toBe(40);
    expect(COMMUNITY_MEMBER_LIMIT).toBe(500);
    expect(groupHasRoom(39)).toBe(true);
    expect(groupHasRoom(40)).toBe(false);
    expect(communityHasRoom(499)).toBe(true);
    expect(communityHasRoom(500)).toBe(false);
  });
});
