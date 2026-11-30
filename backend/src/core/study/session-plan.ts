// Roteiro de uma sessão de estudo de um assunto. As três metodologias valem ao mesmo tempo
// (BR-STUDY-014): recuperação ativa é a base; as questões vêm em blocos de 25 min com pausa de
// 5 min (Pomodoro) e alternam com outros assuntos do plano quando há (prática intercalada).
// Regra pura: quem chama informa o histórico (quantas sessões já fez, quantas revisões estão
// vencidas e quais outros assuntos podem ser intercalados).

import type { EntryPoint } from './diagnostic-placement.js';

export type SessionStepKind =
  | 'RECALL'
  | 'GUIDED_STUDY'
  | 'THEORY'
  | 'EXAMPLES'
  | 'BREAK'
  | 'QUESTIONS'
  | 'CORRECTION'
  | 'ERROR_LOG'
  | 'SPACED_REVIEW';

export interface SessionTopicRef {
  id: string;
  topic: string;
  discipline: string;
}

export interface SessionStep {
  id: string;
  kind: SessionStepKind;
  title: string;
  description: string;
  minMinutes: number;
  maxMinutes: number;
  /** Assunto trabalhado na etapa (difere do principal na prática intercalada). */
  topic: SessionTopicRef;
}

export interface SessionPlanInput {
  topic: SessionTopicRef;
  /** Sessões já concluídas deste assunto. */
  completedSessions: number;
  /** Revisões de outros assuntos que já venceram. */
  dueReviews: number;
  /** Outros assuntos do plano para alternar nos blocos de questões. */
  interleaveWith?: readonly SessionTopicRef[];
  /** Entrada sugerida pelo diagnóstico; só vale na primeira sessão. */
  entry?: EntryPoint;
  /** Conceitos que o diagnóstico indicou para reforço. */
  focusConcepts?: readonly string[];
}

export interface SessionPlan {
  steps: SessionStep[];
  minMinutes: number;
  maxMinutes: number;
}

export const MAX_INTERLEAVED_TOPICS = 2;

type StepTemplate = Omit<SessionStep, 'id' | 'topic'>;

// Roteiro de recuperação ativa trazido pelo próprio usuário (ver
// frontend/src/lib/teachingMethods.ts, que mostra o mesmo roteiro nas
// configurações).
const ACTIVE_RECALL: Record<SessionStepKind, StepTemplate> = {
  RECALL: {
    kind: 'RECALL',
    title: 'Aquecimento / recuperação ativa',
    description:
      'Sem consultar nada: responda um questionário de 5 a 10 questões sobre o que já estudou, escreva o que mais lembra e o que ainda tem dúvida (é a revisão R1).',
    minMinutes: 10,
    maxMinutes: 15,
  },
  // A etapa mais importante (BR-STUDY-013): questionário sobre o assunto, correção e uma aula
  // que começa pelo que o aluno errou. Substitui teoria + exemplos genéricos; THEORY e
  // EXAMPLES seguem no tipo só para sessões já salvas no navegador.
  GUIDED_STUDY: {
    kind: 'GUIDED_STUDY',
    title: 'Estudo guiado',
    description:
      'Responda o questionário, veja o que errou e estude a aula em páginas, começando pelos pontos mais fracos: em cada uma, escreva de memória antes de ver a resposta. Termine com 3 perguntas.',
    minMinutes: 30,
    maxMinutes: 50,
  },
  THEORY: {
    kind: 'THEORY',
    title: 'Teoria focada',
    description:
      'Estude só o essencial e monte o esqueleto de memória: conceito → exemplo → erro comum. Depois confira.',
    minMinutes: 40,
    maxMinutes: 60,
  },
  EXAMPLES: {
    kind: 'EXAMPLES',
    title: 'Exemplos práticos',
    description:
      'Leve o assunto pra situações reais. Se ajudar, desenhe ou esquematize.',
    minMinutes: 20,
    maxMinutes: 30,
  },
  BREAK: {
    kind: 'BREAK',
    title: 'Pausa',
    description: 'Levante, beba água, fique longe do celular.',
    minMinutes: 10,
    maxMinutes: 15,
  },
  QUESTIONS: {
    kind: 'QUESTIONS',
    title: 'Questões',
    description: 'Resolva as questões sem consulta e cronometre.',
    minMinutes: 40,
    maxMinutes: 60,
  },
  CORRECTION: {
    kind: 'CORRECTION',
    title: 'Correção ativa',
    description:
      'Para cada erro: por que errei? Qual alternativa me enganou e por quê?',
    minMinutes: 20,
    maxMinutes: 30,
  },
  ERROR_LOG: {
    kind: 'ERROR_LOG',
    title: 'Caderno de erros',
    description:
      'Registre o erro, a regra certa e o tipo (não sabia / interpretei errado / distração / chute).',
    minMinutes: 10,
    maxMinutes: 10,
  },
  SPACED_REVIEW: {
    kind: 'SPACED_REVIEW',
    title: 'Revisão de etapas anteriores',
    description:
      'Revise (R2) os assuntos que venceram e faça ao menos um exercício de cada.',
    minMinutes: 15,
    maxMinutes: 20,
  },
};

