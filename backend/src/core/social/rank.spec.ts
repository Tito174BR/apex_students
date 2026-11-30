import {
  computeRank,
  RANK_STEPS,
  rankFromPoints,
  rankLadder,
  rankPoints,
} from './rank.js';

describe('rankPoints', () => {
  it('conta domínio (100 por assunto dominado) e desconta revisão atrasada', () => {
    expect(rankPoints({ masterySum: 0, overdueReviews: 0 })).toBe(0);
    expect(rankPoints({ masterySum: 3.456, overdueReviews: 0 })).toBe(346);
    expect(rankPoints({ masterySum: 3, overdueReviews: 2 })).toBe(270);
  });

  it('a penalidade tem teto e os pontos nunca ficam negativos', () => {
    expect(rankPoints({ masterySum: 50, overdueReviews: 1000 })).toBe(4700);
    expect(rankPoints({ masterySum: 0.5, overdueReviews: 10 })).toBe(0);
  });

  it('rejeita entrada inválida', () => {
    expect(() => rankPoints({ masterySum: -1, overdueReviews: 0 })).toThrow();
    expect(() =>
      rankPoints({ masterySum: Number.NaN, overdueReviews: 0 }),
    ).toThrow();
    expect(() => rankPoints({ masterySum: 1, overdueReviews: 1.5 })).toThrow();
  });
});

describe('rankFromPoints', () => {
  it('começa em Ferro IV', () => {
    expect(rankFromPoints(0)).toMatchObject({
      tier: 'IRON',
      division: 'IV',
      label: 'Ferro IV',
      floor: 0,
      nextAt: 50,
      nextLabel: 'Ferro III',
      progress: 0,
    });
  });

  it('sobe de divisão IV → I e depois de elo', () => {
    expect(rankFromPoints(150).label).toBe('Ferro I');
    expect(rankFromPoints(199).label).toBe('Ferro I');
    expect(rankFromPoints(200)).toMatchObject({
      label: 'Bronze IV',
      nextLabel: 'Bronze III',
    });
    expect(rankFromPoints(1050).label).toBe('Prata I');
    expect(rankFromPoints(3300).label).toBe('Esmeralda III');
    expect(rankFromPoints(5799).label).toBe('Diamante I');
  });

  it('progresso dentro da divisão', () => {
    expect(rankFromPoints(625).progress).toBeCloseTo(25 / 150);
  });

  it('topo sem divisão: Mestre, Grão-Mestre e Desafiante', () => {
    expect(rankFromPoints(5800)).toMatchObject({
      tier: 'MASTER',
      division: null,
      label: 'Mestre',
    });
    expect(rankFromPoints(7000).label).toBe('Grão-Mestre');
    expect(rankFromPoints(99999)).toMatchObject({
      tier: 'CHALLENGER',
      nextAt: null,
      nextLabel: null,
      progress: 1,
    });
  });

  it('degraus em ordem crescente, 4 divisões por elo até o Diamante', () => {
    const floors = RANK_STEPS.map((s) => s.floor);
    expect(floors).toEqual([...floors].sort((a, b) => a - b));
    expect(new Set(floors).size).toBe(floors.length);
    expect(RANK_STEPS.filter((s) => s.division).length).toBe(28);
  });

  it('rejeita pontos negativos', () => {
    expect(() => rankFromPoints(-1)).toThrow();
  });
});

describe('computeRank', () => {
  it('liga pontos e elo', () => {
    expect(computeRank({ masterySum: 6.2, overdueReviews: 1 })).toMatchObject({
      points: 605,
      label: 'Prata IV',
    });
  });
});

describe('rankLadder', () => {
  it('devolve os degraus e as regras de pontos', () => {
    const ladder = rankLadder();
    expect(ladder.steps).toHaveLength(RANK_STEPS.length);
    expect(ladder.steps[0]).toEqual({
      tier: 'IRON',
      division: 'IV',
      label: 'Ferro IV',
      floor: 0,
    });
    expect(ladder).toMatchObject({
      pointsPerMastery: 100,
      overduePenalty: 15,
      maxOverduePenalty: 300,
    });
  });
});
