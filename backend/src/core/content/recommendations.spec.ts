import { describe, expect, it } from 'vitest';
import {
  classifyLink,
  discoveryQueries,
  extractLinks,
  recommendationTitle,
} from './recommendations.js';

describe('classifyLink (BR-RECO-001)', () => {
  it('classifica pelo domínio e tira âncora e rastreio', () => {
    expect(
      classifyLink('https://www.youtube.com/watch?v=abc&utm_source=x#t=10'),
    ).toEqual({ url: 'https://www.youtube.com/watch?v=abc', kind: 'VIDEO' });
    expect(classifyLink('https://youtu.be/abc?si=123')?.kind).toBe('VIDEO');
    expect(classifyLink('https://www.instagram.com/perfil/?igshid=z')).toEqual({
      url: 'https://www.instagram.com/perfil/',
      kind: 'INSTAGRAM',
    });
    expect(
      classifyLink('http://dominiopublico.gov.br/livro')?.kind,
    ).toBeUndefined();
    expect(classifyLink('https://www.dominiopublico.gov.br/x')?.kind).toBe(
      'BOOK',
    );
    expect(classifyLink('https://site.com.br/apostila.PDF')?.kind).toBe('BOOK');
    expect(classifyLink('https://site.com.br/artigo')?.kind).toBe('PAGE');
  });

  it('recusa o que não é HTTPS público', () => {
    for (const bad of [
      'http://site.com/x',
      'https://localhost/x',
      'https://10.0.0.1/x',
      'https://[::1]/x',
      'https://user:pass@site.com/x',
      'https://site.com:8443/x',
      'https://intranet/x',
      'https://api.internal/x',
      'javascript:alert(1)',
      'não é link',
    ])
      expect(classifyLink(bad)).toBeNull();
  });
});

describe('extractLinks', () => {
  it('pega até 3 links HTTPS válidos, sem repetir nem pontuação final', () => {
    expect(
      extractLinks(
        'Vejam https://youtu.be/a. e https://youtu.be/a, http://x.com/y https://site.com/b) https://site.com/c https://site.com/d',
      ),
    ).toEqual([
      { url: 'https://youtu.be/a', kind: 'VIDEO' },
      { url: 'https://site.com/b', kind: 'PAGE' },
      { url: 'https://site.com/c', kind: 'PAGE' },
    ]);
  });
});

describe('discoveryQueries e recommendationTitle', () => {
  it('três buscas com assunto e disciplina', () => {
    const queries = discoveryQueries('Regra de  três', 'Matemática');
    expect(queries).toHaveLength(3);
    expect(queries[0]).toContain('Regra de três Matemática');
  });

  it('título limpo ou o domínio quando vier vazio', () => {
    expect(recommendationTitle('  Aula\n de  física ', 'https://a.com/x')).toBe(
      'Aula de física',
    );
    expect(recommendationTitle('', 'https://www.a.com/x')).toBe('www.a.com');
  });
});
