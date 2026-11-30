import { BadRequestException } from '@nestjs/common';
import { SocialController } from './social.controller.js';

const controller = new SocialController();
const stats = {
  sessions: 1,
  totalMinutes: 30,
  bestStreak: 1,
  masteredTopics: 0,
  questions: 5,
  errorsLogged: 0,
};

describe('SocialController', () => {
  it('valida e normaliza o perfil', () => {
    expect(controller.validate({ headline: ' Oi ' })).toMatchObject({
      ok: true,
      profile: { headline: 'Oi' },
    });
    expect(
      controller.validate({ links: [{ label: 'x', url: 'javascript:1' }] }),
    ).toMatchObject({ ok: false });
  });

  it('calcula conquistas a partir das estatísticas', () => {
    const { items } = controller.achievements(stats);
    expect(items.find((a) => a.id === 'first-session')?.unlocked).toBe(true);
  });

  it('rejeita estatísticas incompletas ou negativas', () => {
    expect(() => controller.achievements({ sessions: 1 })).toThrow(
      BadRequestException,
    );
    expect(() => controller.achievements({ ...stats, questions: -3 })).toThrow(
      BadRequestException,
    );
  });

  it('calcula o ranking e rejeita entrada inválida', () => {
    expect(
      controller.rank({ masterySum: 2.5, overdueReviews: 0 }),
    ).toMatchObject({
      label: 'Bronze IV',
      points: 250,
    });
    expect(() => controller.rank({ masterySum: 1 })).toThrow(
      BadRequestException,
    );
    expect(() =>
      controller.rank({ masterySum: -1, overdueReviews: 0 }),
    ).toThrow(BadRequestException);
  });

  it('expõe a escada do ranking', () => {
    expect(controller.ladder().steps.at(-1)).toMatchObject({
      label: 'Desafiante',
    });
  });
});
