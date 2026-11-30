import {
  canAcceptAnswer,
  canMarkUseful,
  canViewPost,
  extractHashtags,
  POST_MAX,
  tagKey,
  validateComment,
  validatePost,
} from './content.js';

describe('hashtags', () => {
  it('normaliza acento e caixa e ignora #1, âncoras e palavras coladas', () => {
    expect(tagKey('#Frações')).toBe('fracoes');
    expect(extractHashtags('#Frações e #fracoes #ENEM2026')).toEqual([
      'fracoes',
      'enem2026',
    ]);
    expect(extractHashtags('questão #1 em site.com/#topo, a#b e #x')).toEqual(
      [],
    );
  });

  it('limita a 10 tags', () => {
    const text = Array.from({ length: 12 }, (_, i) => `#tag${i}`).join(' ');
    expect(extractHashtags(text)).toHaveLength(10);
  });
});

describe('validatePost', () => {
  it('normaliza e extrai hashtags', () => {
    expect(
      validatePost({ kind: 'duvida', body: '  Por que o #MMC funciona?  ' }),
    ).toEqual({
      kind: 'duvida',
      body: 'Por que o #MMC funciona?',
      topic: null,
      visibility: 'public',
      place: null,
      tags: ['mmc'],
    });
  });

  it('rejeita tipo, texto vazio, texto longo e lugar inválido', () => {
    expect(() => validatePost({ kind: 'x', body: 'oi' })).toThrow();
    expect(() => validatePost({ kind: 'duvida', body: '   ' })).toThrow();
    expect(() =>
      validatePost({ kind: 'duvida', body: 'x'.repeat(POST_MAX + 1) }),
    ).toThrow();
    expect(() =>
      validatePost({
        kind: 'duvida',
        body: 'oi',
        place: { type: 'x', id: '1' },
      }),
    ).toThrow();
  });

  it('post de grupo ignora a visibilidade (é sempre só dos membros)', () => {
    const post = validatePost({
      kind: 'discussao',
      body: 'oi',
      visibility: 'followers',
      place: { type: 'group', id: 'g1' },
    });
    expect(post.visibility).toBe('public');
  });

  it('comentário tem limite e não pode ser vazio', () => {
    expect(validateComment('  ok ')).toBe('ok');
    expect(() => validateComment('')).toThrow();
  });
});

describe('acesso e ações', () => {
  const base = {
    viewerId: 'v',
    authorId: 'a',
    visibility: 'public' as const,
    place: null,
    followsAuthor: false,
    isGroupMember: false,
    authorVisibility: 'public' as const,
  };

  it('quem vê o quê', () => {
    expect(canViewPost(base)).toBe(true);
    expect(canViewPost({ ...base, visibility: 'followers' })).toBe(false);
    expect(
      canViewPost({ ...base, visibility: 'followers', followsAuthor: true }),
    ).toBe(true);
    expect(
      canViewPost({ ...base, viewerId: 'a', visibility: 'followers' }),
    ).toBe(true);
    expect(canViewPost({ ...base, place: { type: 'group', id: 'g' } })).toBe(
      false,
    );
    expect(
      canViewPost({
        ...base,
        place: { type: 'group', id: 'g' },
        isGroupMember: true,
      }),
    ).toBe(true);
  });

  it('post "público" de perfil fechado segue a visibilidade do perfil (BR-SOCIAL-002)', () => {
    expect(canViewPost({ ...base, authorVisibility: 'private' })).toBe(false);
    expect(canViewPost({ ...base, authorVisibility: 'followers' })).toBe(false);
    expect(
      canViewPost({
        ...base,
        authorVisibility: 'followers',
        followsAuthor: true,
      }),
    ).toBe(true);
    expect(
      canViewPost({ ...base, viewerId: 'a', authorVisibility: 'private' }),
    ).toBe(true);
    // em grupo vale só ser membro
    expect(
      canViewPost({
        ...base,
        authorVisibility: 'private',
        place: { type: 'group', id: 'g' },
        isGroupMember: true,
      }),
    ).toBe(true);
  });

  it('resposta aceita só pelo autor da dúvida, em comentário de outra pessoa', () => {
    const ctx = {
      viewerId: 'a',
      postAuthorId: 'a',
      postKind: 'duvida' as const,
      commentAuthorId: 'b',
    };
    expect(canAcceptAnswer(ctx)).toBe(true);
    expect(canAcceptAnswer({ ...ctx, viewerId: 'b' })).toBe(false);
    expect(canAcceptAnswer({ ...ctx, postKind: 'material' })).toBe(false);
    expect(canAcceptAnswer({ ...ctx, commentAuthorId: 'a' })).toBe(false);
  });

  it('útil não vale no que é seu', () => {
    expect(canMarkUseful('a', 'a')).toBe(false);
    expect(canMarkUseful('a', 'b')).toBe(true);
  });
});
