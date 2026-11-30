import { normalizeUrl, validateProfile } from './public-profile.js';

describe('validateProfile', () => {
  it('normaliza espaços, bio e links', () => {
    const result = validateProfile({
      headline: '  Estudante   de  medicina ',
      bio: 'Linha 1\r\n\n\n\nLinha 2  ',
      links: [
        { label: ' GitHub ', url: 'github.com/ana' },
        { label: '', url: '' },
      ],
      visibility: 'followers',
      cover: 'night',
    });
    expect(result).toEqual({
      ok: true,
      profile: {
        headline: 'Estudante de medicina',
        bio: 'Linha 1\n\nLinha 2',
        links: [{ label: 'GitHub', url: 'https://github.com/ana' }],
        visibility: 'followers',
        cover: 'night',
      },
    });
  });

  it('usa os padrões quando campos faltam', () => {
    const result = validateProfile({});
    expect(result.ok && result.profile).toEqual({
      headline: '',
      bio: '',
      links: [],
      visibility: 'public',
      cover: 'theme',
    });
  });

  it('recusa links que não sejam http(s)', () => {
    const result = validateProfile({
      links: [{ label: 'Clique', url: 'javascript:alert(1)' }],
    });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.links).toContain('Clique');
  });

  it('aponta cada campo fora do limite', () => {
    const result = validateProfile({
      headline: 'x'.repeat(81),
      bio: 'x'.repeat(301),
      links: Array.from({ length: 5 }, (_, i) => ({
        label: `L${i}`,
        url: 'a.com',
      })),
      visibility: 'todos',
      cover: 'arco-iris',
    });
    expect(!result.ok && Object.keys(result.errors).sort()).toEqual([
      'bio',
      'cover',
      'headline',
      'links',
      'visibility',
    ]);
  });
});

describe('normalizeUrl', () => {
  it.each([
    ['https://ana.dev', 'https://ana.dev/'],
    ['http://ana.dev/x', 'http://ana.dev/x'],
    ['linkedin.com/in/ana', 'https://linkedin.com/in/ana'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each(['data:text/html,oi', 'ftp://ana.dev', 'localhost', '', 'https://'])(
    'recusa %s',
    (input) => {
      expect(normalizeUrl(input)).toBeNull();
    },
  );
});