export function buildSessionPlan(input: SessionPlanInput): SessionPlan {
  assertCount(input.completedSessions, 'completedSessions');
  assertCount(input.dueReviews, 'dueReviews');

  const steps = applyDiagnosticEntry(sessionSteps(input), input);

  return {
    steps,
    minMinutes: steps.reduce((sum, s) => sum + s.minMinutes, 0),
    maxMinutes: steps.reduce((sum, s) => sum + s.maxMinutes, 0),
  };
}

function applyDiagnosticEntry(
  steps: SessionStep[],
  input: SessionPlanInput,
): SessionStep[] {
  if (input.completedSessions > 0 || !input.entry) return steps;

  const focus = (input.focusConcepts ?? [])
    .map((concept) => concept.trim())
    .filter(Boolean)
    .slice(0, 20);

  if (input.entry === 'ADVANCED') {
    return steps
      .filter((item) => item.kind !== 'THEORY')
      .map((item) => {
        if (item.kind === 'EXAMPLES') {
          return {
            ...item,
            description:
              'Resolva um problema de transferência que exija aplicar o conceito em uma situação nova.',
          };
        }
        if (item.kind === 'QUESTIONS') {
          return {
            ...item,
            description:
              'Resolva questões mais difíceis, sem consulta, e justifique cada escolha.',
          };
        }
        return item;
      });
  }

  return steps.map((item) => {
    if (input.entry === 'FOUNDATIONS') {
      if (item.kind === 'THEORY') {
        return {
          ...item,
          description:
            'Faça uma explicação completa dos fundamentos, ligando conceito, exemplo e erro comum.',
        };
      }
      if (item.kind === 'EXAMPLES') {
        return {
          ...item,
          description:
            'Acompanhe um exemplo resolvido passo a passo e depois complete outro com passos faltando.',
        };
      }
      return item;
    }

    if (item.kind === 'THEORY') {
      const focusText = focus.length ? ` Priorize: ${focus.join(', ')}.` : '';
      return {
        ...item,
        description: `Faça uma revisão curta apenas dos pontos que precisam de reforço.${focusText}`,
        minMinutes: 20,
        maxMinutes: 30,
      };
    }
    if (item.kind === 'EXAMPLES') {
      return {
        ...item,
        description:
          'Resolva um exemplo com passos faltando e explique como completou cada etapa.',
      };
    }
    return item;
  });
}

function sessionSteps(input: SessionPlanInput): SessionStep[] {
  const others = (input.interleaveWith ?? [])
    .filter((other) => other.id !== input.topic.id)
    .slice(0, MAX_INTERLEAVED_TOPICS);
  const blocks: { template: StepTemplate; topic: SessionTopicRef }[] = [];
  const add = (template: StepTemplate, topic = input.topic) =>
    blocks.push({ template, topic });

  // Na primeira sessão não existe "última sessão" pra recuperar.
  if (input.completedSessions > 0) add(ACTIVE_RECALL.RECALL);
  // Da 2ª sessão em diante não há questionário inicial (o aquecimento já mediu o que a pessoa
  // lembra): vai direto ao conteúdo, com foco no que ela errou lá.
  add(
    input.completedSessions > 0
      ? {
          ...ACTIVE_RECALL.GUIDED_STUDY,
          description:
            'Vá direto ao conteúdo, com foco no que você errou no aquecimento: em cada página, escreva de memória antes de ver a resposta. Termine com 3 perguntas.',
        }
      : ACTIVE_RECALL.GUIDED_STUDY,
  );
  add(ACTIVE_RECALL.BREAK);
  // Questões em blocos de 25 min, com pausa de 5 min entre eles; com outros assuntos no plano os
  // blocos alternam entre eles, senão são dois blocos do próprio assunto.
  const questionTopics = others.length
    ? [input.topic, ...others]
    : [input.topic, input.topic];
  questionTopics.forEach((topic, index) => {
    if (index > 0)
      add({
        ...ACTIVE_RECALL.BREAK,
        title: 'Pausa curta',
        minMinutes: 5,
        maxMinutes: 5,
      });
    add(
      {
        ...ACTIVE_RECALL.QUESTIONS,
        title: others.length
          ? `Questões · ${topic.topic}`
          : `Questões · bloco ${index + 1}`,
        minMinutes: 25,
        maxMinutes: 25,
      },
      topic,
    );
  });
  add(ACTIVE_RECALL.CORRECTION);
  add(ACTIVE_RECALL.ERROR_LOG);
  // Só revisa etapas anteriores quando há revisão vencida.
  if (input.dueReviews > 0) add(ACTIVE_RECALL.SPACED_REVIEW);

  return blocks.map((block, index) => step(index, block.template, block.topic));
}

function step(
  index: number,
  template: StepTemplate,
  topic: SessionTopicRef,
): SessionStep {
  return {
    ...template,
    id: `${index + 1}-${template.kind.toLowerCase()}`,
    topic,
  };
}

function assertCount(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer`);
  }
}
