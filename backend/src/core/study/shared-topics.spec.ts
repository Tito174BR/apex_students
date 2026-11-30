import { findSharedTopics } from './shared-topics.js';

describe('findSharedTopics', () => {
  it('encontra o conteúdo cobrado pelos dois concursos', () => {
    const result = findSharedTopics([
      {
        objectiveId: 'if',
        topicIds: ['ti:kubernetes', 'ti:docker', 'leg:8112'],
      },
      {
        objectiveId: 'trt',
        topicIds: ['ti:kubernetes', 'ti:docker', 'dir:trabalho'],
      },
    ]);
    expect(result.shared).toEqual([
      { topicId: 'ti:kubernetes', objectiveIds: ['if', 'trt'] },
      { topicId: 'ti:docker', objectiveIds: ['if', 'trt'] },
    ]);
    expect(result.pairs).toEqual([{ objectiveIds: ['if', 'trt'], count: 2 }]);
  });

  it('conta pares entre três objetivos e ignora repetição dentro do mesmo', () => {
    const result = findSharedTopics([
      { objectiveId: 'a', topicIds: ['x', 'x', 'y'] },
      { objectiveId: 'b', topicIds: ['x'] },
      { objectiveId: 'c', topicIds: ['z'] },
    ]);
    expect(result.shared).toEqual([{ topicId: 'x', objectiveIds: ['a', 'b'] }]);
    expect(result.pairs).toEqual([{ objectiveIds: ['a', 'b'], count: 1 }]);
  });

  it('sem nada em comum devolve listas vazias', () => {
    expect(
      findSharedTopics([
        { objectiveId: 'a', topicIds: ['x'] },
        { objectiveId: 'b', topicIds: ['y'] },
      ]),
    ).toEqual({ shared: [], pairs: [] });
  });

  it('recusa objetivos repetidos', () => {
    expect(() =>
      findSharedTopics([
        { objectiveId: 'a', topicIds: [] },
        { objectiveId: 'a', topicIds: [] },
      ]),
    ).toThrow('unique');
  });
});
