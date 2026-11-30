import { describe, expect, it } from 'vitest';
import {
  analyzeMessage,
  canSendDirectMessages,
  suspicionLevel,
  suspicionScore,
  type SafetyEvent,
} from './message-safety.js';

const flagsOf = (text: string) => analyzeMessage(text).flags;

describe('analyzeMessage: troca de contatos', () => {
  it.each([
    'me chama no zap 91 98888-7777',
    'meu numero é (91) 9 8888 7777',
    'liga +55 91 988887777',
    'meu insta é @maria.estuda',
    'segue no instagram: maria_estudos',
    'manda um oi no whatsapp 9188887777',
    'fala comigo no telegram',
    'https://wa.me/5591988887777',
    'me add no discord',
    'manda no meu email maria.silva@gmail.com',
    'meu e-mail: maria arroba gmail ponto com',
    'passa seu zap',
  ])('sinaliza "%s"', (text) => {
    expect(flagsOf(text)).toContain('CONTACT_EXCHANGE');
    expect(analyzeMessage(text).verdict).toBe('warn');
  });

  it.each([
    'Vamos estudar regra de três amanhã?',
    'A questão 12 caiu no ENEM de 2023 e 2024',
    'Você viu o gabarito 45 da prova?',
    'O zap do grupo está lento hoje? ',
    'Estudei 3 horas e 20 minutos hoje',
    'A resposta é 1234',
  ])('não sinaliza "%s"', (text) => {
    expect(flagsOf(text)).toEqual([]);
    expect(analyzeMessage(text).verdict).toBe('allow');
  });
});

describe('analyzeMessage: conteúdo sexual', () => {
  it.each([
    'manda nudes',
    'quer ver um porno?',
    'p o r n o',
    'p0rn0 aqui',
    'tenho um pack de nudes',
    'vamos fazer sexting',
    'assina meu onlyfans',
  ])('bloqueia "%s"', (text) => {
    expect(flagsOf(text)).toContain('SEXUAL_CONTENT');
    expect(analyzeMessage(text).verdict).toBe('block');
  });

  it.each([
    'Qual a diferença entre sexo e gênero na biologia?',
    'Joguei pelada ontem depois do estudo',
    'O bolo ficou gostoso',
    'Vou comprar um pack de questões do ENEM',
    'Educação sexual cai no ENEM?',
  ])('não bloqueia o uso comum em "%s"', (text) => {
    expect(flagsOf(text)).toEqual([]);
  });

  it('conteúdo sexual com contato vira bloqueio e carrega as duas marcas', () => {
    const analysis = analyzeMessage('manda nudes no zap 91 98888-7777');
    expect(analysis.flags).toEqual(['SEXUAL_CONTENT', 'CONTACT_EXCHANGE']);
    expect(analysis.verdict).toBe('block');
  });
});

describe('grau de suspeita', () => {
  const now = new Date('2026-10-24T12:00:00Z');
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 86_400_000).toISOString();
  const event = (kind: SafetyEvent['kind'], days = 1): SafetyEvent => ({
    kind,
    createdAt: daysAgo(days),
  });

  it('sem ocorrências o grau é nenhum', () => {
    expect(suspicionLevel([], now)).toBe('NONE');
  });

  it('soma pesos: contato 1, bloqueio sexual 3, denúncia 3', () => {
    expect(
      suspicionScore([event('CONTACT_EXCHANGE'), event('SEXUAL_BLOCKED')], now),
    ).toBe(4);
    expect(
      suspicionLevel(
        [event('CONTACT_EXCHANGE'), event('CONTACT_EXCHANGE')],
        now,
      ),
    ).toBe('NONE');
    expect(suspicionLevel([event('SEXUAL_BLOCKED')], now)).toBe('LOW');
    expect(
      suspicionLevel(
        [event('SEXUAL_BLOCKED'), event('REPORTED_BY_OTHER')],
        now,
      ),
    ).toBe('MEDIUM');
    expect(
      suspicionLevel(
        [
          event('SEXUAL_BLOCKED'),
          event('SEXUAL_BLOCKED'),
          event('REPORTED_BY_OTHER'),
          event('CONTACT_EXCHANGE'),
        ],
        now,
      ),
    ).toBe('HIGH');
  });

  it('tentativa de imagem barrada com certeza alta pesa 3, como a denúncia', () => {
    expect(suspicionScore([event('IMAGE_STRIKE')], now)).toBe(3);
    expect(
      suspicionLevel(
        [
          event('IMAGE_STRIKE'),
          event('IMAGE_STRIKE'),
          event('IMAGE_STRIKE'),
          event('IMAGE_STRIKE'),
        ],
        now,
      ),
    ).toBe('HIGH');
  });

  it('ocorrências com mais de 30 dias não contam, então o grau desce sozinho', () => {
    const old = [event('SEXUAL_BLOCKED', 31), event('REPORTED_BY_OTHER', 45)];
    expect(suspicionLevel(old, now)).toBe('NONE');
  });

  it('grau alto bloqueia mensagens diretas; os demais não', () => {
    expect(canSendDirectMessages('HIGH')).toBe(false);
    for (const level of ['NONE', 'LOW', 'MEDIUM'] as const) {
      expect(canSendDirectMessages(level)).toBe(true);
    }
  });
});
