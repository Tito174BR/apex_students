export type DiagnosticOutcome = 'CORRECT' | 'WRONG' | 'DONT_KNOW';
export type QuestionDifficulty = 1 | 2 | 3;
export type EntryPoint = 'FOUNDATIONS' | 'PARTIAL' | 'ADVANCED';
export type QuestionSource =
  'CLASSROOM_BANK' | 'REAL_EXAM' | 'AI_GROUNDED' | 'AI_UNREVIEWED';

export interface ConceptRef {
  id?: string;
  name: string;
}

export interface DiagnosticAnswer {
  difficulty: QuestionDifficulty;
  outcome: DiagnosticOutcome;
  guessed: boolean;
  source: QuestionSource;
  concept?: ConceptRef;
}

export type DiagnosticInput =
  { kind: 'NEVER_SEEN' } | { kind: 'ANSWERED'; answers: DiagnosticAnswer[] };

export type GapReason = 'WRONG' | 'DONT_KNOW' | 'GUESSED';

export interface Placement {
  entry: EntryPoint;
  priorKnowledge: number;
  evidence: 'DEMONSTRATED' | 'DECLARED';
  reliability: 'LOW' | 'NORMAL';
  gaps: Array<{ concept: ConceptRef; reason: GapReason }>;
  known: ConceptRef[];
  reason: string;
}

const REVIEWED_SOURCES: readonly QuestionSource[] = [
  'CLASSROOM_BANK',
  'REAL_EXAM',
];
export const MAX_DIAGNOSTIC_ANSWERS = 50;

const GAP_PRIORITY: Readonly<Record<GapReason, number>> = {
  GUESSED: 1,
  DONT_KNOW: 2,
  WRONG: 3,
};

export function placeDiagnostic(input: DiagnosticInput): Placement {
  if (input.kind === 'NEVER_SEEN') {
    return {
      entry: 'FOUNDATIONS',
      priorKnowledge: 0,
      evidence: 'DECLARED',
      reliability: 'LOW',
      gaps: [],
      known: [],
      reason:
        'Você informou que ainda não estudou este assunto; vamos começar pelos fundamentos.',
    };
  }
  if (input.kind !== 'ANSWERED' || !Array.isArray(input.answers)) {
    throw new Error('invalid diagnostic input');
  }
  if (input.answers.length < 3) {
    throw new Error('at least 3 diagnostic answers are required');
  }
  if (input.answers.length > MAX_DIAGNOSTIC_ANSWERS) {
    throw new Error(
      `at most ${MAX_DIAGNOSTIC_ANSWERS} diagnostic answers are allowed`,
    );
  }

  let earned = 0;
  let possible = 0;
  let hasHardDemonstratedAnswer = false;
  const gaps = new Map<string, { concept: ConceptRef; reason: GapReason }>();
  const known = new Map<string, ConceptRef>();

  for (const answer of input.answers) {
    assertAnswer(answer);
    possible += answer.difficulty;
    const demonstrated = answer.outcome === 'CORRECT' && !answer.guessed;
    if (demonstrated) {
      earned += answer.difficulty;
      hasHardDemonstratedAnswer ||= answer.difficulty === 3;
    }

    if (!answer.concept) continue;
    const key = conceptKey(answer.concept);
    const reason = gapReason(answer);
    if (reason) {
      const current = gaps.get(key);
      if (!current || GAP_PRIORITY[reason] > GAP_PRIORITY[current.reason]) {
        gaps.set(key, { concept: answer.concept, reason });
      }
      known.delete(key);
    } else if (!gaps.has(key)) {
      known.set(key, answer.concept);
    }
  }

  const ratio = possible === 0 ? 0 : earned / possible;
  const priorKnowledge = round(ratio);
  const reliability = input.answers.every((answer) =>
    REVIEWED_SOURCES.includes(answer.source),
  )
    ? 'NORMAL'
    : 'LOW';

  let entry: EntryPoint =
    ratio < 0.35
      ? 'FOUNDATIONS'
      : ratio >= 0.75 && hasHardDemonstratedAnswer
        ? 'ADVANCED'
        : 'PARTIAL';
  const downgraded = entry === 'ADVANCED' && reliability === 'LOW';
  if (downgraded) entry = 'PARTIAL';

  return {
    entry,
    priorKnowledge,
    evidence: 'DEMONSTRATED',
    reliability,
    gaps: [...gaps.values()],
    known: [...known.values()].filter(
      (concept) => !gaps.has(conceptKey(concept)),
    ),
    reason: placementReason(entry, downgraded),
  };
}

export function isEntryPoint(value: unknown): value is EntryPoint {
  return value === 'FOUNDATIONS' || value === 'PARTIAL' || value === 'ADVANCED';
}

function gapReason(answer: DiagnosticAnswer): GapReason | null {
  if (answer.outcome === 'WRONG') return 'WRONG';
  if (answer.outcome === 'DONT_KNOW') return 'DONT_KNOW';
  return answer.guessed ? 'GUESSED' : null;
}

function conceptKey(concept: ConceptRef): string {
  return concept.id?.trim() || concept.name.trim().toLocaleLowerCase('pt-BR');
}

function assertAnswer(answer: DiagnosticAnswer): void {
  if (![1, 2, 3].includes(answer.difficulty)) {
    throw new Error('difficulty must be 1, 2 or 3');
  }
  if (!['CORRECT', 'WRONG', 'DONT_KNOW'].includes(answer.outcome)) {
    throw new Error('invalid diagnostic outcome');
  }
  if (typeof answer.guessed !== 'boolean') {
    throw new Error('guessed must be boolean');
  }
  if (answer.outcome === 'DONT_KNOW' && answer.guessed) {
    throw new Error('DONT_KNOW cannot be guessed');
  }
  if (
    !['CLASSROOM_BANK', 'REAL_EXAM', 'AI_GROUNDED', 'AI_UNREVIEWED'].includes(
      answer.source,
    )
  ) {
    throw new Error('invalid question source');
  }
  if (answer.concept) {
    if (
      (answer.concept.id !== undefined &&
        (typeof answer.concept.id !== 'string' || !answer.concept.id.trim())) ||
      typeof answer.concept.name !== 'string' ||
      !answer.concept.name.trim() ||
      answer.concept.name.length > 200 ||
      (answer.concept.id !== undefined && answer.concept.id.length > 200)
    ) {
      throw new Error('invalid concept');
    }
  }
}

function placementReason(entry: EntryPoint, downgraded: boolean): string {
  if (downgraded) {
    return 'O resultado foi alto, mas inclui questões ainda não revisadas; começaremos por uma entrada parcial para confirmar o conhecimento.';
  }
  if (entry === 'FOUNDATIONS') {
    return 'As respostas indicam lacunas importantes; vamos reconstruir os fundamentos antes de avançar.';
  }
  if (entry === 'ADVANCED') {
    return 'As respostas demonstram base sólida, inclusive em questão difícil; você pode começar por desafios avançados.';
  }
  return 'As respostas mostram uma base parcial; vamos revisar apenas os pontos que precisam de reforço.';
}

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
