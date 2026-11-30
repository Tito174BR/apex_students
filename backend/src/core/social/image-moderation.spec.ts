import { describe, expect, it } from 'vitest';
import {
  BAN_AT_STRIKES,
  DEFAULT_THRESHOLDS,
  decodeImageDataUrl,
  imagePenaltyFor,
  judgeImage,
} from './image-moderation.js';

describe('judgeImage', () => {
  it('libera imagem comum', () => {
    expect(judgeImage({ sexual: 0.05, violence: 0.1 })).toEqual({
      action: 'allow',
    });
  });

  it('recusa sem punir quando o modelo tem dúvida', () => {
    expect(judgeImage({ sexual: 0.8, violence: 0.1 })).toEqual({
      action: 'reject',
      reason: 'SEXUAL',
    });
    expect(judgeImage({ sexual: 0.1, violence: 0.8 })).toEqual({
      action: 'reject',
      reason: 'VIOLENCE',
    });
  });

  it('só pune quando a certeza é alta', () => {
    expect(judgeImage({ sexual: 0.99, violence: 0 })).toEqual({
      action: 'strike',
      reason: 'SEXUAL',
    });
    expect(judgeImage({ sexual: 0.2, violence: 0.97 })).toEqual({
      action: 'strike',
      reason: 'VIOLENCE',
    });
  });

  it('os limiares valem exatamente na borda', () => {
    const t = DEFAULT_THRESHOLDS;
    expect(
      judgeImage({ sexual: t.rejectSexual - 0.001, violence: 0 }).action,
    ).toBe('allow');
    expect(judgeImage({ sexual: t.rejectSexual, violence: 0 }).action).toBe(
      'reject',
    );
    expect(judgeImage({ sexual: t.strikeSexual, violence: 0 }).action).toBe(
      'strike',
    );
  });

  it('usa a pior nota entre as duas categorias', () => {
    expect(judgeImage({ sexual: 0.75, violence: 0.96 })).toEqual({
      action: 'strike',
      reason: 'VIOLENCE',
    });
  });

  it('aceita limiares próprios', () => {
    const strict = { ...DEFAULT_THRESHOLDS, rejectSexual: 0.3 };
    expect(judgeImage({ sexual: 0.4, violence: 0 }, strict).action).toBe(
      'reject',
    );
  });
});

describe('imagePenaltyFor: escada de penalidades', () => {
  it('1ª ocorrência: só aviso', () => {
    expect(imagePenaltyFor(1)).toEqual({
      strikes: 1,
      pointsLost: 0,
      markedSuspicious: false,
      directMessagesRestricted: false,
      banned: false,
    });
  });

  it('2ª perde 50 pontos', () => {
    expect(imagePenaltyFor(2).pointsLost).toBe(50);
    expect(imagePenaltyFor(2).markedSuspicious).toBe(false);
  });

  it('3ª perde 150 e a conta fica marcada como suspeita', () => {
    const penalty = imagePenaltyFor(3);
    expect(penalty.pointsLost).toBe(150);
    expect(penalty.markedSuspicious).toBe(true);
    expect(penalty.directMessagesRestricted).toBe(false);
  });

  it('4ª perde 300 e restringe mensagens diretas', () => {
    const penalty = imagePenaltyFor(4);
    expect(penalty.pointsLost).toBe(300);
    expect(penalty.directMessagesRestricted).toBe(true);
    expect(penalty.banned).toBe(false);
  });

  it('5ª ocorrência em 30 dias é banimento', () => {
    expect(BAN_AT_STRIKES).toBe(5);
    expect(imagePenaltyFor(5).banned).toBe(true);
    expect(imagePenaltyFor(9).banned).toBe(true);
  });

  it('sem ocorrências não há penalidade', () => {
    expect(imagePenaltyFor(0)).toMatchObject({
      pointsLost: 0,
      banned: false,
      markedSuspicious: false,
    });
    expect(imagePenaltyFor(-3).strikes).toBe(0);
  });
});

describe('decodeImageDataUrl', () => {
  it('extrai o tipo e os bytes do data URL', () => {
    const image = decodeImageDataUrl(
      `data:image/png;base64,${Buffer.from('abc').toString('base64')}`,
    );
    expect(image.mime).toBe('image/png');
    expect(Buffer.from(image.bytes).toString()).toBe('abc');
  });

  it('rejeita o que não é imagem em base64', () => {
    expect(() => decodeImageDataUrl('data:text/html;base64,AAAA')).toThrow(
      'Imagem inválida.',
    );
    expect(() => decodeImageDataUrl('https://x/y.png')).toThrow(
      'Imagem inválida.',
    );
  });
});
