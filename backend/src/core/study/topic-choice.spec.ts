import { excludedTopicIds } from './topic-choice.js';

describe('excludedTopicIds (BR-STUDY-012)', () => {
  const program = ['a', 'b', 'c'];

  it('devolve o que ficou fora da escolha, na ordem do programa', () => {
    expect(excludedTopicIds(program, ['c', 'a', 'a'])).toEqual(['b']);
    expect(excludedTopicIds(program, program)).toEqual([]);
  });

  it('exige pelo menos um assunto', () => {
    expect(() => excludedTopicIds(program, [])).toThrow('pelo menos um');
  });

  it('recusa assunto fora do programa ou lista malformada', () => {
    expect(() => excludedTopicIds(program, ['a', 'z'])).toThrow(
      'fora do programa',
    );
    expect(() => excludedTopicIds(program, 'a')).toThrow('inválida');
    expect(() => excludedTopicIds(program, [1])).toThrow('inválida');
  });
});
