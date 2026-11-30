import { normalizeOnboardingAnswers } from './onboarding-answers.js';

describe('normalizeOnboardingAnswers', () => {
  it('keeps the answers sent by the onboarding and drops unknown fields', () => {
    expect(
      normalizeOnboardingAnswers({
        name: '  Ana  ',
        goals: ['enem', 'concurso', 'enem'],
        primaryGoal: 'enem',
        hasTargetGoal: true,
        targetGoalOption: 'fuvest',
        courseOption: null,
        weeklyHours: '3a7',
        timeToAchieve: '1a3meses',
        focusOption: null,
        subjects: ['matematica'],
        subjectTopics: { matematica: ['funcoes', 'funcoes'] },
        role: 'ADMIN',
      }),
    ).toEqual({
      name: 'Ana',
      goals: ['enem', 'concurso'],
      primaryGoal: 'enem',
      hasTargetGoal: true,
      targetGoalOption: 'fuvest',
      courseOption: null,
      weeklyHours: '3a7',
      timeToAchieve: '1a3meses',
      focusOption: null,
      subjects: ['matematica'],
      subjectTopics: { matematica: ['funcoes'] },
    });
  });

  it('fills empty answers with nulls', () => {
    expect(normalizeOnboardingAnswers({})).toMatchObject({
      name: '',
      goals: [],
      primaryGoal: null,
      weeklyHours: null,
      timeToAchieve: null,
      subjectTopics: {},
    });
  });

  it('puts the primary goal in the goal list', () => {
    expect(
      normalizeOnboardingAnswers({
        goals: ['concurso'],
        primaryGoal: 'tecnico',
      }).goals,
    ).toEqual(['tecnico', 'concurso']);
  });

  it.each([
    ['primaryGoal', { primaryGoal: 'mestrado' }],
    ['goals', { goals: ['enem', 'medicina'] }],
    ['weeklyHours', { weeklyHours: '40h' }],
    ['timeToAchieve', { timeToAchieve: 'amanha' }],
    ['subjects', { subjects: ['<script>'] }],
    ['subjectTopics', { subjectTopics: ['matematica'] }],
    ['name', { name: 'a'.repeat(121) }],
    ['preferences', null],
  ])('rejects an invalid %s', (field, input) => {
    expect(() => normalizeOnboardingAnswers(input)).toThrow(
      `${field} is invalid`,
    );
  });
});
