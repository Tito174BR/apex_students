export interface MethodStep {
  title: string
  duration: string
  description: string
}

export interface MethodInfo {
  id: string
  label: string
  icon: string
  /** Uma frase: o que o método faz na sua sessão. */
  summary: string
  /** Mais detalhes (popover "?" das configurações): como e por que funciona. */
  detail: string
  steps?: MethodStep[]
}

// As três metodologias valem juntas em toda sessão (BR-STUDY-014, backend/src/core/study/session-plan.ts):
// recuperação ativa é a base, as questões vêm em blocos de 25 min com pausa de 5 (Pomodoro) e
// alternam com outros assuntos do plano (prática intercalada). Só a base tem lista de etapas.
export const TEACHING_METHODS: MethodInfo[] = [
  {
    id: 'active-recall',
    label: 'Recuperação ativa',
    icon: 'bi-lightbulb',
    summary:
      'Você tenta lembrar antes de ver a resposta: escreve de memória, responde sem consulta e corrige os erros.',
    detail:
      'Lembrar fortalece a memória mais do que reler. Na sessão você escreve o que lembra da última vez, em cada página da aula responde o "pare e pense" antes de ver a resposta, resolve questões sem consulta e anota cada erro no caderno de erros. Os pontos que você errou voltam em revisões espaçadas.',
    steps: [
      {
        title: 'Aquecimento / recuperação ativa',
        duration: '10–15 min',
        description:
          'A partir da 2ª sessão: questionário de 5 a 10 questões sobre o que já estudou, mais o que você lembra e o que ainda tem dúvida.',
      },
      {
        title: 'Estudo guiado',
        duration: '30–50 min',
        description:
          'Questionário, correção e uma aula de 5 a 8 páginas, começando pelo que você errou. Em cada página você escreve de memória antes de ver a resposta e, no fim, responde 3 perguntas.',
      },
      {
        title: 'Pausa',
        duration: '10–15 min',
        description: 'Levantar, beber água, sem celular.',
      },
      {
        title: 'Questões',
        duration: '2 blocos de 25 min, com pausa de 5',
        description: 'Questões da etapa, sem consulta e cronometradas.',
      },
      {
        title: 'Correção ativa',
        duration: '20–30 min',
        description: 'Para cada erro: por que errei? Qual alternativa me enganou e por quê?',
      },
      {
        title: 'Caderno de erros',
        duration: '10 min',
        description:
          'Registrar erro + regra certa + tipo (não sabia / interpretei errado / distração / chute).',
      },
      {
        title: 'Revisão de etapas anteriores',
        duration: '15–20 min',
        description:
          'Quando há revisão vencida: revisar os assuntos antigos e fazer um exercício de cada.',
      },
    ],
  },
  {
    id: 'pomodoro',
    label: 'Pomodoro',
    icon: 'bi-stopwatch',
    summary: 'As questões vêm em blocos de foco de 25 min, separados por pausas curtas de 5 min.',
    detail:
      'Foco total por pouco tempo rende mais do que horas arrastadas. Cada bloco de questões dura 25 minutos sem distração e termina com 5 minutos de pausa para o cérebro descansar antes do próximo bloco. O cronômetro da etapa ajuda você a respeitar o ritmo.',
  },
  {
    id: 'interleaved-practice',
    label: 'Prática intercalada',
    icon: 'bi-shuffle',
    summary:
      'Os blocos de questões alternam com outros assuntos do seu plano, em vez de um assunto só.',
    detail:
      'Misturar assuntos dá mais trabalho no momento, mas faz você aprender a reconhecer qual conceito usar, que é o que a prova cobra. Quando seu plano tem outros assuntos, até dois deles entram nos blocos de questões entre uma pausa e outra. Com um assunto só, os dois blocos são dele.',
  },
]

/** A base do roteiro (BR-STUDY-014): é o rótulo que aparece na sessão e no painel. */
export const BASE_METHOD: MethodInfo = TEACHING_METHODS[0]!
