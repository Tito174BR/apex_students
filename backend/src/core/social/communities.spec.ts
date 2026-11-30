import { describe, expect, it } from 'vitest';
import {
  communityCreateLimit,
  communitySlug,
  validateCommunity,
} from './communities.js';

const valid = {
  name: '  Banco   do Brasil ',
  description: 'Estudo em grupo para o concurso do BB.',
  icon: 'bi-bank',
  goals: ['concurso'],
  rules: ['Cite a fonte.', ' '],
};

describe('criação de comunidade (BR-SOCIAL-015)', () => {
  it('normaliza e aceita', () => {
    expect(validateCommunity(valid, { createdCount: 0, limit: 1 })).toEqual({
      name: 'Banco do Brasil',
      description: 'Estudo em grupo para o concurso do BB.',
      icon: 'bi-bank',
      goals: ['concurso'],
      rules: ['Cite a fonte.'],
    });
  });

  it('limite por plano: 1 gratuito, 2 Pro, 5 Apex; ADMIN sem teto', () => {
    expect(communityCreateLimit('free', 'STUDENT')).toBe(1);
    expect(communityCreateLimit('pro', 'STUDENT')).toBe(2);
    expect(communityCreateLimit('apex', 'STUDENT')).toBe(5);
    expect(communityCreateLimit('free', 'ADMIN')).toBeNull();
    expect(() =>
      validateCommunity(valid, { createdCount: 1, limit: 1 }),
    ).toThrow('até 1 comunidade');
    expect(() =>
      validateCommunity(valid, { createdCount: 2, limit: 2 }),
    ).toThrow('até 2 comunidades');
    expect(
      validateCommunity(valid, { createdCount: 99, limit: null }).name,
    ).toBe('Banco do Brasil');
  });

  it('recusa nome curto, ícone fora da lista, objetivo inválido e regras demais', () => {
    const ctx = { createdCount: 0, limit: 1 };
    expect(() => validateCommunity({ ...valid, name: 'BB' }, ctx)).toThrow(
      'nome',
    );
    expect(() => validateCommunity({ ...valid, icon: 'bi-x' }, ctx)).toThrow(
      'Ícone',
    );
    expect(() =>
      validateCommunity({ ...valid, goals: ['hackear'] }, ctx),
    ).toThrow('objetivos');
    expect(() =>
      validateCommunity({ ...valid, rules: Array(6).fill('ok') }, ctx),
    ).toThrow('regras');
  });

  it('recusa contato externo ou conteúdo sexual no texto público', () => {
    expect(() =>
      validateCommunity(
        { ...valid, description: 'Chama no zap 91 98888-7777 pra entrar' },
        { createdCount: 0, limit: 1 },
      ),
    ).toThrow('não é permitido');
  });

  it('gera slug sem acento e desempata', () => {
    expect(communitySlug('Língua Portuguesa — ENEM')).toBe(
      'lingua-portuguesa-enem',
    );
    expect(communitySlug('Língua Portuguesa', 1)).toBe('lingua-portuguesa-2');
    expect(communitySlug('!!!')).toBe('comunidade');
  });
});
